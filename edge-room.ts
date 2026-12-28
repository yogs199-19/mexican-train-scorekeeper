// Room capability API. No account is required to play; the read code and
// separately generated host key are the credentials. Only this server can
// execute the database RPCs. Never log or return keys.
const allowedOrigins = new Set([
  "https://yogs199-19.github.io",
  "https://mexican-train-scorekeeper-matt.breezyjellyfish.chatgpt.site"
]);
const methods = new Set(["mt_create_room","mt_get_room","mt_update_room","mt_verify_host","mt_delete_room"]);
const codeRegex = /^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{12}$/;
const keyRegex = /^[a-f0-9]{64}$/;
function envKey(name: string) {
  try { return JSON.parse(Deno.env.get(name) || "{}").default || ""; }
  catch { return ""; }
}
Deno.serve(async req => {
  const origin = req.headers.get("origin") || "";
  const cors = {"Access-Control-Allow-Origin": allowedOrigins.has(origin) ? origin : "https://yogs199-19.github.io", "Vary": "Origin", "Access-Control-Allow-Methods":"POST, OPTIONS", "Access-Control-Allow-Headers":"apikey, content-type", "Cache-Control":"no-store"};
  const reply=(body: unknown, status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,"Content-Type":"application/json"}});
  if(req.method === "OPTIONS") return new Response(null,{status:204,headers:cors});
  if(req.method !== "POST") return reply({message:"Method not allowed"},405);
  if(origin && !allowedOrigins.has(origin)) return reply({message:"Origin not allowed"},403);
  const publishable=envKey("SUPABASE_PUBLISHABLE_KEYS") || Deno.env.get("SUPABASE_ANON_KEY") || "";
  if(!publishable || req.headers.get("apikey") !== publishable) return reply({message:"Invalid app key"},401);
  try {
    if(Number(req.headers.get("content-length") || 0)>280000) return reply({message:"Request too large"},413);
    const raw=await req.text();if(raw.length>280000)return reply({message:"Request too large"},413);
    const body=JSON.parse(raw),action=body?.action,args=body?.args;
    if(!methods.has(action)||!args||!codeRegex.test(args.p_code||"")) return reply({message:"Invalid room request"},400);
    const clean: Record<string, unknown>={p_code:args.p_code};
    if(action!=="mt_get_room"){
      if(!keyRegex.test(args.p_host_key||"")) return reply({message:"Host key required"},403);
      clean.p_host_key=args.p_host_key;
    }
    if(action==="mt_create_room"||action==="mt_update_room"){
      if(!args.p_snapshot||typeof args.p_snapshot!=="object")return reply({message:"Invalid snapshot"},400);
      clean.p_snapshot=args.p_snapshot;
    }
    if(action==="mt_update_room"){
      if(!Number.isSafeInteger(args.p_revision)||args.p_revision<1)return reply({message:"Invalid revision"},400);
      clean.p_revision=args.p_revision;
    }
    if(action==="mt_get_room"&&Number.isSafeInteger(args.p_if_revision)&&args.p_if_revision>0)clean.p_if_revision=args.p_if_revision;
    const secret=envKey("SUPABASE_SECRET_KEYS")||Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"";
    if(!secret)return reply({message:"Service unavailable"},503);
    const headers:Record<string,string>={"apikey":secret,"Content-Type":"application/json"};
    if(!secret.startsWith("sb_secret_"))headers.Authorization="Bearer "+secret;
    const result=await fetch(Deno.env.get("SUPABASE_URL")+"/rest/v1/rpc/"+action,{method:"POST",headers,body:JSON.stringify(clean),signal:AbortSignal.timeout(8000)});
    const data=await result.json().catch(()=>null);
    if(!result.ok){
      if(data?.message==="Room limit reached")return reply({message:"Room limit reached"},429);
      return reply({message:"Room request was not accepted"},result.status===403?403:400);
    }
    return reply(data);
  }catch{return reply({message:"Room service unavailable"},503)}
});
