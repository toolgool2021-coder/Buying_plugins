import type {RemoteStore,Row} from './order-service';

type Config={
  ORDER_OWNER_EMAIL?:string;
  ORDERS_PROJECT_ID?:string;
  ORDERS_WEB_KEY?:string;
  ORDERS_WRITER_EMAIL?:string;
  ORDERS_WRITER_PASSWORD?:string;
  ORDERS_WRITER_UID?:string;
  ORDERS_OWNER_UID?:string;
};
type Identity={idToken?:string;localId?:string;expiresIn?:string;users?:{localId:string;disabled?:boolean;email?:string;emailVerified?:boolean}[]};
type Fields=Record<string,{stringValue?:string,integerValue?:string,nullValue?:null}>;
type Document={fields:Fields,updateTime:string};
const sessionName='__Host-tl-operator';
const server='https://identitytoolkit.googleapis.com/v1/accounts:';
const scoped=(c:Config)=>/^tl-plugin-orders(?:-[a-z0-9]{3,12})?$/.test(c.ORDERS_PROJECT_ID||'')&&!!c.ORDERS_WEB_KEY;
const ready=(c:Config)=>scoped(c)&&!!c.ORDERS_WRITER_EMAIL&&!!c.ORDERS_WRITER_PASSWORD;
export const enabled=(c:Config)=>{
  if(!c.ORDERS_PROJECT_ID&&!c.ORDERS_WEB_KEY&&!c.ORDERS_OWNER_UID&&!c.ORDERS_WRITER_UID)return false;

  if(!ready(c)||!c.ORDERS_OWNER_UID||!c.ORDERS_WRITER_UID||c.ORDERS_OWNER_UID===c.ORDERS_WRITER_UID)
    throw new Error("Incomplete dedicated order project");
  return true;
};

