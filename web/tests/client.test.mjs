import {test} from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { destination, page } from "../src/data.js";
const root=async path=>readFile("../"+path,"utf8");
test("one login, automatic role routing and safe draft return",()=>{
  assert.equal(destination(null),"/login");
  assert.equal(destination({owner:false}),"/orders");
  assert.equal(destination({owner:true}),"/admin");
  assert.equal(destination({owner:true},true),"/admin");
  assert.equal(destination({owner:false},true),"/?view=resume");
  assert.equal(destination({owner:false,verify:true}),"/login");
});
test("the public site has no special operator instructions",async()=>{
  const ui=await Promise.all(["index.html","public/orders.js","public/desk.js"].map(root));
  assert.doesNotMatch(ui.join(" "),/Вход (для )?владельца|почт[уа] владельца|Создать или сменить пароль|гостевой доступ|в этом же браузере|\/api\/orders/i);
  assert.doesNotMatch(ui[0],/href="\/admin/);
  assert.match(ui[0],/href="\/login"/);
  assert.match(ui[1],/min="500"/);
  assert.match(ui[1],/Войдите, чтобы отправить/);
  assert.match(ui[2],/Забыли пароль/);
  for(const page of ["login","orders","admin"])assert.match(await root(page+"/index.html"),/route\.js/);
});
test("paging, search, stage and trash keep inbox counts separate",()=>{
  const rows=Array.from({length:25},(_,i)=>({id:String(i),stage:i<12?"review":"accepted",updated:i,trashed:i>22,seen:i>5,request:{title:"Заказ "+i,contact:"@test"}}));
  const results=params=>page(rows,new URLSearchParams(params));
  assert.equal(results({}).items[0].id,"22");
  assert.equal(results({}).items.length,20);
  assert.equal(results({limit:40}).items.length,23);
  assert.equal(results({filter:"trash"}).items.length,2);
  assert.equal(results({filter:"pending"}).items.length,12);
  assert.equal(results({filter:"unread"}).items.length,6);
  assert.equal(results({search:"Заказ 20"}).items.length,1);
  assert.equal(results({filter:"active",search:"@TEST"}).items.length,11);
});

import { canMove, expiresAt, timeLeft, warranty } from "../src/warranty.js";
test("calendar warranty uses Bishkek local time and clamps the final day",()=>{
  const local=s=>Date.parse(s+"+06:00");
  for(const [start,end] of [
    ["2026-08-31T00:12:43.250","2027-02-28T00:12:43.250"],
    ["2027-08-31T23:59:59","2028-02-29T23:59:59"],
    ["2026-12-31T11:40:00","2027-06-30T11:40:00"],
    ["2026-03-01T00:05:15","2026-09-01T00:05:15"]
  ])assert.equal(expiresAt(local(start)),local(end));
  assert.equal(timeLeft(86401000),"1 дн. 00:00:01");
  assert.equal(timeLeft(1),"00:00:01");
  assert.equal(timeLeft(-1),"00:00:00");
});
test("warranty, payment and approval are independent and expire at the exact boundary",()=>{
  const o={stage:"accepted",history:[]},start=Date.parse("2026-12-21T08:10:00Z");
  assert.equal(warranty(o).state,"waiting");
  assert.equal(canMove(o,"ready"),true);
  assert.equal(canMove(o,"delivered"),false);
  for(const stage of ["review","processing","discussion","declined"]){
    assert.equal(canMove({stage},"ready"),false);
    assert.equal(warranty({stage}).canStart,false);
  }
  for(const stage of ["accepted","deposit","testing","development","balance"]){
    assert.equal(warranty({stage}).canStart,true);
  }
  const done={stage:"ready",readyAt:start};
  const end=expiresAt(start);
  assert.equal(canMove(done,"delivered"),true);
  assert.equal(warranty(done,start).ratio,1);
  assert.equal(warranty(done,end-1).left,1);
  assert.equal(warranty(done,end).state,"expired");
  assert.equal(warranty(done,end+1000).ratio,0);
  assert.equal(warranty({stage:"delivered",history:[{stage:"delivered",author:"owner",at:start}]},end).end,end);
  assert.equal(warranty({stage:"delivered",history:[{stage:"delivered",author:"customer",at:start}]}).state,"waiting");
});
test("warranty filters ignore archived orders and include later stages",()=>{
  const t=Date.now(),rows=[{stage:"review"},{stage:"ready",readyAt:t},{stage:"delivered",readyAt:1},{stage:"ready",readyAt:t,trashed:t}];
  const filter=name=>page(rows,new URLSearchParams({filter:name}));
  assert.deepEqual(filter("covered").items,[rows[1]]);
  assert.equal(filter("expired").soonest,expiresAt(t));
  assert.deepEqual(filter("expired").items,[rows[2]]);
});

import { activeCode, formatCode, normalizeCode, ticketStage, dayMs, isTicketKey } from "../src/support.js";
test("support ID is valid for exactly 24h and is independent of the warranty and link",()=>{
  const start=Date.parse("2026-12-21T22:48:15+06:00"),key="ABCD2345EFGH6789JKMN";
  const row={stage:"delivered",readyAt:1,supportAt:start,supportKey:key};
  assert.equal(warranty(row,start).state,"expired");
  assert.equal(activeCode(row,start).left,86400000);
  assert.equal(activeCode(row,start+dayMs-1).left,1);
  assert.equal(activeCode(row,start+dayMs),null);
  assert.equal(activeCode({...row,trashed:start},start+1),null);
  assert.equal(activeCode({stage:"declined"},start),null);
  assert.equal(normalizeCode(formatCode(key).toLowerCase()),key);
  assert.equal(normalizeCode("TL-A14DE316"),null);
  assert.equal(normalizeCode(crypto.randomUUID()),null);
  assert.equal(isTicketKey(key),false);
  assert.equal(isTicketKey(crypto.randomUUID()),true);
  assert.equal(ticketStage(row),"ready");
  assert.equal(ticketStage({stage:"accepted"}),"approved");
  assert.equal(ticketStage({stage:"declined"}),"declined");
  assert.equal(ticketStage({stage:"processing"}),"pending");
});
test("post-approval UI puts ordinary decision buttons away, checkout explains terms",async()=>{
  const desk=await root("public/desk.js");
  assert.match(desk,/staff&&!approved&&options.accepted/);
  assert.match(desk,/Плагин готов/);
  assert.match(desk,/Проверить ID поддержки/);
  assert.match(await root("index.html"),/чек и действующий ID/);
  assert.match(await root("public/orders.js"),/Для поддержки и правок нужны чек/);
});
