const BISHKEK = 6 * 3600000;
const work = ["accepted","deposit","development","testing","balance"];
const early = ["review","processing","discussion","declined","accepted"];

// Six calendar months, keeping the local time. Clamp e.g. 31 August to
// the last day of February instead of overflowing into March.
export function expiresAt(start) {
  const date = new Date(start + BISHKEK);
  const day = date.getUTCDate();
  date.setUTCMonth(date.getUTCMonth()+6,1);
  const last = new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(day,last));
  return date.getTime()-BISHKEK;
}

export function warranty(order, now=Date.now()) {
  // Older orders recorded the handoff as their first completion event.
  const start = order.readyAt ?? order.history?.find(e=>e.author==="owner" && e.stage==="delivered")?.at;
  if(start==null)return {state:"waiting",canStart:work.includes(order.stage) && !order.trashed};
  const end = expiresAt(start);
  const left = Math.max(0,Math.min(end-start,end-now));
  return {state:left ? "covered" : "expired",start,end,left,ratio:left/(end-start),canStart:false};
}

export function canMove(order,next) {
  if(order.stage===next)return true;
  if(order.readyAt!=null)return ["ready","balance","delivered","testing","development"].includes(next);
  if(order.stage==="delivered")return false;
  if(early.includes(next))return true;
  return work.includes(order.stage) && (work.includes(next)||next==="ready");
}

export function timeLeft(ms) {
  const n = Math.ceil(Math.max(0,ms)/1000);
  const clock = [Math.floor(n/3600)%24, Math.floor(n/60)%60, n%60]
    .map(x=>String(x).padStart(2,"0")).join(":");
  return (n>=86400 ? Math.floor(n/86400)+" дн. " : "")+clock;
}