async function account(c:Config,action:string,params:Record<string,unknown>){
  if(!scoped(c))throw new Error("Invalid project");
  const response=await fetch(server+action+'?key='+encodeURIComponent(c.ORDERS_WEB_KEY!),{
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(params),
    redirect:'manual',signal:AbortSignal.timeout(5000)
  });
  if(!response.ok)return null;
  return await response.json() as Identity;
}
export async function sendSetupLink(c:Config,input:unknown){
  if(!enabled(c)||typeof input!=='string'||!c.ORDER_OWNER_EMAIL||
    input.trim().toLowerCase()!==c.ORDER_OWNER_EMAIL.toLowerCase())return;
  await account(c,'sendOobCode',{requestType:'PASSWORD_RESET',email:c.ORDER_OWNER_EMAIL});
}
export function sessionCookie(value:string){
  return sessionName+'='+value+'; Path=/; Max-Age='+(value?3300:0)+'; Secure; HttpOnly; SameSite=Strict';
}
export async function signIn(c:Config,data:{email?:unknown,password?:unknown}){
  if(!enabled(c)||typeof data?.email!=='string'||typeof data?.password!=='string'||data.email.length>254||data.password.length>320)return null;
  if(c.ORDER_OWNER_EMAIL&&data.email.trim().toLowerCase()!==c.ORDER_OWNER_EMAIL.toLowerCase())return null;
  const user=await account(c,'signInWithPassword',{email:data.email.trim(),password:data.password,returnSecureToken:true});
  if(user?.localId!==c.ORDERS_OWNER_UID||!user?.idToken||!/^[a-z0-9._-]+$/i.test(user.idToken))return null;
  if(c.ORDER_OWNER_EMAIL){
    const profile=(await account(c,'lookup',{idToken:user.idToken}))?.users?.[0];
    if(!profile||profile.disabled||profile.localId!==c.ORDERS_OWNER_UID||profile.email?.toLowerCase()!==c.ORDER_OWNER_EMAIL.toLowerCase())return null;
    if(!profile.emailVerified){
      if((data as {verify?:boolean}).verify)await account(c,'sendOobCode',{requestType:'VERIFY_EMAIL',idToken:user.idToken});
      return 'unverified';
    }
  }
  return sessionCookie(user.idToken);
}
export async function isOperator(c:Config,req:Request){
  const token=req.headers.get('cookie')?.split(/;\s*/).find(s=>s.startsWith(sessionName+'='))?.slice(sessionName.length+1);
  if(!token||!enabled(c))return false;
  const user=(await account(c,'lookup',{idToken:token}))?.users?.[0];
  return !!user&&!user.disabled&&user.localId===c.ORDERS_OWNER_UID&&
    (!c.ORDER_OWNER_EMAIL||(user.emailVerified===true&&user.email?.toLowerCase()===c.ORDER_OWNER_EMAIL.toLowerCase()));
}
let cached:{id:string,uid:string,token:string,until:number}|null=null;
async function writer(c:Config){
  if(!enabled(c))throw new Error('Missing configuration');
  if(cached&&cached.id===c.ORDERS_PROJECT_ID&&cached.uid===c.ORDERS_WRITER_UID&&cached.until>Date.now())return cached.token;
  const info=await account(c,'signInWithPassword',{email:c.ORDERS_WRITER_EMAIL,password:c.ORDERS_WRITER_PASSWORD,returnSecureToken:true});
  if(!info?.idToken||info.localId!==c.ORDERS_WRITER_UID)throw new Error('Service identity unavailable');
  cached={id:c.ORDERS_PROJECT_ID!,uid:info.localId!,token:info.idToken,until:Date.now()+Math.min(3000,Number(info.expiresIn||3600)-120)*1000};
  return info.idToken;
}
function encode(row:Row){
  const fields:Fields={};
  for(const [key,v] of Object.entries(row)){
    fields[key]=v==null?{nullValue:null}:typeof v==='number'?{integerValue:String(v)}:{stringValue:v};
  }
  const {title,category,contact,budget}=JSON.parse(row.request);
  fields.summary={stringValue:JSON.stringify({title,category,contact,budget})};
  return {fields};
}
function read(doc:Document):Row{
  const field=(name:string)=>doc.fields[name]?.stringValue;
  const num=(name:string)=>doc.fields[name]?.integerValue==null?null:Number(doc.fields[name].integerValue);
  return {id:field("id")!,customer:field("customer")!,request:field("request")||field("summary")!,
    history:field("history")||'[]',stage:field("stage")! as Row["stage"],search:field("search")??null,
    updated:num("updated")!,created:num("created")!,price:num("price"),version:num("version")!,
    seen:num("seen"),trashed:num("trashed")};
}
export function projectStore(c:Config):RemoteStore{
  if(!enabled(c))throw new Error('Missing project');
  const endpoint='https://firestore.googleapis.com/v1/projects/'+c.ORDERS_PROJECT_ID+'/databases/(default)/documents';
  const call=async(method:string,path:string,body?:unknown)=>{
    const response=await fetch(endpoint+path,{
      method,headers:{Authorization:'Bearer '+await writer(c),'Content-Type':'application/json'},
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(6500),redirect:'manual'
    });
    if(response.status===401)cached=null;
    return response;
  };
  const check=async(response:Response)=>{
    if(response.ok)return true;
    if([409,412].includes(response.status))return false;
    const fault=await response.json() as {error?:{status:string}};
    if(fault.error?.status==='FAILED_PRECONDITION')return false;
    throw new Error('Storage rejected write');
  };
  const path=(id:string)=>'/orders/'+encodeURIComponent(id);
  const revision=(r:string)=>'?currentDocument.updateTime='+encodeURIComponent(r);
  return {
    async get(id){
      const response=await call('GET',path(id));
      if(response.status===404)return null;
      if(!response.ok)throw new Error('Order unavailable');
      const doc=await response.json() as Document;
      return {row:read(doc),revision:doc.updateTime};
    },
    async put(row,rev){
      return check(await call('PATCH',path(row.id)+(rev?revision(rev):'?currentDocument.exists=false'),encode(row)));
    },
    async remove(id,rev){return check(await call('DELETE',path(id)+revision(rev)))},
    async list(customer){
      const names=['id','customer','summary','stage','version','created','updated','price','seen','trashed','search'];
      const where=customer?{fieldFilter:{field:{fieldPath:'customer'},op:'EQUAL',value:{stringValue:customer}}}:undefined;
      const response=await call('POST',':runQuery',{structuredQuery:{from:[{collectionId:'orders'}],where,
        select:{fields:names.map(fieldPath=>({fieldPath}))}}});
      if(!response.ok)throw new Error('Inbox unavailable');
      const result=await response.json() as {document?:Document,error?:unknown}[];
      if(result.some(r=>r.error))throw new Error('Incomplete inbox');
      return result.flatMap(r=>r.document?[read(r.document)]:[]);
    }
  };
}
// Migrate requests from before activation without overwriting a newer decision.
// Remove the local copy only after the remote project has confirmed the record.
export async function migrate(source:D1Database,target:RemoteStore){
  const page=await source.prepare("SELECT * FROM orders ORDER BY updated LIMIT 5").all<Row>();
  for(const row of page.results){
    const existing=await target.get(row.id);
    if(existing){
      if(existing.row.customer!==row.customer||existing.row.request!==row.request||existing.row.version<row.version)
        throw new Error('Migration conflict');
    }else if(!await target.put(row,null))continue;
    await source.batch([
      source.prepare("DELETE FROM orders WHERE id=? AND version=?").bind(row.id,row.version),
      source.prepare("DELETE FROM order_outbox WHERE id=? AND rev=?").bind(row.id,row.version)
    ]);
  }
  return page.results.length;
}
