import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.1";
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
 const allowed=new Set(["action","matchId","questionIndex","idempotencyKey","answerIndex"]);
 if(Object.keys(body).some(k=>!allowed.has(k)))return json(400,{error:"unexpected_fields"});
 if(body.action!=="state"&&body.action!=="submit")return json(400,{error:"invalid_action"});
 const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
 if(typeof body.matchId!=="string"||!uuid.test(body.matchId))return json(400,{error:"invalid_match_id"});
 if(body.action==="submit"&&(!Number.isInteger(body.questionIndex)||Number(body.questionIndex)<0||
  !Number.isInteger(body.answerIndex)||Number(body.answerIndex)<0||Number(body.answerIndex)>3||
  typeof body.idempotencyKey!=="string"||!uuid.test(body.idempotencyKey)))return json(400,{error:"invalid_answer"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userData,error:authError}=await auth.auth.getUser(authorization.slice(7));
 if(authError||!userData.user)return json(401,{error:"unauthorized"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const playerId=userData.user.id;
 const {data:membership,error:membershipError}=await admin.from("matches").select("id").eq("id",body.matchId).or(`player_a.eq.${playerId},player_b.eq.${playerId}`).maybeSingle();
 if(membershipError||!membership)return json(404,{error:"match_not_found"});
 const result=body.action==="state"
  ? await admin.rpc("get_match_tiebreak_state",{p_match_id:body.matchId,p_player_id:playerId})
  : await admin.rpc("submit_match_tiebreak_answer",{p_match_id:body.matchId,p_player_id:playerId,
    p_question_index:body.questionIndex,p_idempotency_key:body.idempotencyKey,p_answer_index:body.answerIndex});
 if(result.error){
  const msg=result.error.message??"";
  const known=["match_not_found","invalid_answer","tiebreak_deadline_passed"];
  const code=known.find(x=>msg.includes(x));
  return json(code?409:500,{error:code??"tiebreak_unavailable"});
 }
 return json(200,result.data as Record<string,unknown>);
});
