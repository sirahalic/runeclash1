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
 const allowed=new Set(["action","inviteCode"]);
 if(Object.keys(body).some(k=>!allowed.has(k)))return json(400,{error:"unexpected_fields"});
 if(!["create","accept","state","cancel"].includes(String(body.action)))return json(400,{error:"invalid_action"});
 if(body.action!=="create"&&(typeof body.inviteCode!=="string"||!/^[A-F0-9]{10}$/.test(body.inviteCode)))return json(400,{error:"invalid_invite_code"});
 const auth=createClient(url,anon,{auth:{persistSession:false,autoRefreshToken:false}});
 const {data:userData,error:authError}=await auth.auth.getUser(authorization.slice(7));
 if(authError||!userData.user)return json(401,{error:"unauthorized"});
 const admin=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 const playerId=userData.user.id;
 const rpc=body.action==="create"
  ? await admin.rpc("create_friend_invite",{p_player_id:playerId})
  : body.action==="accept"
   ? await admin.rpc("accept_friend_invite",{p_player_id:playerId,p_code:body.inviteCode})
   : body.action==="state"
    ? await admin.rpc("friend_invite_state",{p_player_id:playerId,p_code:body.inviteCode})
    : await admin.rpc("cancel_friend_invite",{p_player_id:playerId,p_code:body.inviteCode});
 if(rpc.error){
  const msg=rpc.error.message??"";
  const known=["invalid_invite_code","invite_not_found","invite_not_pending","invite_expired","cannot_accept_own_invite","player_already_in_match","host_already_in_match","player_profile_missing"];
  const code=known.find(x=>msg.includes(x));
  return json(code?409:500,{error:code??"friend_invite_unavailable"});
 }
 const result=rpc.data as Record<string,unknown>;
 if((body.action==="accept"||body.action==="state")&&typeof result.matchId==="string"){
  const activation=await admin.rpc("activate_match_if_ready",{p_match_id:result.matchId});
  if(activation.error)return json(500,{error:"match_activation_unavailable"});
  const matchState=activation.data as Record<string,unknown>;
  if(matchState.status==="active"){
   const presence=await admin.rpc("ensure_match_presence",{p_match_id:result.matchId,p_player_id:playerId});
   if(presence.error)return json(500,{error:"match_presence_unavailable"});
  }
  return json(200,{...result,matchStatus:matchState.status,currentRoundId:matchState.currentRoundId??null,currentRoundType:matchState.currentRoundType??null});
 }
 return json(200,result);
});
