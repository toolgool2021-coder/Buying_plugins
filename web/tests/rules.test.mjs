import {test, before,after} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import { initializeTestEnvironment, assertFails } from "@firebase/rules-unit-testing";
import {doc,getDoc,setDoc,getDocs,updateDoc,collection,deleteDoc,serverTimestamp,writeBatch,setLogLevel} from "firebase/firestore";
import { roleFor, submit, change, readOrder, watch } from "../src/data.js";

import { lookupCode, formatCode, dayMs } from "../src/support.js";
const projectId="demo-plugin-orders";
const a={id:"client1",owner:false},b={id:"client2",owner:false},admin={id:"admin",owner:true};
const sample=()=>({id:crypto.randomUUID(),title:"Тест",features:"Тестовая заявка на плагин",category:"tools",
  extra:"",budget:500,negotiable:true,contact:"@example",hosting:"mine",deadline:"",links:["https://example.org/a"],count:1,accepted:true});
const testOrder=sample();
let env,alice,bob,staff,stranger,unconfirmed;
const form=(db,id)=>doc(db,"applications",id);
const as=(u,verified=true)=>env.authenticatedContext(u.id,{email:u.id+"@example.org",email_verified:verified,firebase:{sign_in_provider:"password"}}).firestore();
before(async()=>{
  setLogLevel("silent");
  env=await initializeTestEnvironment({projectId,firestore:{rules:await readFile("firestore.rules","utf8")}});
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"roles","admin"),{level:"owner"}));
  alice=as(a);bob=as(b,false);staff=as(admin);unconfirmed=as(admin,false);stranger=env.unauthenticatedContext().firestore();
});
after(()=>env?.cleanup());
test("only a strictly typed public browser configuration is readable before sign in",async()=>{
  const ref=doc(stranger,"public","web"), sample={apiKey:"AIza"+"0".repeat(35)};
  const seed=async value=>env.withSecurityRulesDisabled(ctx=>setDoc(doc(ctx.firestore(),"public","web"),value));
  await seed(sample);
  assert.deepEqual((await getDoc(ref)).data(),sample);
  await assertFails(setDoc(doc(alice,"public","web"),sample));
  await assertFails(getDocs(collection(stranger,"public")));
  await assertFails(getDoc(doc(stranger,"public","other")));
  await seed({...sample,secret:"bad"});
  await assertFails(getDoc(ref));
  await seed(sample);
});
test("owner is assigned only by a trusted console, cannot be forged",async()=>{
  assert.equal((await roleFor(staff,{uid:"admin",emailVerified:true})).owner,true);
  assert.equal((await roleFor(alice,{uid:a.id,emailVerified:true})).owner,false);
  assert.equal((await roleFor(unconfirmed,{uid:"admin",emailVerified:false})).verify,true);
  await assertFails(setDoc(doc(alice,"roles",a.id),{level:"owner"}));
  await assertFails(getDoc(doc(bob,"roles","admin")));
  await assertFails(getDocs(collection(alice,"roles")));
  await assertFails(getDocs(collection(unconfirmed,"applications")));
});
test("valid application, atomic throttle and idempotent retry",async()=>{
  assert.equal((await submit(alice,a,testOrder)).id,testOrder.id);
  assert.equal((await submit(alice,a,testOrder)).id,testOrder.id);
  assert.equal((await readOrder(alice,testOrder.id)).history.length,1);
  assert.equal((await readOrder(staff,testOrder.id)).stage,"review");
  assert.equal((await getDoc(doc(alice,"limits",a.id))).data().count,1);
});
test("no unscoped reads, no spoofing, no untrusted status, no user data in trash",async()=>{
  for(const db of [bob,stranger,unconfirmed])await assertFails(getDoc(form(db,testOrder.id)));
  await assertFails(getDocs(collection(alice,"applications")));
  await assertFails(getDoc(doc(alice,"orders","visitor")));
  for(const patch of [{stage:"delivered"},{price:500},{customer:b.id},{trashed:serverTimestamp()},{"history.1.note":"подмена"},{version:100}]){
    await assertFails(updateDoc(form(alice,testOrder.id),patch));
  }
  await assertFails(deleteDoc(form(staff,testOrder.id)));
  await assertFails(setDoc(doc(bob,"limits",b.id),{count:1,last:crypto.randomUUID(),at:serverTimestamp(),start:serverTimestamp()}));
  await assertFails(submit(alice,b,sample()));
  await assertFails(change(alice,admin,{id:testOrder.id,version:1,stage:"accepted",price:500,note:"hack"}));
});
test("validate contact, price, safety of links, consent and server-side identity",async()=>{
  for(const patch of [{contact:""},{budget:499},{links:["javascript:alert(1)"]},{links:["https://a:b@example.org/"]},{accepted:false},{foo:0},{category:"other"},{features:"          "}]){
    await assertFails(submit(bob,b,{...sample(),...patch}));
  }
  await submit(bob,b,{...sample(),budget:null,links:[]});
});
test("realtime inbox is scoped to one user or all for admin",async()=>{
  const count=(db,actor)=>new Promise((ok,fail)=>{const off=watch(db,actor,list=>{off();ok(list.length)},fail)});
  assert.equal(await count(alice,a),1); assert.equal(await count(bob,b),1);assert.equal(await count(staff,admin),2);
});
test("review, quote, customer reply, stale write, decline, trash, restore and purge",async()=>{
  const id=testOrder.id;
  const edit=(version,patch)=>change(staff,admin,{id,version,...patch});
  await edit(1,{action:"seen"});
  await assertFails(edit(1,{price:499,stage:"accepted",note:""}));
  await edit(1,{price:700,stage:"processing",note:"Проверю"});
  const updated=await change(alice,a,{id,version:2,note:"Спасибо"});
  assert.equal(updated.price,700);assert.equal(updated.seen,null);
  await assert.rejects(()=>edit(1,{action:"trash"}),e=>e.status===409);
  await edit(3,{stage:"declined",note:"Ограничение платформы",price:700});
  assert.equal((await readOrder(alice,id)).history[3].author,"owner");
  await edit(4,{action:"trash"});await assertFails(getDoc(form(alice,id)));
  await edit(5,{action:"restore"});assert.equal((await readOrder(alice,id)).version,6);
  await edit(6,{action:"trash"});await edit(7,{action:"purge"});
  assert.equal((await getDoc(form(staff,id))).exists(),false);
});
test("approval is required and only the first owner completion starts the warranty",async()=>{
  const id=(await submit(bob,b,sample())).id;
  const edit=(version,stage,price=null,note="")=>change(staff,admin,{id,version,stage,price,note});
  const direct=(db,version,stage,patch={},price=null)=>updateDoc(form(db,id),{
    version,updated:serverTimestamp(),seen:serverTimestamp(),stage,price,
    ["history."+version]:{author:"owner",at:serverTimestamp(),note:"",price,stage},...patch});
  await assert.rejects(()=>edit(1,"ready"),/одобрите/);
  await assertFails(direct(staff,2,"ready",{readyAt:serverTimestamp()}));
  await assertFails(direct(staff,2,"development",{},500));
  await assertFails(direct(staff,2,"accepted",{readyAt:serverTimestamp()}));
  const approved=await edit(1,"accepted");
  assert.equal(approved.readyAt,null);
  await assertFails(direct(bob,3,"ready",{readyAt:serverTimestamp()}));
  await assertFails(direct(staff,3,"ready"));
  await assertFails(direct(staff,3,"ready",{readyAt:new Date(0)}));
  await assertFails(direct(staff,3,"delivered",{},500));
  const ready=await edit(2,"ready");
  assert.equal(ready.stage,"ready");
  assert.ok(ready.readyAt>0);
  assert.equal(ready.readyAt,ready.history.at(-1).at);
  assert.equal(ready.price,null);
  await assert.rejects(()=>edit(2,"ready"),e=>e.status===409);
  await assertFails(direct(staff,4,"ready",{readyAt:serverTimestamp()}));
  await assertFails(direct(staff,4,"delivered",{readyAt:null},500));
  await assertFails(updateDoc(form(bob,id),{readyAt:new Date(0)}));
  const req={id,version:3,note:"Спасибо"};
  await assert.rejects(()=>change(bob,b,req),/проверенный чек/);
  const {supportKey, supportAt}=await change(bob,b,{id,action:"support"});
  assert.ok(supportAt>0);
  assert.equal((await change(bob,b,{id,action:"support"})).supportKey,supportKey);
  await assert.rejects(()=>change(bob,b,{...req,key:supportKey}),/проверенный чек/);
  await change(staff,admin,{id,action:"receipt",key:supportKey});
  const reply=await change(bob,b,{...req,key:supportKey});
  assert.equal(reply.readyAt,ready.readyAt);
  await edit(4,"balance",800);
  await edit(5,"delivered",800);
  await edit(6,"testing",800);
  assert.equal((await edit(7,"ready",800)).readyAt,ready.readyAt);
  await change(staff,admin,{id,version:8,action:"trash"});
  await change(staff,admin,{id,version:9,action:"restore"});
  assert.equal((await readOrder(bob,id)).readyAt,ready.readyAt);
  await assertFails(getDoc(form(alice,id)));
});
test("rate limit and malformed requests are rejected even with direct writes",async()=>{
  for(let i=0;i<9;i++)await submit(alice,a,sample());
  await assert.rejects(()=>submit(alice,a,sample()),e=>e.status===429);
  const id=crypto.randomUUID(),batch=writeBatch(alice);
  batch.set(doc(alice,"limits",a.id),{start:serverTimestamp(),count:1,at:serverTimestamp(),last:id});
  const {id:ignored,...request}=sample();
  batch.set(form(alice,id),{customer:a.id,request,stage:"review",created:serverTimestamp(),updated:serverTimestamp(),seen:null,trashed:null,price:null,version:1,
    history:{"1":{author:"customer",at:serverTimestamp(),price:null,note:"",stage:"review"}}});
  await assertFails(batch.commit());
});

