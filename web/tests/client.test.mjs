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
