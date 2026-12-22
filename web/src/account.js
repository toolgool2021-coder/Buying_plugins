import { initializeApp } from "firebase/app";
import { initializeAuth, indexedDBLocalPersistence, browserLocalPersistence, browserSessionPersistence, setPersistence, onAuthStateChanged,
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendPasswordResetEmail, sendEmailVerification, signOut } from "firebase/auth";
import { isTicketKey, lookupCode } from "./support.js";
import { doc, onSnapshot, getFirestore } from "firebase/firestore";
import { roleFor, problem, page, readOrder, submit, change, watch, destination } from "./data.js?v=16";

export { destination };
export { eligible, activeCode, normalizeCode, formatCode, ticketStage } from "./support.js";
export async function subscribeCheck(key,update,error){
  if(!isTicketKey(key))throw problem("Проверьте ссылку.");
  await open();
  return onSnapshot(doc(db,"checks",key),{includeMetadataChanges:true},snap=>{
    if(snap.metadata.fromCache||snap.metadata.hasPendingWrites)return;
    if(!snap.exists()){error();return}
    const d=snap.data();
    update({number:d.number,state:d.state,readyAt:d.start?.toMillis()??null});
  },error);
}
export async function findBySupportCode(text){
  const actor=await identify();
  if(!actor?.owner)throw problem("Доступ закрыт.");
  try{return await lookupCode(db,actor,text)}catch(e){throw friendly(e)}
}
export { warranty, canMove, timeLeft } from "./warranty.js";
const messages={
  "auth/invalid-email":"Проверьте адрес электронной почты.",
  "auth/email-already-in-use":"Этот адрес уже используется. Войдите или восстановите пароль.",
  "auth/invalid-credential":"Проверьте почту и пароль.",
  "auth/user-disabled":"Вход недоступен. Напишите @Toolgool.",
  "auth/weak-password":"Используйте не менее 8 символов.",
  "auth/too-many-requests":"Слишком много попыток. Подождите несколько минут.",
  "auth/network-request-failed":"Проверьте интернет и попробуйте снова.",
  "permission-denied":"Нет доступа к этим данным. Проверьте, с какой почтой вы вошли.",
  "resource-exhausted":"Сервис временно перегружен. Попробуйте позже.",
  "unavailable":"Соединение прервано. Проверьте интернет."
};
const friendly = e=>e.status?e:problem(messages[e.code]||"Не удалось подключиться. Проверьте интернет и повторите попытку.",503);
let auth,db,init,session,stopAuth;
async function webConfig(){
  const projectId="tl-plugin-orders";
  const url="https://firestore.googleapis.com/v1/projects/"+projectId+"/databases/(default)/documents/public/web";
  const native=location.hostname===projectId+".web.app"||location.hostname===projectId+".firebaseapp.com";
  const read=async uri=>{
    const res=await fetch(uri,{cache:"no-store",credentials:"omit",signal:AbortSignal.timeout(12500)});
    if(!res.ok)throw problem("Сервис входа пока недоступен. Попробуйте чуть позже.");
    return res.json();
  };
  if(native){
    try{
      const config=await read("/__/firebase/init.json");
      if(config.projectId===projectId&&config.apiKey)return config;
    }catch{}
  }
  const apiKey=(await read(url)).fields?.apiKey?.stringValue;
  if(!/^AIza[\w-]{35}$/.test(apiKey||""))throw problem("Не удалось открыть кабинет.");
  return {projectId,apiKey,authDomain:projectId+".firebaseapp.com",appId:"1:683889412593:web:f2e64346f0cbf045975c50"};
}
function open(){
  return init??=(async()=>{
    const config=await webConfig();
    const app=initializeApp(config);
    auth=initializeAuth(app,{persistence:[indexedDBLocalPersistence,browserLocalPersistence,browserSessionPersistence]});
    auth.languageCode="ru";
    db=getFirestore(app);
    await auth.authStateReady();
  })().catch(e=>{init=null;throw friendly(e)});
}
export async function identify(){
  try{
    await open();
    if(!auth.currentUser)return null;
    if(session?.id===auth.currentUser.uid && !session.verify)return session;
    const current=auth.currentUser;
    const actor=await roleFor(db,current);
    if(current.uid!==auth.currentUser?.uid)throw problem("Аккаунт изменился. Войдите заново.");
    session=actor;
    stopAuth?.();
    stopAuth=onAuthStateChanged(auth,user=>{
      if(user?.uid!==current.uid){
        document.querySelector("#desk")?.replaceChildren();
        location.replace("/login");
      }
    });
    return actor;
  }catch(e){throw friendly(e)}
}
export async function access(mode,email,password,remember=true){
  try{
    await open();
    if(mode==="exit"){
      stopAuth?.();session=null;
      await signOut(auth);
      sessionStorage.removeItem("tl.order.v1");
      return;
    }
    if(mode==="reset"){
      try{await sendPasswordResetEmail(auth,email)}catch(e){if(e.code!=="auth/user-not-found")throw e}
      return;
    }
    if(mode==="verify")return await sendEmailVerification(auth.currentUser);
    if(mode==="check"){
      await auth.currentUser.reload();
      await auth.currentUser.getIdToken(true);
    }else{
      await setPersistence(auth,remember?browserLocalPersistence:browserSessionPersistence);
      await (mode==="register"?createUserWithEmailAndPassword:signInWithEmailAndPassword)(auth,email,password);
    }
    return await identify();
  }catch(e){throw friendly(e)}
}

let rows=[],stopWatch;
export function listen(onRows,onError){
  stopWatch?.();
  stopWatch=watch(db,session,snapshot=>{
    rows=snapshot;
    onRows();
  },e=>onError(friendly(e)));
  return ()=>stopWatch?.();
}
export async function request(query="",method="GET",body){
  try{
    const actor=await identify();
    if(!actor||actor.verify)throw problem("Сначала войдите в аккаунт.",401);
    if(method==="POST")return await submit(db,actor,body);
    if(method==="PATCH")return await change(db,actor,body);
    const search=new URLSearchParams(query);
    const id=search.get("id");
    if(id)return search.has("refresh")?await readOrder(db,id):rows.find(r=>r.id===id)||await readOrder(db,id);
    return page(rows,search);
  }catch(e){
    if(e.code==="permission-denied"&&method==="GET")throw problem("Заявка недоступна.",404);
    throw friendly(e);
  }
}
