import handler from "vinext/server/fetch-handler";

// The offline migration adapter never accepts an external identity header.
export default {
  fetch(request: Request, env: Cloudflare.Env, ctx: ExecutionContext) {
    const safe = new Request(request);
    for (const key of [...safe.headers.keys()]) {
      if (key.toLowerCase().includes("-authenticated-")) safe.headers.delete(key);
    }
    return handler.fetch(safe,env,ctx);
  }
};
