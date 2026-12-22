import { collection, doc, where, query, getDocFromServer, runTransaction, serverTimestamp, onSnapshot } from "firebase/firestore";
import { warranty, canMove } from "./warranty.js";
import { eligible, activeCode, projectStatus, removeStatus, issueCode, verifyReceipt, createLink } from "./support.js";

export const problem = (message,status=400) => Object.assign(new Error(message),{status});
const unavailable = () => problem("Заявка недоступна.",404);
const stale = () => problem("Заявку уже изменили. Обновите её перед сохранением.",409);
const normal = s => s.trim().toLowerCase().replaceAll("ё","е");
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const stamp = value => value?.toMillis() ?? null;
const now = serverTimestamp;
const idPath = (db,id) => {
  if(!uuid.test(id))throw unavailable();
  return doc(db,"applications",id);
};
const record = snap => {
  if(!snap.exists())throw unavailable();
  const d=snap.data({serverTimestamps:"estimate"});
  return {...d,id:snap.id,created:stamp(d.created),updated:stamp(d.updated),seen:stamp(d.seen),trashed:stamp(d.trashed),
    readyAt:stamp(d.readyAt),supportAt:stamp(d.supportAt),receiptAt:stamp(d.receiptAt),history:Object.values(d.history).map(entry=>({...entry,at:stamp(entry.at)}))};
};

export const destination = (actor,resume=false) =>
  !actor ? "/login" : actor.verify ? "/login" : actor.owner ? "/admin" : resume ? "/?view=resume" : "/orders";

export async function roleFor(db,user){
  if(!user)return null;
  const level=(await getDocFromServer(doc(db,"roles",user.uid))).data()?.level;
  return {id:user.uid,owner:level==="owner" && user.emailVerified,verify:level==="owner" && !user.emailVerified};
}

export function page(rows,params){
  const view=params.get("filter")||"all", term=normal(params.get("search")||"");
  const queue=r=>["review","processing","discussion"].includes(r.stage);
  const active=r=>["accepted","deposit","development","testing","ready","balance"].includes(r.stage);
  const at=Date.now();
  const inbox=rows.filter(r=>!r.trashed);
  const filtered=rows.filter(r=>{
    if(Boolean(r.trashed)!==(view==="trash"))return false;
    if(term&&!normal([r.id,"TL-"+r.id.slice(0,8),r.request.title,r.request.contact].join(" ")).includes(term))return false;
    if(view==="unread")return !r.seen;
    if(view==="pending")return queue(r);
    if(view==="active")return active(r);
    if(view==="covered"||view==="expired")return warranty(r,at).state===view;
    return view==="trash"||view==="all"||view===r.stage;
  }).sort((a,b)=>b.updated-a.updated||b.id.localeCompare(a.id));
  const size=Math.max(20,Number(params.get("limit"))||20);
  // Refresh both warranty filters at expiry even if the current list is empty.
  let soonest=null;
  for(const order of inbox){
    const {end}=warranty(order,at);
    if(end>at && (!soonest || end<soonest))soonest=end;
  }
  return {items:filtered.slice(0,size),soonest,next:filtered.length>size,counts:{unread:inbox.filter(r=>!r.seen).length,pending:inbox.filter(queue).length}};
}

export function watch(db,actor,update,error){
  const base=collection(db,"applications");
  const stream=actor.owner?base:query(base,where("customer","==",actor.id),where("trashed","==",null));
  return onSnapshot(stream,{includeMetadataChanges:true},snapshot=>{
    if(snapshot.metadata.hasPendingWrites || snapshot.metadata.fromCache)return;
    update(snapshot.docs.map(record));
  },error);
}
export const readOrder = async (db,id)=>record(await getDocFromServer(idPath(db,id)));