test("shared link follows decision and timer without revealing private fields",async()=>{
  const id=(await submit(bob,b,sample())).id;
  const edit=(version,stage,note="")=>change(staff,admin,{id,version,stage,note,price:800});
  const reject=await edit(1,"declined","Пока невозможно");
  const key=reject.viewKey;
  assert.notEqual(key,id);
  const projection=db=>doc(db,"checks",key);
  const view=async()=> (await getDoc(projection(stranger))).data();
  assert.deepEqual(await view(),{number:id.slice(0,8),state:"declined",start:null});
  await assertFails(getDocs(collection(stranger,"checks")));
  await assertFails(getDocs(collection(bob,"checks")));
  await assertFails(getDoc(doc(bob,"checkLinks",key)));
  await assertFails(getDoc(doc(stranger,"checkLinks",key)));
  await assertFails(updateDoc(projection(staff),{customer:"personal"}));
  await assertFails(updateDoc(projection(bob),{state:"ready"}));
  await assertFails(updateDoc(form(bob,id),{viewKey:crypto.randomUUID()}));
  await assert.rejects(()=>change(bob,b,{id,action:"support"}));
  assert.equal((await edit(2,"accepted")).viewKey,key);
  assert.equal((await view()).state,"approved");
  const ready=await edit(3,"ready");
  assert.equal((await view()).start.toMillis(),ready.readyAt);
  await edit(4,"delivered");
  assert.equal((await view()).start.toMillis(),ready.readyAt);
  const action=(version,action)=>change(staff,admin,{id,version,action});
  await action(5,"trash");
  await assertFails(view());
  await action(6,"restore");
  assert.equal((await view()).state,"ready");
  await action(7,"trash");await action(8,"purge");
  await assertFails(view());
});
test("only the customer issues a 24h ID, the owner verifies a receipt, and old codes stop resolving",async()=>{
  const id=(await submit(bob,b,sample())).id;
  const issue=()=>change(bob,b,{id,action:"support"});
  await assert.rejects(issue);
  await change(staff,admin,{id,version:1,stage:"accepted",price:550,note:""});
  await assert.rejects(issue);
  await change(staff,admin,{id,version:2,stage:"ready",price:550,note:""});
  const wrong="Z".repeat(20);
  const forceIssue=async key=>{
    const batch=writeBatch(bob);
    batch.update(form(bob,id),{supportAt:serverTimestamp(),supportKey:key});
    batch.set(doc(bob,"supportIds",key),{order:id,at:serverTimestamp()});
    return batch.commit();
  };
  await assertFails(updateDoc(form(bob,id),{supportAt:serverTimestamp(),supportKey:wrong}));
  await assertFails(setDoc(doc(bob,"supportIds",wrong),{order:id,at:serverTimestamp()}));
  await assertFails(change(alice,a,{id,action:"support"}));
  const o=await issue(),key=o.supportKey;
  await assertFails(forceIssue(wrong));
  await assertFails(getDoc(doc(bob,"supportIds",key)));
  await assertFails(getDocs(collection(staff,"supportIds")));
  await assertFails(updateDoc(form(bob,id),{receiptAt:serverTimestamp()}));
  const find=()=>lookupCode(staff,admin,formatCode(key).toLowerCase());
  assert.equal((await find()).id,id);
  await assert.rejects(()=>lookupCode(bob,b,key));
  const attempt=k=>updateDoc(form(bob,id),{version:4,updated:serverTimestamp(),seen:null,
    "history.4":{at:serverTimestamp(),author:"customer",stage:"ready",price:550,note:"Помощь",supportKey:k}});
  await assertFails(attempt(key));
  await change(staff,admin,{id,action:"receipt",key});
  await assertFails(attempt(wrong));
  // Exercise server enforcement, independent of the device clock.
  const old=new Date(Date.now()-dayMs-1);
  await env.withSecurityRulesDisabled(async ctx=>{
    const root=ctx.firestore();
    await updateDoc(form(root,id),{supportAt:old});
    await updateDoc(doc(root,"supportIds",key),{at:old});
  });
  await assert.rejects(find,/истёк/);
  await assertFails(attempt(key));
  const fresh=await issue();
  assert.notEqual(fresh.supportKey,key);
  await assert.rejects(find,/истёк/);
  await assertFails(attempt(key));
  await attempt(fresh.supportKey);
  await change(staff,admin,{id,action:"trash",version:4});
  await assert.rejects(()=>lookupCode(staff,admin,fresh.supportKey));
  await change(staff,admin,{id,action:"purge",version:5});
});

