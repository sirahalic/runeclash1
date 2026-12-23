import {createClient} from "@supabase/supabase-js";
const url=import.meta.env.VITE_SUPABASE_URL,anon=import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase=url&&anon?createClient(url,anon,{auth:{persistSession:true,autoRefreshToken:true}}):null;
const $=s=>document.querySelector(s);
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let matchId="",renderView=null,onFinish=null,poll=null,clock=null,state=null,active=false,busy=false,serverOffset=0,finishNotified=false;
function stop(){if(poll)clearInterval(poll);if(clock)clearInterval(clock);poll=null;clock=null;active=false;busy=false}
function render(t,d,b){if(renderView)renderView(t,d,b);else $("#app").innerHTML='<section class="panel"><h2>'+esc(t)+'</h2><p>'+esc(d)+'</p>'+b+'</section>'}
async function request(action,extra={}){const {data,error}=await supabase.functions.invoke("tiebreak",{body:{action,matchId,...extra}});if(error)throw error;if(data?.error)throw Error(data.error);return data}
function left(){return state?.deadlineAt?Math.max(0,(Date.parse(state.deadlineAt)-(Date.now()+serverOffset))/1000):0}
function draw(){
 if(!state)return;
 if(state.status==="finished"){stop();render("🏆 Meč je odlučen","Pobednik je određen dodatnim pitanjem.",'<p class="muted">Pobednički ID: '+esc(state.winnerId||"nije dostupan")+'</p>');if(!finishNotified){finishNotified=true;onFinish?.()}return}
 if(state.status==="waiting_for_tiebreak_content"){render("Nerešeno","Nema aktivnih dodatnih pitanja. Meč ostaje sačuvan.",'<p class="muted">Potrebno je odobriti pitanja za taj-brejk.</p>');return}
 const locked=Boolean(state.hasAnswered)||left()<=0||busy;
 const options=(state.options||[]).map((v,i)=>'<button class="answer" data-tiebreak-answer="'+i+'" '+(locked?'disabled':'')+'>'+esc(v)+'</button>').join("");
 render("⚔️ Dodatno pitanje · Taj-brejk","Isti zadatak i isti rok za oba igrača.",'<div class="row"><span class="badge">PITANJE '+(Number(state.questionIndex)+1)+'</span><b id="tiebreakClock" class="timer">10.0 s</b></div><h3>'+esc(state.prompt||"Dodatno pitanje")+'</h3><div class="answergrid">'+options+'</div><p id="tiebreakStatus" class="tiny muted">'+(state.hasAnswered?'Odgovor je zaključan. Čekamo protivnika.':state.opponentAnswered?'Protivnik je već odgovorio.':'Odgovori pre isteka vremena.')+'</p>');
 document.querySelectorAll("[data-tiebreak-answer]").forEach(b=>b.addEventListener("click",()=>submit(Number(b.dataset.tiebreakAnswer))));
 updateClock();
}
function updateClock(){const el=$("#tiebreakClock");if(el)el.textContent=left().toFixed(1)+" s";if(left()<=0)document.querySelectorAll("[data-tiebreak-answer]").forEach(b=>b.disabled=true)}
async function refresh(){
 if(!active||busy)return;
 const next=await request("state");state=next;if(next.serverNow)serverOffset=Date.parse(next.serverNow)-Date.now();
 if(next.status==="finished"){draw();return}
 draw();
}
async function submit(answerIndex){
 if(!active||busy||state?.hasAnswered||left()<=0)return;
 busy=true;draw();
 try{await request("submit",{questionIndex:state.questionIndex,answerIndex,idempotencyKey:crypto.randomUUID()})}
 catch(error){render("Odgovor nije prihvaćen",error.message||"Greška servera.",'<p class="tiny muted">Proveravam aktuelno pitanje pre sledećeg pokušaja.</p>')}
 finally{busy=false;await refresh().catch(error=>render("Veza je prekinuta",error.message||"Pokušavam ponovo.",'<p class="tiny muted">Taj-brejk se čuva na serveru.</p>'))}
}
async function mount(options={}){
 stop();finishNotified=false;matchId=options.matchId||matchId;renderView=options.render||renderView;onFinish=options.onFinish||onFinish;
 if(!supabase)throw Error("Nedostaje Supabase konfiguracija.");
 const {data:s,error}=await supabase.auth.getSession();if(error)throw error;if(!s.session){const g=await supabase.auth.signInAnonymously();if(g.error)throw g.error}
 active=true;await refresh();if(active){poll=setInterval(()=>refresh().catch(error=>render("Veza je prekinuta",error.message||"Pokušavam ponovo.",'<p class="tiny muted">Pokušavam da vratim pitanje.</p>')),500);clock=setInterval(updateClock,100)}
}
export const RuneClashTiebreak={async mountForMatch(o={}){try{await mount(o)}catch(e){render("Taj-brejk nije dostupan",e.message||"Greška povezivanja.",'<p class="tiny muted">Pokušaj ponovo kada server bude dostupan.</p>')}},stop};
window.RuneClashTiebreak=RuneClashTiebreak;
