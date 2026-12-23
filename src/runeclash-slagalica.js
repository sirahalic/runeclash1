import { createClient } from "@supabase/supabase-js";
const url=import.meta.env.VITE_SUPABASE_URL,key=import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase=url&&key?createClient(url,key,{auth:{persistSession:true,autoRefreshToken:true}}):null;
const $=s=>document.querySelector(s),escapeHtml=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
let matchId="",roundId="",clockTimer=null,pollTimer=null,locked=false,tiles=[],picked=[],lastStatus=null,lastAnswered=null,onFinish=null,finishNotified=false;
function stop(){if(clockTimer)clearInterval(clockTimer);if(pollTimer)clearInterval(pollTimer);clockTimer=null;pollTimer=null}
function render(title,desc,body){if(window.RuneClashSlagalicaRender)window.RuneClashSlagalicaRender(title,desc,body);else $("#app").innerHTML='<section class="panel"><h2>'+title+'</h2><p>'+desc+'</p>'+body+'</section>'}
async function ensureSession(){if(!supabase)throw Error("Nedostaje Supabase konfiguracija.");let {data,error}=await supabase.auth.getSession();if(error)throw error;if(!data.session){({data,error}=await supabase.auth.signInAnonymously());if(error)throw error}if(!data.session?.user)throw Error("Nije dostupna korisnička sesija.")}
async function request(action,extra={}){const {data,error}=await supabase.functions.invoke("slagalica",{body:{action,matchId,roundId,...extra}});if(error)throw error;if(data?.error)throw Error(data.error);return data}
function show(data){
 tiles=data.tiles||[];locked=Boolean(data.hasAnswered)||data.roundStatus!=="active";picked=[];lastStatus=data.roundStatus;lastAnswered=Boolean(data.hasAnswered);
 const deadline=Date.parse(data.deadlineAt);
 render("🔤 Slagalica","45 sekundi · 12 pločica · 5 poena po slovu · najviše 60",`
 <div class="row"><span class="badge">SERVER-SKI DUEL</span><b class="timer" id="slagalicaClock">45.0 s</b></div>
 <div class="stats"><div class="stat"><span class="muted tiny">TI · RUNDA</span><strong id="slagalicaMyScore">${Number(data.scores?.you||0)}</strong></div><div class="stat"><span class="muted tiny">PROTIVNIK</span><strong id="slagalicaOpponentScore">${Number(data.scores?.opponent||0)}</strong></div></div>
 <div class="letters" id="slagalicaTiles">${tiles.map((t,i)=>'<button class="letter" data-tile="'+i+'" '+(locked?'disabled':'')+'>'+escapeHtml(t)+'</button>').join("")}</div>
 <div class="slots" id="slagalicaWord"></div>
 <p class="tiny muted" id="slagalicaStatus">${data.hasAnswered?"Odgovor je trajno zaključan.":locked?"Runda još nije aktivna ili je završena.":"Izaberi pločice redom. Svaka se koristi samo jednom."}</p>
 <div class="row"><button id="slagalicaUndo" ${locked?'disabled':''}>Vrati poslednju</button><button id="slagalicaSubmit" class="gold" ${locked?'disabled':''}>Potvrdi reč</button></div>
 ${data.roundStatus==="finished"?'<div class="divider"></div><h3>Vaša reč</h3><p><b>'+escapeHtml(data.answer?.word||"Bez predaje")+'</b> · '+Number(data.answer?.points||0)+' poena</p><h3>Reč protivnika</h3><p><b>'+escapeHtml(data.opponentAnswer?.word||"Bez predaje")+'</b> · '+Number(data.opponentAnswer?.points||0)+' poena</p><h3>Najduže reči računara</h3><ol>'+(data.computerSolutions||[]).map(x=>'<li>'+escapeHtml(x.word)+' ('+x.letters+' slova)</li>').join("")+'</ol>':""}
 <p class="tiny muted">Server proverava reč, rok i bodove. Posle potvrde nema izmene.</p><button id="slagalicaExit" class="wide">Nazad u meni</button>`);
 const paintWord=()=>{$("#slagalicaWord").innerHTML=picked.map(i=>'<button class="slot">'+escapeHtml(tiles[i])+'</button>').join("");document.querySelectorAll("[data-tile]").forEach(b=>b.disabled=locked||picked.includes(+b.dataset.tile))};
 $("#slagalicaExit")?.addEventListener("click",()=>{stop();window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"))});
 document.querySelectorAll("[data-tile]").forEach(b=>b.onclick=()=>{if(!locked&&!picked.includes(+b.dataset.tile)){picked.push(+b.dataset.tile);paintWord()}});
 $("#slagalicaUndo")?.addEventListener("click",()=>{if(!locked){picked.pop();paintWord()}});
 $("#slagalicaSubmit")?.addEventListener("click",submitAnswer);
 const tick=()=>{const left=Math.max(0,(deadline-Date.now())/1000),clock=$("#slagalicaClock");if(clock)clock.textContent=left.toFixed(1)+" s";if(left<=0){locked=true;document.querySelectorAll("[data-tile],#slagalicaSubmit,#slagalicaUndo").forEach(b=>b.disabled=true);const s=$("#slagalicaStatus");if(s)s.textContent="Vreme je isteklo. Čekam konačno stanje servera."}};
 paintWord();tick();if(clockTimer)clearInterval(clockTimer);clockTimer=null;if(!locked)clockTimer=setInterval(tick,100);
}
async function submitAnswer(){if(locked||!picked.length)return;locked=true;document.querySelectorAll("[data-tile],#slagalicaSubmit,#slagalicaUndo").forEach(b=>b.disabled=true);const status=$("#slagalicaStatus");if(status)status.textContent="Šaljem odgovor serveru…";if(clockTimer)clearInterval(clockTimer);clockTimer=null;try{const result=await request("submit",{tileIndices:picked,idempotencyKey:crypto.randomUUID()});if(status)status.textContent=(result.valid?"Ispravna reč! ":"Reč nije u odobrenom rečniku. ")+(result.awardedPoints>=0?"+":"")+result.awardedPoints+" poena. Odgovor je zaključan.";await refresh()}catch(e){if(status)status.textContent="Predaja nije potvrđena: "+(e.message||"greška servera")}}
async function refresh(){const data=await request("state");const changed=lastStatus===null||data.roundStatus!==lastStatus||Boolean(data.hasAnswered)!==lastAnswered;if(changed)show(data);else{const mine=$("#slagalicaMyScore"),opponent=$("#slagalicaOpponentScore");if(mine)mine.textContent=String(data.scores?.you??0);if(opponent)opponent.textContent=String(data.scores?.opponent??0)}if(data.roundStatus==="finished"){stop();if(!finishNotified){finishNotified=true;onFinish?.(data.scores||{});}}}
async function connectMatch(options={}) {
 stop();lastStatus=null;lastAnswered=null;finishNotified=false;onFinish=options.onFinish||null;matchId=options.matchId||matchId;roundId=options.roundId||roundId;window.RuneClashSlagalicaRender=options.render;
 render("🔤 Slagalica · Online","Povezivanje sa aktivnom rundom…",'<p class="tiny muted">Preuzimam stanje sa servera.</p>');
 await ensureSession();
 const state=await request("state");
 if(state.roundStatus==="active"&&!state.tiles) await request("start");
 await refresh();
 if(lastStatus==="active") pollTimer=setInterval(()=>refresh().catch(()=>{}),1000);
}
export const RuneClashSlagalica={
 async mountForMatch(options={}) { try { await connectMatch(options); } catch(e) { render("Slagalica nije dostupna",e.message||"Greška povezivanja",'<button id="slagalicaBack">Nazad u meni</button>'); $("#slagalicaBack")?.addEventListener("click",()=>window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"))); } },
 async mount(options={}){stop();lastStatus=null;lastAnswered=null;window.RuneClashSlagalicaRender=options.render;render("🔤 Slagalica · Online","Poveži se sa aktivnom rundom na Supabase serveru.",'<label class="tiny muted" for="slagalicaMatchId">ID aktivnog meča</label><input id="slagalicaMatchId" class="wide" placeholder="UUID meča"><label class="tiny muted" for="slagalicaRoundId">ID runde Slagalica</label><input id="slagalicaRoundId" class="wide" placeholder="UUID runde"><button id="slagalicaConnect" class="primary wide" style="margin-top:10px">Poveži Slagalicu</button><p id="slagalicaStatus" class="tiny muted"></p>');
 $("#slagalicaConnect")?.addEventListener("click",async()=>{const status=$("#slagalicaStatus");try{const id=$("#slagalicaMatchId").value.trim(),rid=$("#slagalicaRoundId").value.trim();if(!/^[0-9a-f-]{36}$/i.test(id)||!/^[0-9a-f-]{36}$/i.test(rid))throw Error("Unesi oba ispravna UUID identifikatora.");await connectMatch({matchId:id,roundId:rid,render:options.render})}catch(e){if(status)status.textContent=e.message||"Povezivanje nije uspelo."}});
 },
 stop
};
window.RuneClashSlagalica=RuneClashSlagalica;
