import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && anon ? createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true } }) : null;
const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" })[c]);
let matchId="", roundId="", renderView=null, onFinish=null, poll=null, clock=null;
let active=false, busy=false, state=null, leftPick=null, rightPick=null, serverOffset=0, finishNotified=false;

function stop() {
  if (poll) clearInterval(poll);
  if (clock) clearInterval(clock);
  poll=null; clock=null; active=false; busy=false;
}
function render(title, description, body) {
  if (renderView) renderView(title, description, body);
  else $("#app").innerHTML = '<section class="panel"><h2>'+esc(title)+'</h2><p>'+esc(description)+'</p>'+body+'</section>';
}
async function request(action, extra={}) {
  const { data, error } = await supabase.functions.invoke("spojnice", { body: { action, matchId, roundId, ...extra } });
  if (error) throw error;
  if (data?.error) throw new Error(data.error);
  return data;
}
function remaining() {
  return state?.deadlineAt ? Math.max(0, (Date.parse(state.deadlineAt) - (Date.now()+serverOffset))/1000) : 0;
}
function updateClock() {
  const el=$("#spojniceClock");
  if (el) el.textContent=remaining().toFixed(1)+" s";
  if (remaining()<=0) document.querySelectorAll("[data-left],[data-right],#spojniceSubmit").forEach(b=>b.disabled=true);
}
function draw() {
  if (!state) return;
  const left=state.leftItems||[], right=state.rightItems||[];
  const locked=state.status!=="active" || state.roundStatus==="finished" || remaining()<=0;
  const leftHtml=left.map(item=>'<button class="choice wide '+(leftPick===item.index?'primary':'')+'" data-left="'+item.index+'" '+(locked||busy?'disabled':'')+'>'+esc(item.label)+'</button>').join("");
  const rightHtml=right.map(item=>'<button class="choice wide '+(rightPick===item.index?'primary':'')+'" data-right="'+item.index+'" '+(locked||busy?'disabled':'')+'>'+esc(item.label)+'</button>').join("");
  const done=state.status==="finished" || state.roundStatus==="finished";
  const body='<div class="row"><span class="badge">8 PAROVA · 6 POENA PO PARU</span><b class="timer" id="spojniceClock">50.0 s</b></div>'+
    '<div class="stats"><div class="stat"><span class="tiny muted">TI</span><strong>'+Number(state.score||0)+'/48</strong></div><div class="stat"><span class="tiny muted">PROTIVNIK</span><strong>'+Number(state.opponentScore||0)+'/48</strong></div></div>'+
    '<p class="muted">'+esc(state.prompt||"Izaberi pojam sa leve, pa odgovarajući pojam sa desne strane.")+'</p>'+
    '<div class="grid" style="grid-template-columns:repeat(2,minmax(0,1fr));gap:8px"><div><b>POJAM</b>'+leftHtml+'</div><div><b>ODGOVOR</b>'+rightHtml+'</div></div>'+
    '<button id="spojniceSubmit" class="gold wide" style="margin-top:12px" '+(locked||busy||leftPick===null||rightPick===null?'disabled':'')+'>Potvrdi par</button>'+
    '<p id="spojniceFeedback" class="tiny muted">'+(state.lastResult?(state.lastResult.correct?'Tačan par: +6 poena.':'Pogrešan par: 0 poena; izabrani pojam je zaključan.'):'Svaki pojam sa leve strane ima samo jedan pokušaj.')+'</p>'+
    (done?'<h3>Runda završena. Čekamo protivnika ili sledeću disciplinu.</h3>':'');
  render("🔗 Spojnice · Online","50 sekundi · osam parova · server zaključava svaki pokušaj",body);
  document.querySelectorAll("[data-left]").forEach(b=>b.addEventListener("click",()=>{leftPick=Number(b.dataset.left);draw();}));
  document.querySelectorAll("[data-right]").forEach(b=>b.addEventListener("click",()=>{rightPick=Number(b.dataset.right);draw();}));
  $("#spojniceSubmit")?.addEventListener("click",submit);
  updateClock();
}
async function refresh() {
  if (!active || busy) return;
  const next=await request("state");
  state=next;
  if (next.serverNow) serverOffset=Date.parse(next.serverNow)-Date.now();
  if (next.roundStatus==="finished") {
    stop(); draw();
    if (!finishNotified) { finishNotified=true; onFinish?.(Number(next.score||0),Number(next.opponentScore||0)); }
    return;
  }
  if (next.status!=="active") { leftPick=null; rightPick=null; }
  draw();
}
async function submit() {
  if (!active||busy||leftPick===null||rightPick===null||remaining()<=0||state?.status!=="active") return;
  busy=true;
  const leftIndex=leftPick,rightIndex=rightPick;
  leftPick=null;rightPick=null;draw();
  try {
    const result=await request("submit",{leftIndex,rightIndex,idempotencyKey:crypto.randomUUID()});
    const feedback=$("#spojniceFeedback");
    if(feedback) feedback.textContent=result.duplicate?"Ponavljanje zahteva: prethodni rezultat je vraćen.":result.correct?"Tačno povezano! +6 poena.":"Netačno povezivanje. Pojam sa leve strane je zaključan.";
  } catch(error) {
    const feedback=$("#spojniceFeedback");
    if(feedback) feedback.textContent=error.message||"Server nije prihvatio potez.";
  } finally {
    busy=false;
    try { await refresh(); } catch(error) { render("Veza je privremeno prekinuta",error.message||"Pokušavam ponovo.",'<p class="tiny muted">Rezultat se čuva na serveru.</p>'); }
  }
}
async function mount(options={}) {
  stop(); finishNotified=false; leftPick=null;rightPick=null;
  matchId=options.matchId||matchId;roundId=options.roundId||roundId;
  renderView=options.render||renderView;onFinish=options.onFinish||onFinish;
  if(!supabase) throw new Error("Nedostaje Supabase konfiguracija.");
  const {data:session,error}=await supabase.auth.getSession();
  if(error) throw error;
  if(!session.session){const guest=await supabase.auth.signInAnonymously();if(guest.error)throw guest.error;}
  try { await request("start"); } catch(error) { if(!String(error.message).includes("round_already_started")) throw error; }
  active=true;
  await refresh();
  if(active) {
    poll=setInterval(()=>refresh().catch(error=>render("Veza je privremeno prekinuta",error.message||"Pokušavam ponovo.",'<p class="tiny muted">Stanje se čuva na serveru.</p>')),500);
    clock=setInterval(updateClock,100);
  }
}
export const RuneClashSpojnice={async mountForMatch(options={}){try{await mount(options)}catch(error){render("Spojnice nisu dostupne",error.message||"Greška povezivanja",'<p class="tiny muted">Proveri serverski engine i sadržaj.</p>')}},stop};
window.RuneClashSpojnice=RuneClashSpojnice;
