import { env } from "cloudflare:workers";
import { listOrders,getOrder,submitOrder,updateOrder,manageOrder,validSubmission,OrderError } from "../../../lib/order-service";
import { enabled,projectStore,signIn,sendSetupLink,isOperator,sessionCookie,migrate } from "../../../lib/firebase-orders";
import { hasGuest,visitor } from "../../../lib/guest";

export const dynamic = "force-dynamic";
async function orders(req:Request) {
  const query = new URL(req.url).searchParams;
  let newCookie:string|null=null;
  const reply=(value:unknown,status=200)=>{
    const response=Response.json(value,{status,headers:{
      "Cache-Control":"no-store, private","X-Content-Type-Options":"nosniff","Vary":"Cookie"
    }});
    if(newCookie)response.headers.append("Set-Cookie",newCookie);
    // Discard any legacy browser credential without contacting another service.
    if(req.headers.get("cookie")?.includes("__Host-tl-firebase=")){
      response.headers.append("Set-Cookie","__Host-tl-firebase=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax");
    }
    return response;
  };
  try {
    const connected=enabled(env),adminOnly=query.get("scope")==="all";
    const panel=adminOnly||query.has("panel");
    const owner=panel&&connected&&await isOperator(env,req);
    if(req.method==="GET"&&query.has("session")){
      if(!panel)return reply({guest:hasGuest(req)});
      return reply({owner,privateLogin:true});
    }
    if(adminOnly&&!owner)return reply({error:"Нет доступа к управлению. Войдите в панель заново."},403);
    const remote=connected?projectStore(env):null;
    const db=remote||env.DB;
    if(!db)return reply({error:"База временно недоступна. Попробуйте позже."},503);
    let data;
    if(req.method!=="GET"){
      if(req.headers.get("X-TL-Form")!=="1" || !req.headers.get("content-type")?.startsWith("application/json") ||
        req.headers.get("Sec-Fetch-Site")==="cross-site")return reply({error:"Откройте форму на сайте."},403);
      if(Number(req.headers.get("content-length"))>32000)return reply({error:"Слишком большой запрос."},413);
      const raw=await req.text();
      if(raw.length>24000)return reply({error:"Сократите описание."},413);
      data=JSON.parse(raw);
      if(req.method==="POST"&&query.has("operator")){
        if(!connected)return reply({error:"Вход недоступен."},403);
        if(data?.action==="exit"){newCookie=sessionCookie("");return reply({ok:true})}
        if(data?.action==="setup"){
          await sendSetupLink(env,data.email);
          return reply({ok:true});
        }
        const proof=await signIn(env,data);
        if(proof==="unverified")return reply({verify:true});
        newCookie=proof;
        return newCookie?reply({ok:true}):reply({error:"Не удалось войти. Проверьте адрес и пароль."},401);
      }
      if(adminOnly&&req.method==="POST")return reply({error:"Создайте заявку с главной страницы."},400);
      if(req.method==="POST" && query.has("guest")){
        newCookie=(await visitor(req,true))!.header;
        return reply({guest:true});
      }
      if(req.method==="POST")validSubmission(data);
    }
    const needGuest=!adminOnly;
    const guest=needGuest?await visitor(req,req.method==="POST"):null;
    newCookie=guest?.header||null;
    if(needGuest&&!guest){
      if(req.method==="GET"&&!query.has("id"))return reply({items:[],counts:{total:0,pending:0,unread:0,active:0},next:null});
      return reply({error:"Откройте заказы в том же браузере и на том же сайте."},401);
    }
    const actor={id:guest?.id??"operator",owner:owner&&adminOnly};
    if(remote&&env.DB&&req.method==="GET"&&!query.has("id")){
      await migrate(env.DB,remote);
    }
    if(req.method==="GET"){
      if(query.has("id"))return reply(await getOrder(db,actor,query));
      return reply(await listOrders(db,actor,query));
    }
    if(req.method==="POST")return reply(await submitOrder(db,actor,data),201);
    if(data?.action)return reply(await manageOrder(db,actor,data));
    return reply(await updateOrder(db,actor,data));
  }catch(e){
    if(e instanceof OrderError)return reply({error:e.message},e.status);
    if(e instanceof SyntaxError)return reply({error:"Проверьте поля формы."},400);
    return reply({error:"Не удалось сохранить или получить заказ. Повторите попытку."},500);
  }
}
export {orders as GET,orders as POST,orders as PATCH};
