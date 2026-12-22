import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import {submitOrder,listOrders,updateOrder,getOrder,manageOrder} from '../lib/order-service.ts';

function database(){
 const db=new DatabaseSync(':memory:');
 for(const file of fs.readdirSync('drizzle').filter(f=>f.endsWith('.sql')).sort())db.exec(fs.readFileSync('drizzle/'+file,'utf8'));
 return {batch:queries=>queries.map(q=>q.run()),prepare(sql){
   const statement=db.prepare(sql);
   return {all:()=>({results:statement.all()}),first:()=>statement.get(),bind(...params){
     return {run:()=>({meta:statement.run(...params)}),first:()=>statement.get(...params),all:()=>({results:statement.all(...params)})};
   }};
 }};
}
const admin={id:'site:owner',owner:true}, guest={id:'visitor:guest',owner:false},other={id:'site:other',owner:false};
const valid=()=>({id:crypto.randomUUID(),title:'Тест',category:'custom',features:'Тест категории. Нужна удобная кнопка.',count:2,
  hosting:'free',links:['https://example.org/'],budget:500,negotiable:true,deadline:'',contact:'@tl_customer',extra:'',accepted:true});
const err=status=>e=>e.status===status;
const q=data=>new URLSearchParams(data);
test('minimum 500 even with negotiation, mandatory contact and valid links',async()=>{
 const db=database();
 for(const bad of [{budget:499},{budget:50,negotiable:false},{contact:''},{contact:'@ '},{budget:500.5},
  {links:['javascript:alert(1)']},{count:0},{accepted:false},{stage:'delivered'},{deadline:'2028-02-31'}]){
   await assert.rejects(()=>submitOrder(db,guest,{...valid(),...bad}),err(400));
 }
 const result=await submitOrder(db,guest,{...valid(),budget:null});
 assert.equal(result.request.negotiable,true);assert.equal(result.price,null);
});
test('repeat submit, private history, separate owner list and pricing',async()=>{
 const db=database(),form=valid(),o=await submitOrder(db,guest,form);
 assert.equal((await submitOrder(db,guest,form)).id,o.id);
 assert.equal((await listOrders(db,guest,q())).items.length,1);
 assert.equal((await listOrders(db,other,q())).items.length,0);
 assert.equal((await listOrders(db,admin,q({scope:'all'}))).items.length,1);
 assert(!Object.hasOwn(o,'customer'));
 await assert.rejects(()=>getOrder(db,other,q({id:o.id})),err(404));
 await assert.rejects(()=>listOrders(db,guest,q({scope:'all'})),err(403));
 await assert.rejects(()=>updateOrder(db,guest,{id:o.id,version:1,price:500,note:''}),err(403));
 await assert.rejects(()=>updateOrder(db,other,{id:o.id,version:1,note:'другой автор'}),err(404));
 await assert.rejects(()=>updateOrder(db,admin,{id:o.id,version:1,price:499,note:''}),err(400));
 await assert.rejects(()=>updateOrder(db,admin,{id:o.id,version:1,stage:'development',note:''}),err(400));
});
test('full order lifecycle, manual payments, customer note and conflict on stale edit',async()=>{
 const db=database(),form=valid();let o=await submitOrder(db,guest,form);
 for(const stage of ['processing','accepted','discussion','deposit','development','testing','balance','delivered']){
   o=await updateOrder(db,admin,{id:o.id,stage,price:501,version:o.version,note:'Изменение этапа'});
   assert.equal(o.stage,stage);
 }
 await assert.rejects(()=>updateOrder(db,admin,{id:o.id,stage:'review',version:1,note:'old'}),err(409));
 o=await updateOrder(db,guest,{id:o.id,version:o.version,note:'Всё работает'});
 assert.equal(o.history.length,10);assert.equal(o.price,501);assert.equal(o.history.at(-1).author,'customer');
 assert.deepEqual(o,await getOrder(db,guest,q({id:o.id})));
});
test('hourly limit and paginated list',async()=>{
 const db=database();
 for(let i=0;i<21;i++)await submitOrder(db,{id:'guest'+Math.floor(i/10),owner:false},valid());
 await assert.rejects(()=>submitOrder(db,{id:'guest0',owner:false},valid()),err(429));
 const a=await listOrders(db,admin,q({scope:'all'}));
 const b=await listOrders(db,admin,q({scope:'all',before:a.next}));
 assert.equal(a.items.length,20);assert.equal(b.items.length,1);assert.equal(b.next,null);
});
import {visitor} from "../lib/guest.ts";
test("guest browser key isolates new orders, survives reload and grants no owner access",async()=>{
  const db=database(),req=new Request("https://example.org/api/orders");
  assert.equal(await visitor(req),null);
  const v=await visitor(req,true), w=await visitor(req,true);
  assert.notEqual(v.id,w.id);
  assert.match(v.header,/HttpOnly; Secure; SameSite=Lax/);
  const again=await visitor(new Request(req,{headers:{cookie:v.header.split(';')[0]}}));
  assert.equal(again.id,v.id);
  const o=await submitOrder(db,{id:v.id,owner:false},valid());
  assert.equal((await listOrders(db,{id:again.id,owner:false},q())).items[0].id,o.id);
  assert.equal((await listOrders(db,{id:w.id,owner:false},q())).items.length,0);
});
test("staff only seen, search, reason for refusal, trash, restore and final erasure",async()=>{
  const db=database();
  let o=await submitOrder(db,guest,valid());
  const scope={scope:'all'},mine=q({id:o.id});
  const action=(act,a=admin)=>manageOrder(db,a,{id:o.id,action:act,version:o.version});
  assert.equal((await listOrders(db,admin,q({...scope,search:"ТЕСТ"}))).items.length,1);
  assert.equal((await listOrders(db,admin,q({...scope,search:"wrong"}))).items.length,0);
  assert.equal((await listOrders(db,admin,q({...scope,filter:"unread"}))).items.length,1);
  for(const op of ['seen','trash','restore','purge'])await assert.rejects(()=>action(op,guest),err(403));
  await action('seen');
  assert.equal((await listOrders(db,admin,q({...scope,filter:"unread"}))).items.length,0);
  await assert.rejects(()=>action('purge'),err(409));
  await assert.rejects(()=>updateOrder(db,admin,{id:o.id,stage:'declined',version:o.version,note:' '}),err(400));
  o=await updateOrder(db,admin,{id:o.id,stage:'processing',version:o.version,note:''});
  o=await updateOrder(db,admin,{id:o.id,stage:'declined',version:o.version,note:'Функция недоступна'});
  assert.equal((await getOrder(db,guest,mine)).history.at(-1).note,'Функция недоступна');
  await action('trash');
  assert.equal((await listOrders(db,guest,q())).items.length,0);
  await assert.rejects(()=>getOrder(db,guest,mine),err(404));
  await assert.rejects(()=>updateOrder(db,guest,{id:o.id,version:o.version+1,note:'test'}),err(404));
  o=await getOrder(db,admin,q({id:o.id,...scope}));
  await action('restore');o=await getOrder(db,guest,mine);assert.equal(o.trashed,null);
  await action('trash');o=await getOrder(db,admin,q({id:o.id,...scope}));await action('purge');
  await assert.rejects(()=>getOrder(db,admin,q({id:o.id,...scope})),err(404));
  assert.equal((await listOrders(db,admin,q({...scope,filter:"trash"}))).items.length,0);
});

