import {test, before,after} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import { initializeTestEnvironment, assertFails } from "@firebase/rules-unit-testing";
import {doc,getDoc,setDoc,getDocs,updateDoc,collection,deleteDoc,serverTimestamp,writeBatch,setLogLevel} from "firebase/firestore";
import { roleFor, submit, change, readOrder, watch } from "../src/data.js";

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