test("older deliveries share their original date and simultaneous ID requests agree",async()=>{
  const {id,...request}=sample(), at=new Date(Date.now()-225*dayMs);
  await env.withSecurityRulesDisabled(ctx=>setDoc(form(ctx.firestore(),id),{
    customer:b.id,request,created:at,updated:at,seen:at,trashed:null,price:750,version:2,stage:"delivered",
    history:{
      "1":{at,author:"customer",stage:"review",price:null,note:""},
      "2":{at,author:"owner",stage:"delivered",price:750,note:"Готово"}
    }
  }));
  const share={id,action:"share"};
  await assert.rejects(()=>change(bob,b,share));
  const link=await change(staff,admin,share);
  assert.equal((await change(staff,admin,share)).viewKey,link.viewKey);
  const card=(await getDoc(doc(stranger,"checks",link.viewKey))).data();
  assert.equal(card.state,"ready");
  assert.equal(card.start.toMillis(),at.getTime());
  const issue={id,action:"support"};
  const [first,second]=await Promise.all([change(bob,b,issue),change(as(b),b,issue)]);
  assert.ok(first.supportKey);
  assert.equal(first.supportKey,second.supportKey);
  assert.equal(first.supportAt,second.supportAt);
  assert.equal((await lookupCode(staff,admin,formatCode(first.supportKey))).id,id);
  assert.equal((await getDoc(doc(stranger,"checks",link.viewKey))).data().start.toMillis(),at.getTime());
});