import { enabled,projectStore,signIn,isOperator,migrate,sendSetupLink } from '../lib/firebase-orders.ts';
const config={ORDERS_PROJECT_ID:'tl-plugin-orders-test',ORDERS_WEB_KEY:'test',ORDERS_OWNER_UID:'owner',
  ORDERS_WRITER_UID:'server',ORDERS_WRITER_EMAIL:'server@example.invalid',ORDERS_WRITER_PASSWORD:'test-only'};
test('a different project or incomplete configuration cannot access orders',()=>{
  assert.equal(enabled({}),false);
  assert.throws(()=>enabled({...config,ORDERS_PROJECT_ID:'unrelated'}));
  assert.throws(()=>enabled({...config,ORDERS_WRITER_UID:'owner'}));
  assert.throws(()=>enabled({...config,ORDERS_OWNER_UID:undefined}));
  assert.equal(enabled(config),true);
});
test('private login checks pinned UID from identity service and ignores forged credentials',async t=>{
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    const body=JSON.parse(init.body);
    if(url.includes('lookup'))return Response.json({users:[{localId:body.idToken==='right'?'owner':'someone'}]});
    return Response.json({localId:body.password==='test'?'owner':'someone',idToken:'right'});
  });
  assert.equal(await signIn(config,{email:'owner@example.invalid',password:'bad'}),null);
  const cookie=await signIn(config,{email:'owner@example.invalid',password:'test'});
  assert.match(cookie,/Secure; HttpOnly; SameSite=Strict/);
  const fake=value=>new Request('https://example.org',{headers:{cookie:value}});
  assert.equal(await isOperator(config,fake(cookie)),true);
  assert.equal(await isOperator(config,fake(cookie.replace('right','wrong'))),false);
});
test('dedicated remote store, migration, permissions, conditional updates and deletion',async t=>{
  let revision=0;
  const docs=new Map();
  t.mock.method(globalThis,'fetch',async (url,init)=>{
    if(url.startsWith('https://identitytoolkit.googleapis.com/'))return Response.json({idToken:'access',localId:'server',expiresIn:'3600'});
    assert.equal(init.headers.Authorization,'Bearer access');
    assert.ok(url.startsWith('https://firestore.googleapis.com/v1/projects/tl-plugin-orders-test/'));
    const u=new URL(url),path=u.pathname.split('/').at(-1),doc=docs.get(path);
    if(path==='documents:runQuery'){
      const {structuredQuery:{where,select}}=JSON.parse(init.body),rows=[];
      for(const item of docs.values()){
        if(where&&item.fields.customer.stringValue!==where.fieldFilter.value.stringValue)continue;
        rows.push({document:{fields:Object.fromEntries(select.fields.map(({fieldPath:f})=>[f,item.fields[f]]))}});
      }
      return Response.json(rows);
    }
    if(init.method==='GET')return doc?Response.json(doc):Response.json({},{status:404});
    if(u.searchParams.has('currentDocument.exists')?!!doc:doc?.updateTime!==u.searchParams.get('currentDocument.updateTime'))
      return Response.json({},{status:409});
    if(init.method==='DELETE')docs.delete(path);
    else docs.set(path,{fields:JSON.parse(init.body).fields,updateTime:String(++revision)});
    return Response.json({});
  });
  const local=database(),online=projectStore(config);
  const staged=await submitOrder(local,guest,valid());
  assert.equal(await migrate(local,online),1);
  assert.equal((await listOrders(local,admin,q({scope:'all'}))).items.length,0);
  assert.deepEqual(await getOrder(online,guest,q({id:staged.id})),staged);
  const form=valid(),o=await submitOrder(online,guest,form);
  assert.deepEqual(await submitOrder(online,guest,form),o);
  assert.equal((await listOrders(online,admin,q({scope:'all',filter:'unread'}))).items.length,2);
  assert.equal((await listOrders(online,other,q())).items.length,0);
  await assert.rejects(()=>getOrder(online,other,q({id:o.id})),err(404));
  await assert.rejects(()=>updateOrder(online,guest,{id:o.id,stage:'accepted',note:'',version:1}),err(403));
  await assert.rejects(()=>manageOrder(online,guest,{id:o.id,version:1,action:'trash'}),err(403));
  const old=await online.get(o.id);
  const update=await updateOrder(online,admin,{id:o.id,stage:'accepted',price:550,version:1,note:'Можно сделать'});
  assert.equal(update.price,550);
  assert.equal(await online.put(old.row,old.revision),false);
  assert.equal((await getOrder(online,guest,q({id:o.id}))).stage,'accepted');
  await manageOrder(online,admin,{id:o.id,version:2,action:'trash'});
  await assert.rejects(()=>getOrder(online,guest,q({id:o.id})),err(404));
  await manageOrder(online,admin,{id:o.id,version:3,action:'restore'});
  await manageOrder(online,admin,{id:o.id,version:4,action:'trash'});
  await manageOrder(online,admin,{id:o.id,version:5,action:'purge'});
  assert.equal(await online.get(o.id),null);
});
test('ordering UI contains no service login or wallpaper chooser',()=>{
  const ui=['index.html','public/main.js','public/desk.js','public/orders.js','public/scene.js','public/effects.js','public/model.js'].map(f=>fs.readFileSync(f,'utf8')).join(' ');
  assert.doesNotMatch(ui,/Вход владельца|Создать или сменить пароль|Firebase|data-bg=|data-scene=|Сменить пейзаж/);
});

