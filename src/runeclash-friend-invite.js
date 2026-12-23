import {createClient} from "@supabase/supabase-js";
const url=import.meta.env.VITE_SUPABASE_URL,anon=import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase=url&&anon?createClient(url,anon,{auth:{persistSession:true,autoRefreshToken:true}}):null;
let renderView=null,poll=null,inviteCode="",active=false;
const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function view(t,d,b){if(renderView)renderView(t,d,b)}
async function ensureSession(){
 if(!supabase)throw Error("Nedostaje Supabase konfiguracija.");
 const {data,error}=await supabase.auth.getSession();if(error)throw error;
 if(!data.session){const guest=await supabase.auth.signInAnonymously();if(guest.error)throw guest.error}
}
async function request(action,extra={}){
 const {data,error}=await supabase.functions.invoke("friend-invites",{body:{action,...extra}});
 if(error)throw error;if(data?.error)throw Error(data.error);return data;
}
function stop(){if(poll)clearInterval(poll);poll=null;active=false}
function home(){
 stop();inviteCode="";
 view("🤝 Igraj sa prijateljem","Napravi privatni kod ili unesi kod koji ti je prijatelj poslao.",`
  <div class="panel" style="margin:0">
   <h3>Pošalji pozivnicu</h3>
   <p class="tiny muted">Kod važi 15 minuta i može da ga iskoristi samo jedan igrač.</p>
   <button id="createFriendInvite" class="primary wide">Napravi kod za prijatelja</button>
   <div class="divider"></div>
   <h3>Unesi pozivnicu</h3>
   <input id="friendInviteCode" class="wide" maxlength="10" placeholder="10-znakovni kod" autocapitalize="characters" autocomplete="off">
   <button id="acceptFriendInvite" class="gold wide" style="margin-top:8px">Prihvati pozivnicu</button>
   <button id="friendInviteBack" class="wide" style="margin-top:8px">Nazad</button>
   <p class="tiny muted" id="friendInviteStatus"></p>
  </div>`);
 document.querySelector("#createFriendInvite")?.addEventListener("click",create);
 document.querySelector("#acceptFriendInvite")?.addEventListener("click",accept);
 document.querySelector("#friendInviteBack")?.addEventListener("click",()=>window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home")));
}
async function create(){
 const b=document.querySelector("#createFriendInvite");if(b)b.disabled=true;
 try{
  await ensureSession();const data=await request("create");inviteCode=data.inviteCode;
  showInvite(data);
 }catch(e){const el=document.querySelector("#friendInviteStatus");if(el)el.textContent=e.message||"Pozivnica nije napravljena."}
 finally{if(b)b.disabled=false}
}
function showInvite(data){
 view("📨 Pozivnica je spremna","Pošalji ovaj kod prijatelju. Kada ga prihvati, automatski ulazite u isti meč.",`
  <div class="panel hero" style="margin:0">
   <span class="badge">PRIVATNA POZIVNICA · 15 MINUTA</span>
   <div style="font-size:clamp(30px,9vw,44px);font-weight:950;letter-spacing:5px;margin:18px 0" id="friendInviteCodeDisplay">${esc(data.inviteCode)}</div>
   <button id="copyFriendInvite" class="primary wide">Kopiraj kod</button>
   <p class="tiny muted">Važi do: ${esc(new Date(data.expiresAt).toLocaleTimeString("sr-RS"))}</p>
   <p id="friendInviteStatus" class="muted">Čekam da prijatelj prihvati pozivnicu…</p>
   <button id="cancelFriendInvite" class="wide">Otkaži pozivnicu</button>
  </div>`);
 document.querySelector("#copyFriendInvite")?.addEventListener("click",async()=>{
  try{await navigator.clipboard.writeText(inviteCode);const el=document.querySelector("#friendInviteStatus");if(el)el.textContent="Kod je kopiran. Pošalji ga prijatelju."}
  catch{const el=document.querySelector("#friendInviteStatus");if(el)el.textContent="Označi i kopiraj kod ručno."}
 });
 document.querySelector("#cancelFriendInvite")?.addEventListener("click",cancel);
 active=true;poll=setInterval(checkInvite,2000);
}
async function checkInvite(){
 if(!active||!inviteCode)return;
 try{
  const data=await request("state",{inviteCode});
  if(data.status==="accepted"&&data.matchId){stop();await enterMatch(data.matchId);return}
  if(data.status==="expired"||data.status==="cancelled"){stop();home()}
 }catch(e){const el=document.querySelector("#friendInviteStatus");if(el)el.textContent=e.message||"Proveravam pozivnicu…"}
}
async function cancel(){
 try{await request("cancel",{inviteCode})}catch{}
 stop();home();
}
async function accept(){
 const input=document.querySelector("#friendInviteCode");
 const code=String(input?.value||"").trim().toUpperCase();
 const status=document.querySelector("#friendInviteStatus");
 if(!/^[A-F0-9]{10}$/.test(code)){if(status)status.textContent="Unesi ispravan kod od 10 znakova.";return}
 const b=document.querySelector("#acceptFriendInvite");if(b)b.disabled=true;
 try{
  await ensureSession();const data=await request("accept",{inviteCode:code});
  if(data.matchId)await enterMatch(data.matchId);
  else if(status)status.textContent="Pozivnica je prihvaćena. Čekamo aktivaciju meča.";
 }catch(e){if(status)status.textContent=e.message||"Pozivnica nije prihvaćena."}
 finally{if(b)b.disabled=false}
}
async function enterMatch(matchId){
 if(!window.RuneClashMatchmaking?.mountExistingMatch){view("Meč je spreman","Online modul se učitava. Pokušaj ponovo.",'<p class="tiny muted">Osveži aplikaciju ako se ovo ponavlja.</p>');return}
 await window.RuneClashMatchmaking.mountExistingMatch({
  matchId,
  render:(title,description,body)=>view(title,description,body)
 });
}
export const RuneClashFriendInvite={mount:async(options={})=>{renderView=options.render;try{await ensureSession();home()}catch(e){view("Pozivanje prijatelja nije dostupno",e.message||"Greška prijave.",'<p class="tiny muted">Proveri Supabase konfiguraciju.</p>')}},stop};
window.RuneClashFriendInvite=RuneClashFriendInvite;
