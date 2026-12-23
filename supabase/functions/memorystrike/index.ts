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
 let body:Record<string,unknown>;try{body=await req.json()}catch{return json(400,{error:"invalid_json"})}
 const allowed=new Set(["action","matchId","roundId","levelIndex","questionIndex","answerIndex","idempotencyKey"]);
 if(!body||typeof body!=="object"||Array.isArray(body)||Object.keys(body).some(k=>!allowed.has(k)))return json(400,{error:"invalid_request"});
 if(!["state","start","submit"].includes(String(body.action))||![body.matchId,body.roundId].every(v=>typeof v==="string"&&uuid.test(v)))return json(400,{error:"invalid_identifiers"});
 if(body.action==="submit"&&(![body.levelIndex,body.questionIndex,body.answerIndex].every(Number.isInteger)||
   (body.levelIndex as number)<0||(body.levelIndex as number)>2||(body.questionIndex as number)<0||(body.questionIndex as number)>2||
   (body.answerIndex as number)<0||(body.answerIndex as number)>3||typeof body.idempotencyKey!=="string"||!uuid.test(body.idempotencyKey)))return json(400,{error:"invalid_move"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userData,error:authError}=await auth.auth.getUser(authz.slice(7));
 if(authError||!userData.user)return json(401,{error:"unauthorized"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let rpc;
 if(body.action==="start"){
  const {data:match,error}=await admin.from("matches").select("id,player_a,player_b,status").eq("id",body.matchId).maybeSingle();
  if(error||!match||(match.player_a!==userData.user.id&&match.player_b!==userData.user.id))return json(404,{error:"match_not_found"});
  rpc=await admin.rpc("memorystrike_start_round",{p_match_id:body.matchId,p_round_id:body.roundId});
 }else if(body.action==="state"){
  rpc=await admin.rpc("memorystrike_get_state",{p_match_id:body.matchId,p_round_id:body.roundId,p_player_id:userData.user.id});
 }else{
  rpc=await admin.rpc("memorystrike_submit_answer",{p_match_id:body.matchId,p_round_id:body.roundId,p_player_id:userData.user.id,
   p_idempotency_key:body.idempotencyKey,p_level_index:body.levelIndex,p_question_index:body.questionIndex,p_answer_index:body.answerIndex});
 }
 if(rpc.error){const m=rpc.error.message??"";
  if(m.includes("match_not_found"))return json(404,{error:"match_not_found"});
  if(m.includes("deadline_passed"))return json(409,{error:"round_closed"});
  if(m.includes("not_started"))return json(409,{error:"round_not_started"});
  if(m.includes("round_not_active")||m.includes("round_not_found")||m.includes("task_unavailable"))return json(409,{error:"round_unavailable"});
  if(m.includes("invalid_"))return json(400,{error:"invalid_move"});
  return json(500,{error:"memorystrike_unavailable"});
 }
 return json(200,rpc.data as Record<string,unknown>);
});
