import { z } from "zod";

export type Actor = { id: string, owner: boolean };
export class OrderError extends Error {
  status: number;
  constructor(status: number, reason: string) { super(reason); this.status = status; }
}
const cost = z.number().int().min(500).max(999999999);
const id = z.string().uuid();
const stages = ["review","processing","accepted","discussion","deposit","development","testing","balance","delivered","declined"] as const;
const limit = (max: number) => z.string().trim().max(max);
const link = limit(500).url().refine(s => /^https?:\/\//i.test(s) && !new URL(s).username && !new URL(s).password);
const submission = z.object({
  id,
  title: limit(90).min(2),
  category: z.enum(["appearance","tools","mods","server","bots","custom"]),
  features: limit(3500).min(10),
  count: z.number().int().min(1).max(99),
  hosting: z.enum(["none","mine","free","unsure"]),
  links: z.array(link).max(4),
  budget: cost.nullable(),
  negotiable:z.boolean(),
  deadline: limit(10).refine(v => !v || (/^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v))),
  contact: z.string().trim().regex(/^@[a-zA-Z][a-zA-Z0-9_]{3,31}$/),
  extra: limit(1200),
  accepted: z.literal(true)
}).strict();
const change = z.object({id,version:z.number().int().positive(),note:limit(1200),
  stage:z.enum(stages).optional(),price:cost.nullable().optional()}).strict();
export type Row = { id:string,customer:string,request:string,stage:typeof stages[number],price:number|null,
  created:number,updated:number,history:string,version:number,seen:number|null,trashed:number|null,search:string|null };
const fail = (code:number, message:string):never => {throw new OrderError(code,message)};
function present(row:Row) {
  const {customer,request,history,search,...rest}=row;
  return {...rest,request:JSON.parse(request),history:JSON.parse(history)};
}
function decode<T>(schema:z.ZodType<T>,value:unknown):T {
  const result = schema.safeParse(value);
  if (!result.success) return fail(400,"Проверьте поля заявки, сумму и формат ссылок.");
  return result.data;
}

const normalize=(s:string)=>s.trim().toLocaleLowerCase("ru").replace(/ё/g,"е");
const notFound=()=>fail(404,"Заявка больше недоступна.");
const stale=()=>fail(409,"Заявка уже изменилась. Обновите карточку и проверьте новые сообщения.");
const incoming=["review","processing","discussion"];
const actionSchema=z.object({id,version:z.number().int().positive(),action:z.enum(["seen","trash","restore","purge"])}).strict();

export function validSubmission(body:unknown){return decode(submission,body)}

// Queue only IDs and revisions. D1 executes both statements atomically.
async function write(db:D1Database,statement:D1PreparedStatement,orderId:string,revision:number,purge=false){
  const track=db.prepare(`INSERT INTO order_outbox(id,rev) SELECT ?,?
    WHERE ${purge?"NOT ":""}EXISTS (SELECT 1 FROM orders WHERE id=?${purge?"":" AND version=?"})
    ON CONFLICT(id) DO UPDATE SET rev=excluded.rev`);
  const [result]=await db.batch([statement,purge?track.bind(orderId,revision,orderId):track.bind(orderId,revision,orderId,revision)]);
  return result.meta.changes;
}


// The online store keeps its own opaque revision per record. The query layer
// receives the order summary without the long message thread.
export interface RemoteStore {
  get(id:string):Promise<{row:Row,revision:string}|null>;
  put(row:Row,revision:string|null):Promise<boolean>;
  remove(id:string,revision:string):Promise<boolean>;
  list(customer?:string):Promise<Row[]>;
}
export type Store=D1Database|RemoteStore;
const remote=(db:Store):db is RemoteStore=>"put" in db;
function browse(rows:Row[],admin:boolean,actor:Actor,view:string,term:string,args:(string|number)[]){
  const safe=rows.filter(r=>admin||r.customer===actor.id);
  const current=safe.filter(r=>!r.trashed);
  const pending=(r:Row)=>incoming.includes(r.stage);
  const active=(r:Row)=>["accepted","deposit","development","testing","balance"].includes(r.stage);
  const counts={total:current.length,unread:current.filter(r=>!r.seen).length,
    pending:current.filter(pending).length,active:current.filter(active).length};
  const matches=safe.filter(r=>{
    if(!!r.trashed!==(view==="trash"))return false;
    if(r.updated>Number(args[0])||(r.updated===Number(args[0])&&r.id>=String(args[1])))return false;
    if(term&&!(r.search||normalize(r.request)).includes(term))return false;
    if(view==="unread"&&admin)return !r.seen;
    if(view==="pending")return pending(r);
    if(view==="active")return active(r);
    return !stages.includes(view as Row["stage"])||view===r.stage;
  }).sort((a,b)=>b.updated-a.updated||(a.id<b.id?1:a.id>b.id?-1:0));
  return pageResult(matches,counts);
}

