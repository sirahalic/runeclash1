import { createClient } from "@supabase/supabase-js";
const url=import.meta.env.VITE_SUPABASE_URL,anon=import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase=url&&anon?createClient(url,anon,{auth:{persistSession:true,autoRefreshToken:true}}):null;
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let matchId="",roundId="",renderView=null,onFinish=null,poll=null,clock=null,state=null,active=false,busy=false,serverOffset=0,finishNotified=false;
function stop(){if(poll)clearInterval(poll);if(clock)clearInterval(clock);poll=null;clock=null;active=false;busy=false}
function render(title,desc,body){if(renderView)renderView(title,desc,body);else $("#app").innerHTML='<section class="panel"><h2>'+esc(title)+'</h2><p>'+esc(desc)+'</p>'+body+'</section>'}
async function request(action,extra={}){const {data,error}=await supabase.functions.invoke("asocijacije",{body:{action,matchId,roundId,...extra}});if(error)throw error;if(data?.error)throw Error(data.error);return data}
function remaining(){return state?.deadlineAt?Math.max(0,(Date.parse(state.deadlineAt)-(Date.now()+serverOffset))/1000):0}
function penalty(){return state?.penaltyUntil?Math.max(0,(Date.parse(state.penaltyUntil)-(Date.now()+serverOffset))/1000):0}
function draw(){
 if(!state)return;
 const cols=state.columns||[];
 const cards=cols.map((c,i)=>'<section class="panel" style="margin:0;padding:12px"><div class="row"><b>KOLONA '+String.fromCharCode(65+i)+'</b><span class="badge">'+(c.solved?'REŠENO':c.revealedCount+'/4 TRAGOVA')+'</span></div>'+
  '<div style="min-height:92px;margin:8px 0">'+(c.clues||[]).map((cl,j)=>'<p class="tiny" style="margin:5px 0">• '+esc(cl)+'</p>').join('')+'</div>'+
  (!c.solved?'<button class="wide" data-reveal="'+i+'" '+(busy||penalty()>0||remaining()<=0||c.revealedCount>=4?'disabled':'')+'>Otkrij sledeći trag</button>'+
   '<input class="wide" id="asocAnswer'+i+'" placeholder="Rešenje kolone" maxlength="120" style="margin-top:7px" '+(busy||penalty()>0||remaining()<=0?'disabled':'')+'>'+
   '<button class="wide gold" data-submit-column="'+i+'" style="margin-top:7px" '+(busy||penalty()>0||remaining()<=0?'disabled':'')+'>Potvrdi rešenje</button>':'<p class="tiny">✓ Kolona rešena · +10</p>')+'</section>').join('');
 const final=state.finalAvailable&&!state.finalSolved?'<section class="panel" style="margin:0"><h3>🏆 Konačno rešenje</h3><p class="tiny muted">Sve četiri kolone su rešene. Pronađi zajedničku vezu.</p><input class="wide" id="asocFinalAnswer" placeholder="Konačno rešenje" maxlength="160" '+(busy||penalty()>0||remaining()<=0?'disabled':'')+'><button id="asocSubmitFinal" class="gold wide" style="margin-top:8px" '+(busy||penalty()>0||remaining()<=0?'disabled':'')+'>Potvrdi konačno rešenje · 40 poena</button></section>':
  state.finalSolved?'<section class="panel"><h3>✓ Konačno rešenje pogođeno · +40</h3></section>':'';
 const body='<div class="row"><span class="badge">4 KOLONE · 80 POENA</span><b class="timer" id="asocClock">75.0 s</b></div>'+
  '<div class="stats"><div class="stat"><span class="tiny muted">TI</span><strong>'+Number(state.score||0)+'</strong></div><div class="stat"><span class="tiny muted">PROTIVNIK</span><strong>'+Number(state.opponentScore||0)+'</strong></div></div>'+
  '<p class="muted">'+esc(state.prompt||"Otkrij tragove, reši četiri kolone i konačno rešenje.")+'</p>'+
  '<div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:8px">'+cards+'</div>'+final+
  '<p id="asocFeedback" class="tiny muted">'+(penalty()>0?'Pauza zbog netačnog odgovora: '+penalty().toFixed(1)+' s':state.lastResult?(state.lastResult.correct?'Tačan odgovor.': 'Netačno: −5 poena. Pauza 3 sekunde.'):'Netačan odgovor nosi −5 poena i pauzu od 3 sekunde.')+'</p>'+
  (state.status==="finished"?'<h3>Ti si završio. Čekamo protivnika.</h3>':'');
 render("💡 Asocijacije · Online","75 sekundi · četiri kolone · konačno rešenje",body);
 document.querySelectorAll("[data-reveal]").forEach(b=>b.addEventListener("click",()=>reveal(Number(b.dataset.reveal))));
 document.querySelectorAll("[data-submit-column]").forEach(b=>b.addEventListener("click",()=>submitColumn(Number(b.dataset.submitColumn))));
 $("#asocSubmitFinal")?.addEventListener("click",submitFinal);
 updateClock();
}
function updateClock(){const el=$("#asocClock");if(el)el.textContent=remaining().toFixed(1)+" s"}
async function refresh(){
 if(!active||busy)return;
 const next=await request("state");state=next;
 if(next.serverNow)serverOffset=Date.parse(next.serverNow)-Date.now();
 if(next.roundStatus==="finished"){stop();draw();if(!finishNotified){finishNotified=true;onFinish?.(Number(next.score||0),Number(next.opponentScore||0))}return}
 draw();
}
async function perform(action,extra){
 if(!active||busy||remaining()<=0||penalty()>0)return;
 busy=true;
 try{await request(action,extra)}
 catch(error){const el=$("#asocFeedback");if(el)el.textContent=error.message||"Server nije prihvatio potez."}
 finally{
  busy=false;
  try{await refresh()}catch(error){const el=$("#asocFeedback");if(el)el.textContent=error.message||"Veza je prekinuta."}
  draw();
 }
}
async function reveal(column){return perform("reveal",{column})}
async function submitColumn(column){
 const answer=$("#asocAnswer"+column)?.value||"";
 if(!answer.trim())return;
 return perform("submit_column",{column,answer,idempotencyKey:crypto.randomUUID()});
}
async function submitFinal(){
 const answer=$("#asocFinalAnswer")?.value||"";
 if(!answer.trim())return;
 return perform("submit_final",{answer,idempotencyKey:crypto.randomUUID()});
}
async function mount(options={}){
 stop();finishNotified=false;matchId=options.matchId||matchId;roundId=options.roundId||roundId;renderView=options.render||renderView;onFinish=options.onFinish||onFinish;
 if(!supabase)throw Error("Nedostaje Supabase konfiguracija.");
 const {data:session,error}=await supabase.auth.getSession();if(error)throw error;
 if(!session.session){const guest=await supabase.auth.signInAnonymously();if(guest.error)throw guest.error}
 try{await request("start")}catch(error){if(!String(error.message).includes("round_already_started"))throw error}
 active=true;await refresh();
 if(active){poll=setInterval(()=>refresh().catch(error=>render("Veza je prekinuta",error.message||"Pokušavam ponovo.",'<p class="tiny muted">Stanje se čuva na serveru.</p>')),500);clock=setInterval(updateClock,100)}
}
export const RuneClashAsocijacije={async mountForMatch(options={}){try{await mount(options)}catch(error){render("Asocijacije nisu dostupne",error.message||"Greška povezivanja",'<p class="tiny muted">Proveri serverski engine i odobren sadržaj.</p>')}},stop};
window.RuneClashAsocijacije=RuneClashAsocijacije;