test('only the confirmed owner can enter the panel or request the setup message',async t=>{
  const mail='owner@example.invalid',settings={...config,ORDER_OWNER_EMAIL:mail};
  const user={localId:'owner',email:mail,emailVerified:false},messages=[];
  t.mock.method(globalThis,'fetch',async(url,init)=>{
    const body=JSON.parse(init.body);
    if(url.includes('sendOobCode')){messages.push(body);return Response.json({})}
    if(url.includes('lookup'))return Response.json({users:[user]});
    return Response.json({localId:'owner',idToken:'test-token'});
  });
  await sendSetupLink(settings,'visitor@example.invalid');
  assert.deepEqual(messages,[]);
  await sendSetupLink(settings,mail);
  assert.deepEqual(messages,[{email:mail,requestType:'PASSWORD_RESET'}]);
  const credentials={email:mail,password:'test'};
  assert.equal(await signIn(settings,credentials),'unverified');
  assert.equal(messages.length,1);
  assert.equal(await signIn(settings,{...credentials,verify:true}),'unverified');
  assert.equal(messages[1].requestType,'VERIFY_EMAIL');
  user.emailVerified=true;
  const cookie=await signIn(settings,credentials);
  const req=new Request('https://example.org',{headers:{cookie}});
  assert.equal(await isOperator(settings,req),true);
  user.email='different@example.invalid';
  assert.equal(await isOperator(settings,req),false);
  assert.equal(await signIn(settings,credentials),null);
});

