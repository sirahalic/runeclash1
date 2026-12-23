import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
const cors={"access-control-allow-origin":"*","access-control-allow-headers":"authorization, apikey, content-type, x-client-info","access-control-allow-methods":"POST, OPTIONS","content-type":"application/json"};
const reply=(status:number,body:Record<string,unknown>)=>new Response(JSON.stringify(body),{status,headers:cors});
Deno.serve(async(req:Request)=>{
 if(req.method==="OPTIONS")return new Response("ok",{headers:cors});
 if(req.method!=="POST")return reply(405,{error:"method_not_allowed"});
 const url=Deno.env.get("SUPABASE_URL"),anon=Deno.env.get("SUPABASE_ANON_KEY"),service=Deno.env.get("SUPABASE_SERVICE_ROLE_KEY"),auth=req.headers.get("authorization");
 if(!url||!anon||!service||!auth?.startsWith("Bearer "))return reply(401,{error:"unauthorized"});
 const userClient=createClient(url,anon,{auth:{persistSession:false},global:{headers:{Authorization:auth}}});
 const {data:{user},error:userError}=await userClient.auth.getUser(auth.slice(7));
 if(userError||!user)return reply(401,{error:"unauthorized"});
 let body:Record<string,unknown>;try{body=await req.json()}catch{return reply(400,{error:"invalid_json"})}
 const admin=createClient(url,service,{auth:{persistSession:false}});
 const isAdmin=user.app_metadata?.role==="admin";
 if(body.action==="report"){
  if(typeof body.taskId!=="string"||typeof body.reportText!=="string"||body.reportText.trim().length<5||body.reportText.trim().length>2000)return reply(400,{error:"invalid_report"});
  const {error}=await admin.from("content_error_reports").insert({task_id:body.taskId,reporter_id:user.id,report_text:body.reportText.trim()});
  if(error)return reply(400,{error:"report_failed",detail:error.message});
  return reply(200,{success:true});
 }
 if(!isAdmin)return reply(403,{error:"admin_required"});
 if(body.action==="list"){
  const status=typeof body.status==="string"?body.status:"predlog";
  const {data,error}=await admin.from("tasks").select("id,round_type,category,difficulty,payload,source_name,source_url,source_ref,source_license,verified_at,editorial_status,status_reason,task_translations(locale,prompt,options,answer_index,extra)").eq("editorial_status",status).order("created_at",{ascending:true}).limit(100);
  if(error)return reply(400,{error:"list_failed",detail:error.message});
  return reply(200,{tasks:data??[]});
 }
 if(body.action==="review"){
  if(typeof body.taskId!=="string"||!["odobreno","odbijeno","provereno"].includes(String(body.status)))return reply(400,{error:"invalid_review"});
  const status=String(body.status),reason=typeof body.reason==="string"?body.reason.trim().slice(0,2000):"";
  const {data:task,error:readError}=await admin.from("tasks").select("id,round_type,source_name,source_url,source_ref,source_license,verified_at,generator_version,payload").eq("id",body.taskId).maybeSingle();
  if(readError||!task)return reply(404,{error:"task_not_found"});
  if(status==="odobreno"){
   const algorithmic=["kombinacije","memorystrike"].includes(task.round_type);
   const provenanceMissing=algorithmic?(!task.generator_version):(!task.source_name||!task.source_license||!task.verified_at);
   const URLMissing=!algorithmic&&!["asocijacije"].includes(task.round_type)&&!/^https:\/\//.test(task.source_url??"");
   if(provenanceMissing||URLMissing)return reply(422,{error:"approval_blocked_missing_provenance",detail:"Nedostaje potvrđen izvor, licenca, datum provere ili verzija generatora."});
  }
  const {data,error}=await admin.from("tasks").update({editorial_status:status,active:status==="odobreno",status_reason:reason||null,reviewed_by:user.id,reviewed_at:new Date().toISOString()}).eq("id",body.taskId).select("id,editorial_status,active").maybeSingle();
  if(error||!data)return reply(400,{error:"review_failed",detail:error?.message??"Task not found"});
  return reply(200,{task:data});
 }
 if(body.action==="reports"){
  const {data,error}=await admin.from("content_error_reports").select("id,task_id,report_text,status,created_at,reporter_id").eq("status","open").order("created_at",{ascending:true}).limit(100);
  if(error)return reply(400,{error:"reports_failed",detail:error.message});
  return reply(200,{reports:data??[]});
 }
 return reply(400,{error:"unknown_action"});
});
