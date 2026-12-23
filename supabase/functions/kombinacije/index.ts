import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const headers={"access-control-allow-origin":"*","access-control-allow-headers":"authorization, apikey, content-type, x-client-info","access-control-allow-methods":"POST, OPTIONS","content-type":"application/json"};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const json=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers});
 if(req.method!=="POST")return json(405,{error:"method_not_allowed"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),authz=req.headers.get("authorization");
 if(!url||!anon||!service)return json(500,{error:"server_not_configured"});
 if(!authz?.startsWith("Bearer "))return json(401,{error:"unauthorized"});
 let b:Record<string,unknown>;try{b=await req.json()}catch{return json(400,{error:"invalid_json"})}
 const allowed=new Set(["action","matchId","roundId","guess","idempotencyKey"]);
 if(!b||typeof b!=="object"||Array.isArray(b)||Object.keys(b).some(k=>!allowed.has(k)))return json(400,{error:"invalid_request"});
 if(!["start","state","submit"].includes(String(b.action))||![b.matchId,b.roundId].every(v=>typeof v==="string"&&uuid.test(v)))return json(400,{error:"invalid_identifiers"});
 if(b.action==="submit"&&(!Array.isArray(b.guess)||b.guess.length!==4||b.guess.some(x=>!Number.isInteger(x)||x<0||x>15)||typeof b.idempotencyKey!=="string"||!uuid.test(b.idempotencyKey)))return json(400,{error:"invalid_guess"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:u,error:ae}=await auth.auth.getUser(authz.slice(7));if(ae||!u.user)return json(401,{error:"unauthorized"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let rpc;
 if(b.action==="start"){
  const {data:m,error}=await admin.from("matches").select("id,player_a,player_b").eq("id",b.matchId).maybeSingle();
  if(error||!m||(m.player_a!==u.user.id&&m.player_b!==u.user.id))return json(404,{error:"match_not_found"});
  rpc=await admin.rpc("kombinacije_start_round",{p_match_id:b.matchId,p_round_id:b.roundId});
 }else if(b.action==="state"){
  rpc=await admin.rpc("kombinacije_get_state",{p_match_id:b.matchId,p_round_id:b.roundId,p_player_id:u.user.id});
 }else{
  rpc=await admin.rpc("kombinacije_submit_guess",{p_match_id:b.matchId,p_round_id:b.roundId,p_player_id:u.user.id,p_idempotency_key:b.idempotencyKey,p_guess:b.guess});
 }
 if(rpc.error){const m=rpc.error.message??"";
  if(m.includes("match_not_found"))return json(404,{error:"match_not_found"});
  if(m.includes("deadline_passed")||m.includes("attempts_locked"))return json(409,{error:"round_closed"});
  if(m.includes("round_not_active")||m.includes("round_not_found")||m.includes("task_unavailable"))return json(409,{error:"round_unavailable"});
  if(m.includes("invalid_"))return json(400,{error:"invalid_move"});
  return json(500,{error:"kombinacije_unavailable"});
 }
 return json(200,rpc.data as Record<string,unknown>);
});