import vm from 'node:vm';
test('3D puzzle draws real faces and keeps rendering after every animation without WebGL',()=>{
  const noop=()=>{},gradient=()=>({addColorStop:noop});
  let next,clock=0,faces=0;
  const pen=new Proxy({createLinearGradient:gradient,createRadialGradient:gradient,
    getImageData:()=>({data:new Uint8Array(45*45*4).fill(255)}),
    moveTo(x,y){assert.ok(Number.isFinite(x+y));faces++}
  },{get:(t,k)=>t[k]??noop});
  const make=()=>({classList:{add:noop,remove:noop},style:{},dataset:{},addEventListener:noop,
    setAttribute:noop,setPointerCapture:noop,offsetLeft:0,offsetTop:0,offsetWidth:285,offsetHeight:285,parentElement:{offsetLeft:0,offsetTop:0},
    getBoundingClientRect:()=>({width:390,height:810}),append(child){this.child=child},
    getContext:kind=>kind==='2d'?pen:null});
  const nodes=new Map(),find=k=>{
    if(k==='dialog[open]')return null;
    if(!nodes.has(k))nodes.set(k,make());
    return nodes.get(k);
  };
  class Observer {observe(){}}
  const context=vm.createContext({window:{},devicePixelRatio:1,performance:{now:()=>clock},
    document:{querySelector:find,querySelectorAll:()=>[],documentElement:make(),createElement:make,
      addEventListener:noop,dispatchEvent:noop},matchMedia:()=>({matches:false}),Event,
    addEventListener:noop,ResizeObserver:Observer,IntersectionObserver:Observer,
    requestAnimationFrame:fn=>{next=fn},cancelAnimationFrame:noop,setTimeout:noop,clearTimeout:noop});
  for(const f of ['outlines','model','scene'])vm.runInContext(fs.readFileSync('public/'+f+'.js','utf8'),context);
  assert.equal(find('.tilt').child.dataset.renderer,'canvas3d');
  for(const mode of ['6','7','1','2','3','5','0','6']){
    find('#piece').onclick({detail:1});
    assert.equal(find('.art').dataset.mode,mode);
    for(let n=0;n<3;n++){
      const before=faces,draw=next;next=null;draw(clock+=50);
      assert.ok(faces-before>100);
      assert.equal(typeof next,'function');
    }
  }
  const piece=find('#piece');
  const touch={pointerId:4,button:0,clientX:90,clientY:128};
  piece.onpointerdown(touch);
  next(clock+=960);
  piece.onpointerup(touch);
  piece.onclick({detail:1});
  assert.equal(find('.art').dataset.mode,'4');
  next(clock+=40);
  piece.onpointerdown(touch);
  piece.onpointercancel(touch);
  assert.equal(find('.art').dataset.mode,'4');
  piece.onpointerdown(touch);
  piece.onpointerup(touch);
  piece.onclick({detail:1});
  assert.equal(find('.art').dataset.mode,'7');
  find('#fx').onclick();
  assert.equal(piece.disabled,true);
});