export async function submitOrder(db:Store,actor:Actor,body:unknown) {
  const {id:orderId,...data} = validSubmission(body);
  const now=Date.now();
  const history=JSON.stringify([{at:now,author:"customer",stage:"review",price:null,note:""}]);
  const search=normalize([orderId,"TL-"+orderId.slice(0,8),data.title,data.contact].join(" "));
  if(remote(db)){
    const next:Row={id:orderId,customer:actor.id,request:JSON.stringify(data),stage:"review",created:now,
      updated:now,version:1,history,search,seen:null,trashed:null,price:null};
    const prior=await db.get(orderId);
    if(prior){
      if(prior.row.customer!==actor.id||prior.row.trashed||prior.row.request!==next.request)return stale();
      return present(prior.row);
    }
    const rows=await db.list(actor.id);
    if(rows.filter(r=>r.customer===actor.id&&r.created>now-3600000).length>=10)return fail(429,"Попробуйте отправить заявку через час или напишите в Telegram.");
    if(!await db.put(next,null))return stale();
    return present(next);
  }
  await write(db,db.prepare(`INSERT INTO orders (id,customer,request,stage,created,updated,version,history,search)
    SELECT ?,?,?,'review',?,?,1,?,? WHERE
      (SELECT COUNT(*) FROM orders WHERE customer=? AND created>?) < 10
    ON CONFLICT(id) DO NOTHING`).bind(orderId,actor.id,JSON.stringify(data),now,now,history,search,actor.id,now-3600000),orderId,1);
  const row=await db.prepare("SELECT * FROM orders WHERE id=? AND customer=? AND trashed IS NULL").bind(orderId,actor.id).first<Row>();
  if(!row)return fail(429,"Попробуйте отправить заявку через час или напишите в Telegram.");
  if(row.request!==JSON.stringify(data))return fail(409,"Заявка уже отправлена. Проверьте её в «Моих заказах».");
  return present(row);
}

export async function listOrders(db:Store,actor:Actor,query:URLSearchParams){
  const admin=query.get("scope")==="all";
  if(admin&&!actor.owner)return fail(403,"Нет доступа к управлению.");
  const cursor=query.get("before")||"";
  const fields=cursor.split(".");
  if(cursor&&(!/^\d{13}$/.test(fields[0])||!id.safeParse(fields[1]).success))return fail(400,"Обновите список.");
  const args:(string|number)[]=cursor?[Number(fields[0]),fields[1]]:[Number.MAX_SAFE_INTEGER,""];
  const view=query.get("filter")||"all";
  const trash=view==="trash";
  if(trash&&!admin)return fail(403,"Корзина доступна только владельцу.");
  let where=trash?"trashed IS NOT NULL":"trashed IS NULL";
  if(!admin){where+=" AND customer=?";args.push(actor.id)}
  if(view==="unread"&&admin)where+=" AND seen IS NULL";
  else if(view==="pending")where+=" AND stage IN ('review','processing','discussion')";
  else if(view==="active")where+=" AND stage IN ('accepted','deposit','development','testing','balance')";
  else if(stages.includes(view as Row["stage"])){where+=" AND stage=?";args.push(view)}
  const term=normalize((query.get("search")||"").slice(0,95));
  if(remote(db))return browse(await db.list(admin?undefined:actor.id),admin,actor,view,term,args);
  if(term){where+=" AND instr(coalesce(search,lower(request)),?)>0";args.push(term)}
  const countQuery=db.prepare(`SELECT count(*) AS total,
    count(CASE WHEN seen IS NULL THEN 1 END) AS unread,
    count(CASE WHEN stage IN ('review','processing','discussion') THEN 1 END) AS pending,
    count(CASE WHEN stage IN ('accepted','deposit','development','testing','balance') THEN 1 END) AS active
    FROM orders WHERE trashed IS NULL${admin?"":" AND customer=?"}`);
  const [page,counts]=await Promise.all([
    db.prepare(`SELECT * FROM orders WHERE (updated,id)<(?,?) AND ${where} ORDER BY updated DESC,id DESC LIMIT 21`).bind(...args).all<Row>(),
    (admin?countQuery:countQuery.bind(actor.id)).first()
  ]);
  return pageResult(page.results,counts);
}