export async function submit(db,actor,payload){
  const {id,...request}=payload;
  const ref=idPath(db,id),limit=doc(db,"limits",actor.id);
  return runTransaction(db,async tx=>{
    const current=(await tx.get(limit)).data();
    if(current?.last===id){
      const order=await tx.get(ref);
      if(order.exists()&&order.data().customer===actor.id&&Object.keys(request).every(key=>
        JSON.stringify(order.data().request[key])===JSON.stringify(request[key])))return {id};
      throw stale();
    }
    const reset=!current||Date.now()-stamp(current.start)>=3600000;
    if(!reset&&current.count>=10)throw problem("За час можно отправить до 10 заявок. Попробуйте позже.",429);
    tx.set(limit,{start:reset?now():current.start,count:reset?1:current.count+1,at:now(),last:id});
    tx.set(ref,{customer:actor.id,request,created:now(),updated:now(),stage:"review",
      seen:null,trashed:null,price:null,version:1,history:{"1":{author:"customer",at:now(),stage:"review",price:null,note:""}}});
    return {id};
  });
}

export async function change(db,actor,body){
  const ref=idPath(db,body.id);
  if(["support","receipt","share"].includes(body.action)){
    if(body.action==="support"){
      try{await issueCode(db,actor,ref)}
      catch(error){
        // A simultaneous click on another device can win before this write is
        // checked. Show its server-confirmed ID without extending its lifetime.
        if(error.code!=="permission-denied")throw error;
        const current=await readOrder(db,body.id);
        if(current.customer!==actor.id||!activeCode(current))throw error;
        return current;
      }
    }
    if(body.action==="receipt")await verifyReceipt(db,actor,ref,body.key);
    if(body.action==="share")await createLink(db,actor,ref);
    return readOrder(db,body.id);
  }
  await runTransaction(db,async tx=>{
    const snap=await tx.get(ref);
    const order=record(snap);
    if(body.version!==order.version)throw stale();
    if(!actor.owner && (body.action||body.stage!==undefined||body.price!==undefined))throw unavailable();
    const version=order.version+1;
    if(body.action){
      switch(body.action){
        case "seen":if(!order.seen && !order.trashed)tx.update(ref,{seen:now()});break;
        case "purge":if(!order.trashed)throw stale();removeStatus(db,tx,order);tx.delete(ref);break;
        case "trash":
        case "restore":
          if(Boolean(order.trashed)!==(body.action==="restore"))throw stale();
          tx.update(ref,{trashed:body.action==="trash"?now():null,updated:now(),version});break;
        default:throw unavailable();
      }
      return;
    }
    if(order.trashed)throw unavailable();
    const price=actor.owner?body.price:order.price,stage=actor.owner?body.stage:order.stage,note=body.note.trim();
    if(!canMove(order,stage))throw problem("Сначала одобрите заявку. Перед передачей отметьте готовность плагина.");
    if(!note&&order.stage===stage&&order.price===price)throw problem("Напишите сообщение или измените условия.");
    if(stage==="declined"&&order.stage!==stage&&!note)throw problem("Укажите причину отклонения.");
    if(order.history.length>=400)throw problem("История заполнена. Для продолжения свяжитесь в Telegram.");
    if(!actor.owner && eligible(order) && (!order.receiptAt||activeCode(order)?.key!==body.key||!body.key))
      throw problem("Для поддержки нужны действующий ID и проверенный чек.");
    const ready=actor.owner && stage==="ready" && order.readyAt==null ? {readyAt:now()} : {};
    const linked=actor.owner && (order.stage!==stage||!order.viewKey)
      ?projectStatus(db,tx,ref,snap.data(),{...snap.data(),stage,...ready}):{};
    tx.update(ref,{version,updated:now(),seen:actor.owner?now():null,price,stage,...ready,...linked,
      ["history."+version]:{at:now(),author:actor.owner?"owner":"customer",stage,price,note,...(!actor.owner&&eligible(order)?{supportKey:body.key}:{})}});
  });
  return body.action?{ok:true}:readOrder(db,body.id);
}
