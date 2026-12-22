import { doc, runTransaction, serverTimestamp } from "firebase/firestore";

const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const dayMs=86400000;
export const ticketStage=o=>o.readyAt!=null||o.stage==="delivered"?"ready":
  o.stage==="declined"?"declined":["accepted","deposit","development","testing","balance"].includes(o.stage)?"approved":"pending";
export const eligible=o=>!o.trashed && ticketStage(o)==="ready";
export function activeCode(o,now=Date.now()){
  if(!eligible(o)||!o.supportKey||o.supportAt==null)return null;
  const end=o.supportAt+dayMs;
  return end>now?{key:o.supportKey,end,left:Math.min(dayMs,end-now)}:null;
}
export function formatCode(key){
  return "SUP-"+key.match(/.{4}/g).join("-");
}
export function normalizeCode(text){
  const value=text.trim().toUpperCase().replace(/[\s-]/g,"");
  const key=value.length===23&&value.startsWith("SUP")?value.slice(3):value;
  return /^[A-HJ-NP-Z2-9]{20}$/.test(key)?key:null;
}
function newKey(){
  return Array.from(crypto.getRandomValues(new Uint8Array(20)),b=>alphabet[b&31]).join("");
}
const now=serverTimestamp;
const keyRef=(db,key)=>doc(db,"supportIds",key);
const bad=message=>Object.assign(new Error(message),{status:400});
const missing=()=>bad("ID недействителен или истёк. Попросите клиента показать текущий ID.");
export const isTicketKey=value=>/^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(value);

// Publish only a display number, a coarse status and a server timestamp.
// The private binding lets rules invalidate a link as soon as an order is archived.
export function projectStatus(db,tx,ref,order,next){
  const stage=ticketStage(next);
  if(!order.viewKey&&stage==="pending")return {};
  const token=order.viewKey||crypto.randomUUID();
  if(!order.viewKey)tx.set(doc(db,"checkLinks",token),{order:ref.id});
  const legacy=Object.values(next.history).find(e=>e.author==="owner"&&e.stage==="delivered");
  tx.set(doc(db,"checks",token),{number:ref.id.slice(0,8),state:stage,
    start:stage==="ready"?next.readyAt??legacy?.at??null:null});
  return order.viewKey?{}:{viewKey:token};
}
export function removeStatus(db,tx,order){
  if(order.viewKey){
    tx.delete(doc(db,"checks",order.viewKey));
    tx.delete(doc(db,"checkLinks",order.viewKey));
  }
  if(order.supportKey)tx.set(keyRef(db,order.supportKey),{retired:true});
}
export async function issueCode(db,actor,ref){
  const key=newKey();
  await runTransaction(db,async tx=>{
    const current=(await tx.get(ref)).data();
    if(!current||current.customer!==actor.id||!eligible(current))throw bad("ID доступен заказчику после готовности плагина.");
    if(current.supportKey){
      // The server decides expiry, including for clients with an inaccurate clock.
      if(current.supportAt.toMillis()+dayMs>Date.now())return;
      tx.set(keyRef(db,current.supportKey),{retired:true});
    }
    tx.set(keyRef(db,key),{order:ref.id,at:now()});
    tx.update(ref,{supportKey:key,supportAt:now()});
  });
}
export async function lookupCode(db,actor,text){
  const key=normalizeCode(text);
  if(!actor.owner||!key)throw missing();
  try{
    const entry=await runTransaction(db,async tx=>(await tx.get(keyRef(db,key))).data());
    if(!entry?.order)throw missing();
    return {id:entry.order,key};
  }catch(e){
    if(e.code==="permission-denied")throw missing();
    throw e;
  }
}
export async function verifyReceipt(db,actor,ref,key){
  if(!actor.owner||!key)throw missing();
  await runTransaction(db,async tx=>{
    const entry=(await tx.get(keyRef(db,key))).data();
    const current=(await tx.get(ref)).data();
    if(entry?.order!==ref.id||!current||current.supportKey!==key||!eligible(current))throw missing();
    if(!current.receiptAt)tx.update(ref,{receiptAt:now()});
  });
}
export async function createLink(db,actor,ref){
  if(!actor.owner)throw bad("Операция недоступна.");
  await runTransaction(db,async tx=>{
    const data=(await tx.get(ref)).data();
    if(!data||data.trashed||ticketStage(data)==="pending")throw bad("Сначала примите решение по заявке.");
    const patch=projectStatus(db,tx,ref,data,data);
    if(patch.viewKey)tx.update(ref,patch);
  });
}
