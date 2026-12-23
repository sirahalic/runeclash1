import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const headers={"access-control-allow-origin":"*","access-control-allow-headers":"authorization, apikey, content-type, x-client-info","access-control-allow-methods":"POST, OPTIONS","content-type":"application/json"};
const json=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers});
Deno.serve(async(request:Request)=>{
 if(request.method==="OPTIONS")return new Response("ok",{headers});
 if(request.method!=="POST")return json(405,{error:"method_not_allowed"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),authorization=request.headers.get("authorization");
 if(!url||!anon||!service)return json(500,{error:"server_not_configured"});
 if(!authorization?.startsWith("Bearer "))return json(401,{error:"unauthorized"});
 let body:Record<string,unknown>;
 try{const parsed=await request.json();if(!parsed||typeof parsed!=="object"||Array.isArray(parsed))return json(400,{error:"invalid_request"});body=parsed as Record<string,unknown>}
 catch{return json(400,{error:"invalid_json"})}
 const allowed=new Set(["action","matchId","roundId","idempotencyKey","column","answer"]);
 if(Object.keys(body).some(k=>!allowed.has(k)))return json(400,{error:"unexpected_fields"});
 const actions=["start","state","reveal","submit_column","submit_final"];
 if(!actions.includes(String(body.action)))return json(400,{error:"invalid_action"});
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 if(typeof body.matchId!=="string"||!uuid.test(body.matchId)||typeof body.roundId!=="string"||!uuid.test(body.roundId))return json(400,{error:"invalid_ids"});
 if(body.action==="reveal"||body.action==="submit_column"){
  if(!Number.isInteger(body.column)||Number(body.column)<0||Number(body.column)>3)return json(400,{error:"invalid_column"});
 }
 if(body.action==="submit_column"||body.action==="submit_final"){
  if(typeof body.answer!=="string"||!body.answer.trim()||body.answer.length>160||typeof body.idempotencyKey!=="string"||!uuid.test(body.idempotencyKey))return json(400,{error:"invalid_answer"});
 }
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userData,error:authError}=await auth.auth.getUser(authorization.slice(7));
 if(authError||!userData.user)return json(401,{error:"unauthorized"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const playerId=userData.user.id;
 const {data:membership,error:membershipError}=await admin.from("matches").select("id").eq("id",body.matchId).or(`player_a.eq.${playerId},player_b.eq.${playerId}`).maybeSingle();
 if(membershipError||!membership)return json(404,{error:"match_not_found"});
 const args={p_match_id:body.matchId,p_round_id:body.roundId,p_player_id:playerId};
 const result=body.action==="start"
  ? await admin.rpc("asocijacije_start_round",{p_match_id:body.matchId,p_round_id:body.roundId})
  : body.action==="state"
   ? await admin.rpc("asocijacije_get_state",args)
   : body.action==="reveal"
    ? await admin.rpc("asocijacije_reveal_clue",{...args,p_column:body.column})
    : body.action==="submit_column"
     ? await admin.rpc("asocijacije_submit_column",{...args,p_idempotency_key:body.idempotencyKey,p_column:body.column,p_answer:body.answer})
     : await admin.rpc("asocijacije_submit_final",{...args,p_idempotency_key:body.idempotencyKey,p_answer:body.answer});
 if(result.error){
  const message=result.error.message??"";
  const known=["match_not_found","round_not_active","round_not_found","asocijacije_not_started","asocijacije_task_unavailable","asocijacije_not_active","deadline_passed","penalty_active","column_already_solved","all_clues_revealed","columns_not_solved","final_already_solved"];
  const code=known.find(x=>message.includes(x));
  return json(code?409:500,{error:code??"asocijacije_unavailable"});
 }
 return json(200,result.data as Record<string,unknown>);
});
