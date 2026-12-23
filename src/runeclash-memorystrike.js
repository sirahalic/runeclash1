import { createClient } from "@supabase/supabase-js";
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase=url&&key?createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true}}):null;
const $=s=>document.querySelector(s);
const esc=s=>String(s??"").replace(/[&<>"]/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
let matchId="",roundId="",pollTimer=null,clockTimer=null,active=false,busy=false,current=null,renderView=null,onFinish=null,serverOffsetMs=0,finishNotified=false;
function stop(){if(pollTimer)clearInterval(pollTimer);if(clockTimer)clearInterval(clockTimer);pollTimer=null;clockTimer=null;active=false}
function render(title,desc,body){if(renderView)renderView(title,desc,body);else $("#app").innerHTML='<section class="panel"><h2>'+title+'</h2><p>'+desc+'</p>'+body+'</section>'}
async function ensureSession(){
 if(!supabase)throw Error("Nedostaje Supabase konfiguracija.");
 const {data,error}=await supabase.auth.getSession();if(error)throw error;
 if(!data.session){const result=await supabase.auth.signInAnonymously();if(result.error)throw result.error;if(!result.data.session?.user)throw Error("Gostujuća sesija nije dostupna.")}
}
async function request(action,extra={}){
 const {data,error}=await supabase.functions.invoke("memorystrike",{body:{action,matchId,roundId,...extra}});
 if(error)throw error;if(data?.error)throw Error(data.error);return data;
}
function status(text){const el=$("#memorystrikeStatus");if(el)el.textContent=text}
function show(data){
 current=data;
 if(data.serverNow)serverOffsetMs=Date.parse(data.serverNow)-Date.now();
 const deadline=Date.parse(data.deadlineAt||"");
 const left=Math.max(0,(deadline-(Date.now()+serverOffsetMs))/1000);
 const level=Number(data.levelIndex)+1;
 const points=[10,20,30][data.levelIndex]||0;
 let body="";
 if(data.phase==="display"){
  const cells=(data.board||[]).map(v=>'<div class="stat" style="padding:clamp(6px,2vw,13px) 1px;font-size:clamp(18px,5vw,28px);min-width:0">'+esc(v)+'</div>').join("");
  body='<div class="row"><span class="badge">ZAPAMTI RASPORED</span><b class="timer" id="memorystrikeClock">-- s</b></div>'+
   '<div class="stats"><div class="stat"><span class="tiny muted">NIVO</span><strong>'+level+'/3</strong></div><div class="stat"><span class="tiny muted">VREDNOST NIVOA</span><strong>'+points+'</strong></div><div class="stat"><span class="tiny muted">TI · RUNDA</span><strong>'+Number(data.roundScore||0)+'</strong></div><div class="stat"><span class="tiny muted">PROTIVNIK</span><strong>'+Number(data.opponentScore||0)+'</strong></div></div>'+
   '<div style="display:grid;grid-template-columns:repeat('+Number(data.cols||4)+',minmax(0,1fr));gap:5px;margin:14px 0">'+cells+'</div>'+
   '<p class="tiny muted">Zapamti simbole i njihove pozicije. Pitanja počinju kada istekne serversko vreme prikaza.</p>';
 }else if(data.phase==="question"){
  if(data.levelFailed){
   body='<div class="row"><span class="badge">NIVO ZAVRŠEN</span><b class="timer" id="memorystrikeClock">-- s</b></div><h3 style="text-align:center">Ovaj nivo je završen.</h3><p class="tiny muted">Čekaj početak sledećeg nivoa. Oba igrača imaju isti serverski raspored.</p>';
  }else if(data.hasAnswered){
   body='<div class="row"><span class="badge">ODGOVOR ZAKLJUČAN</span><b class="timer" id="memorystrikeClock">-- s</b></div><h3 style="text-align:center">Odgovor je zabeležen.</h3><p class="tiny muted">Čekamo kraj zajedničkog vremenskog prozora za ovo pitanje.</p>';
  }else{
  body='<div class="row"><span class="badge">PITANJE '+(Number(data.questionIndex)+1)+'/3</span><b class="timer" id="memorystrikeClock">-- s</b></div>'+
   '<div class="stats"><div class="stat"><span class="tiny muted">NIVO</span><strong>'+level+'/3</strong></div><div class="stat"><span class="tiny muted">OSVOJENO</span><strong>'+Number(data.roundScore||0)+'</strong></div></div>'+
   '<div class="big">'+esc(data.subject)+'</div><h3 style="text-align:center">'+esc(data.prompt)+'</h3>'+
   '<div class="answergrid">'+(data.options||[]).map((v,i)=>'<button class="answer" data-memorystrike-answer="'+i+'">'+esc(v)+'</button>').join("")+'</div>'+
   '<p class="tiny muted" id="memorystrikeStatus">Jedan konačan odgovor. Izbor se odmah zaključava.</p>';
  }
 }else{
  body='<div class="stats"><div class="stat"><span class="tiny muted">TVOJI POENI</span><strong>'+Number(data.totalScore||0)+'</strong></div><div class="stat"><span class="tiny muted">PROTIVNIK</span><strong>'+Number(data.opponentScore||0)+'</strong></div></div>'+
   '<p class="muted">'+(data.roundStatus==="finished"?"Oba igrača su završila MemoryStrike.":"Tvoj deo je završen; čeka se drugi igrač.")+'</p>'+(data.roundStatus==="finished"?'<button id="memorystrikeContinue" class="primary wide">Nastavi</button>':'');
 }
 render("🧠 MemoryStrike · "+(data.levelName||"Serverski duel"),
  "Nivo "+level+" · 3 zadatka · prikaz "+[12,20,30][data.levelIndex]+" s · odgovor "+[18,25,35][data.levelIndex]+" s",body);
 $("#memorystrikeContinue")?.addEventListener("click",()=>{stop();onFinish?.(Number(data.totalScore||0),Number(data.opponentScore||0))});
 document.querySelectorAll("[data-memorystrike-answer]").forEach(btn=>btn.addEventListener("click",()=>submit(Number(btn.dataset.memorystrikeAnswer),btn)));
 updateClock();
 if(clockTimer)clearInterval(clockTimer);
 if(data.phase!=="finished")clockTimer=setInterval(updateClock,100);
}
function updateClock(){
 if(!current)return;
 const left=Math.max(0,(Date.parse(current.deadlineAt)-(Date.now()+serverOffsetMs))/1000);
 const el=$("#memorystrikeClock");if(el)el.textContent=left.toFixed(1)+" s";
 if(left<=0){document.querySelectorAll("[data-memorystrike-answer]").forEach(b=>b.disabled=true);status("Vreme je isteklo. Čekam server da obradi istek i sledeću fazu.");}
}
async function refresh(){
 if(!active||busy)return;
 const data=await request("state");
 if(!current||data.phase!==current.phase||data.levelIndex!==current.levelIndex||data.questionIndex!==current.questionIndex||data.hasAnswered!==current.hasAnswered||data.levelFailed!==current.levelFailed||data.roundStatus!==current.roundStatus){
  show(data);
 }else{
  current=data;
  const a=$("#memorystrikeMyScore"),b=$("#memorystrikeOpponentScore");
  if(a)a.textContent=String(data.roundScore||0);if(b)b.textContent=String(data.opponentScore||0);
 }
 if(data.roundStatus==="finished"){stop();status("Runda završena.");if(!finishNotified){finishNotified=true;onFinish?.(Number(data.totalScore||0),Number(data.opponentScore||0));}}
}
async function submit(answerIndex,button){
 if(!active||busy||!current||current.phase!=="question"||(Date.now()+serverOffsetMs)>=Date.parse(current.deadlineAt))return;
 busy=true;document.querySelectorAll("[data-memorystrike-answer]").forEach(b=>b.disabled=true);
 button.classList.add("selected");status("Odgovor se proverava na serveru…");
 try{
  const receipt=await request("submit",{levelIndex:current.levelIndex,questionIndex:current.questionIndex,answerIndex,idempotencyKey:crypto.randomUUID()});
  button.classList.add(receipt.correct?"correct":"wrong");
  status(receipt.correct?"Tačno! Odgovor je zaključan do isteka zajedničkog vremenskog prozora.":"Netačno. Ovaj nivo je završen; čeka se sledeći nivo.");
 }catch(e){status("Server nije potvrdio odgovor: "+(e.message||"greška."));}
 finally{busy=false;await refresh().catch(e=>status(e.message||"Greška pri osvežavanju."));}
}
async function connect(options={}){
 stop();finishNotified=false;matchId=options.matchId||matchId;roundId=options.roundId||roundId;renderView=options.render||renderView;onFinish=options.onFinish||onFinish;
 render("🧠 MemoryStrike · Online","Povezivanje sa aktivnom rundom…",'<p class="tiny muted">Proveravam serversko stanje.</p>');
 await ensureSession();
 try{await request("start")}catch(e){if(!String(e.message).includes("already_started"))throw e;}
 active=true;await refresh();if(active)pollTimer=setInterval(()=>refresh().catch(e=>status(e.message||"Server nije dostupan.")),500);
}
export const RuneClashMemoryStrike={
 async mountForMatch(options={}){try{await connect(options)}catch(e){render("MemoryStrike nije dostupan",e.message||"Greška povezivanja",'<button id="memorystrikeBack">Nazad u meni</button>');$("#memorystrikeBack")?.addEventListener("click",()=>window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home")));}},
 async mount(options={}){stop();renderView=options.render;onFinish=options.onFinish;render("🧠 MemoryStrike · Serverski duel","Poveži se sa aktivnom MemoryStrike rundom na Supabase serveru.",'<label class="tiny muted" for="memorystrikeMatchId">ID meča</label><input id="memorystrikeMatchId" class="wide" placeholder="UUID meča"><label class="tiny muted" for="memorystrikeRoundId">ID MemoryStrike runde</label><input id="memorystrikeRoundId" class="wide" placeholder="UUID runde"><button id="memorystrikeConnect" class="primary wide" style="margin-top:10px">Poveži MemoryStrike</button><p id="memorystrikeStatus" class="tiny muted"></p>');
  $("#memorystrikeConnect")?.addEventListener("click",async()=>{const b=$("#memorystrikeConnect");b.disabled=true;try{const m=$("#memorystrikeMatchId").value.trim(),r=$("#memorystrikeRoundId").value.trim();if(!/^[0-9a-f-]{36}$/i.test(m)||!/^[0-9a-f-]{36}$/i.test(r))throw Error("Unesi ispravne UUID identifikatore.");await connect({matchId:m,roundId:r,render:options.render,onFinish:options.onFinish});}catch(e){status(e.message||"Povezivanje nije uspelo.");b.disabled=false;}});
 },
 stop
};
window.RuneClashMemoryStrike=RuneClashMemoryStrike;
