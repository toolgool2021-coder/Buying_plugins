// Anonymous order history uses an opaque, server-issued browser capability.
// Only its digest is used as a database key. It grants no staff privileges.
const name = "__Host-tl-orders";
function cookie(req:Request) {
  const value = req.headers.get("cookie")?.split(/;\s*/).find(s=>s.startsWith(name+"="))?.slice(name.length+1);
  return value && /^[a-f0-9]{64}$/.test(value) ? value : null;
}
export const hasGuest=(req:Request)=>!!cookie(req);
export async function visitor(req:Request,create=false) {
  const old=cookie(req);
  const token=old || (create ? crypto.randomUUID().replaceAll("-","")+crypto.randomUUID().replaceAll("-","") : null);
  if(!token)return null;
  const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(token)));
  const id="visitor:"+Array.from(digest,b=>b.toString(16).padStart(2,"0")).join("");
  return {id,header:old?null:name+"="+token+"; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax"};
}
