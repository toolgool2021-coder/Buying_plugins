import html from "../index.html?raw";

export const dynamic = "force-dynamic";
export function GET(){
  return new Response(html.replaceAll("./public/","./").replace('data-service="external"','data-service="local"'),{headers:{
    "Content-Type":"text/html; charset=utf-8",
    "Content-Security-Policy":"default-src 'self'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; script-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'",
    "Referrer-Policy":"no-referrer","X-Content-Type-Options":"nosniff"
  }});
}