function pageResult(results:Row[],counts:unknown){
  const items=results.slice(0,20).map(row=>{
    const {history,request,...rest}=present(row);
    return {...rest,request:{title:request.title,category:request.category,contact:request.contact,budget:request.budget}};
  });
  return {items,counts,next:results.length>20?results[19].updated+"."+results[19].id:null};
}

export async function updateOrder(db:Store,actor:Actor,input:unknown) {
  const data=decode(change,input);
  const admin=data.stage!==undefined||data.price!==undefined;
  if(admin&&!actor.owner)return fail(403,"Только разработчик может менять статус и цену.");
  const record=remote(db)?await db.get(data.id):null;
  const row=remote(db)?record?.row:await db.prepare("SELECT * FROM orders WHERE id=? AND trashed IS NULL AND (customer=? OR ?=1)")
    .bind(data.id,actor.id,admin?1:0).first<Row>();
  if(!row||row.trashed||(!admin&&row.customer!==actor.id))return notFound();
  if(row.version!==data.version)return stale();
  const price=data.price===undefined?row.price:data.price;
  const stage=data.stage??row.stage;
  if(!data.note&&price===row.price&&stage===row.stage)return fail(400,"Введите комментарий или измените условия.");
  if(stage==="declined"&&row.stage!=="declined"&&!data.note)return fail(400,"Укажите причину отклонения для клиента.");
  if(!price&&!incoming.includes(stage)&&!["accepted","declined"].includes(stage))return fail(400,"Укажите согласованную цену от 500 сом.");
  const history=JSON.parse(row.history);
  if(new TextEncoder().encode(row.history).length>860000||row.version>=400)return fail(409,"История заполнена. Для продолжения свяжитесь в Telegram.");
  const now=Date.now();
  history.push({at:now,author:admin?"owner":"customer",stage,price,note:data.note});
  const next={...row,updated:now,price,stage,history:JSON.stringify(history),version:row.version+1,seen:admin?now:null};
  if(remote(db)){
    if(!await db.put(next,record!.revision))return stale();
    return present(next);
  }
  const count=await write(db,db.prepare("UPDATE orders SET stage=?,price=?,history=?,updated=?,seen=?,version=version+1 WHERE id=? AND version=? AND trashed IS NULL")
    .bind(stage,price,next.history,now,next.seen,row.id,row.version),row.id,next.version);
  if(count!==1)return stale();
  return present(next);
}

export async function manageOrder(db:Store,actor:Actor,input:unknown) {
  if(!actor.owner)return fail(403,"Управление доступно только владельцу.");
  const {id,version,action}=decode(actionSchema,input);
  if(remote(db)){
    const record=await db.get(id);
    if(!record||record.row.version!==version)return stale();
    const {row,revision}=record;
    if(action==="seen"){
      if(!row.seen&&!row.trashed)await db.put({...row,seen:Date.now()},revision);
    }else if(action==="purge"){
      if(!row.trashed||!await db.remove(id,revision))return stale();
    }else{
      if(!!row.trashed!==(action==="restore"))return stale();
      const now=Date.now();
      if(!await db.put({...row,trashed:action==="trash"?now:null,updated:now,version:version+1},revision))return stale();
    }
    return {ok:true};
  }
  if(action==="seen"){
    await db.prepare("UPDATE orders SET seen=? WHERE id=? AND version=? AND seen IS NULL AND trashed IS NULL")
      .bind(Date.now(),id,version).run();
    return {ok:true};
  }
  const now=Date.now(),purge=action==="purge",restore=action==="restore";
  const statement=purge
    ?db.prepare("DELETE FROM orders WHERE id=? AND version=? AND trashed IS NOT NULL").bind(id,version)
    :db.prepare(`UPDATE orders SET trashed=?,updated=?,version=version+1 WHERE id=? AND version=? AND trashed IS ${restore?"NOT ":""}NULL`)
      .bind(restore?null:now,now,id,version);
  const changed=await write(db,statement,id,version+1,purge);
  if(changed!==1)return stale();
  return {ok:true};
}

export async function getOrder(db:Store,actor:Actor,params:URLSearchParams){
  const orderId=decode(id,params.get("id"));
  const admin=params.get("scope")==="all"&&actor.owner;
  const row=remote(db)?(await db.get(orderId))?.row:await db.prepare("SELECT * FROM orders WHERE id=? AND ((customer=? AND trashed IS NULL) OR ?=1)").bind(orderId,actor.id,admin?1:0).first<Row>();
  if(!row||(!admin&&(row.trashed||row.customer!==actor.id)))return notFound();
  return present(row);
}
