import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && anonKey ? createClient(url, anonKey, {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
}) : null;

let pollHandle = null;
let busy = false;
let mounted = false;
let renderView = null;
let arenaScope = "global";
let activeMatch = false;

function stopPolling() {
  if (pollHandle) clearInterval(pollHandle);
  pollHandle = null;
}
function view(title, description, body) {
  if (renderView) renderView(title, description, body);
}
async function ensureSession() {
  if (!supabase) throw new Error("Nedostaju VITE_SUPABASE_URL ili VITE_SUPABASE_ANON_KEY.");
  const { data: current, error: currentError } = await supabase.auth.getSession();
  if (currentError) throw currentError;
  if (current.session?.user) return current.session;
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  if (!data.session?.user) throw new Error("Supabase nije vratio aktivnu sesiju.");
  return data.session;
}
function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, c => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[c]);
}
function waitingScreen(note = "Tražimo igrača sličnog rejtinga. Možeš bezbedno da otkažeš čekanje.") {
  view("⚔️ Pronalazimo protivnika", "Automatsko uparivanje · 1 na 1", `
    <div class="panel hero" style="margin:0">
      <div style="font-size:48px">🔎</div>
      <h2>Čekanje na protivnika</h2>
      <p class="muted">${escapeHtml(note)}</p>
      <div class="meter"><i style="width:65%"></i></div>
      <p class="tiny muted">Red: globalni · Rejting: kompatibilni igrači</p>
      <button id="cancelMatchmaking" class="wide" style="margin-top:12px">Otkaži traženje</button>
    </div>`);
  document.querySelector("#cancelMatchmaking")?.addEventListener("click", leave);
}
function pairedScreen(data) {
  const isActive = data.matchStatus === "active";
  activeMatch = isActive;
  if (isActive) stopPolling();
  const opponent = data.opponentNickname || "Pronađen protivnik";
  view("🤝 Protivnik pronađen!", "Meč je napravljen na Supabase serveru.", `
    <div class="panel hero" style="margin:0">
      <div style="font-size:50px">⚔️</div>
      <span class="badge">UPARIVANJE USPEŠNO</span>
      <h2>${escapeHtml(opponent)}</h2>
      <p class="muted">ID meča: <span class="tiny">${escapeHtml(data.matchId)}</span></p>
      <div class="stats">
        <div class="stat"><span class="muted tiny">IGRAČA</span><strong>2</strong></div>
        <div class="stat"><span class="muted tiny">DISCIPLINA</span><strong>6</strong></div>
      </div>
      <div class="divider"></div>
      <p><b>${isActive ? "Meč je aktiviran" : "Priprema kompletnog meča"}</b></p>
      <div class="tiny muted" style="text-align:left;line-height:2">
        1. 🔤 Slagalica — ${isActive && data.currentRoundType === "slagalica" ? "aktivna" : "čeka aktivaciju"}<br>
        2. 🧠 MemoryStrike — čeka aktivaciju<br>
        3. 🧩 Kombinacije — čeka aktivaciju<br>
        4. 🔗 Spojnice — čeka aktivaciju<br>
        5. ❓ Pitanja — čeka aktivaciju<br>
        6. 💡 Asocijacije — čeka aktivaciju
      </div>
      <p class="tiny muted">${isActive ? "Server je aktivirao kompletnu partiju. Otvaramo prvu disciplinu." : "Meč čeka proveru svih šest serverskih disciplina. Provera se automatski ponavlja."}</p>
      <button id="backToMenu" class="primary wide">Nazad u glavni meni</button>
    </div>`);
  if (isActive && data.currentRoundType === "slagalica" && data.currentRoundId && window.RuneClashSlagalica?.mountForMatch) {
    window.RuneClashSlagalica.mountForMatch({ matchId: data.matchId, roundId: data.currentRoundId, render: view });
  }
  if (isActive && data.currentRoundType === "memorystrike" && data.currentRoundId && window.RuneClashMemoryStrike?.mountForMatch) {
    window.RuneClashMemoryStrike.mountForMatch({ matchId: data.matchId, roundId: data.currentRoundId, render: view });
  }
  document.querySelector("#backToMenu")?.addEventListener("click", () => {
    mounted = false;
    stopPolling();
    window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"));
  });
}
async function request(action) {
  const { data, error } = await supabase.functions.invoke("matchmaking", {
    body: action === "join" ? { action, arenaScope } : { action }
  });
  if (error) throw error;
  if (!data || typeof data !== "object") throw new Error("Server nije vratio validan odgovor.");
  if (data.error) throw new Error(data.error);
  return data;
}
async function poll() {
  if (!mounted || busy) return;
  busy = true;
  try {
    const result = await request("join");
    if (result.status === "paired" || result.status === "matched") pairedScreen(result);
    else if (result.status === "waiting") waitingScreen();
    else throw new Error("Nepoznat status u redu za uparivanje.");
  } catch (error) {
    stopPolling();
    waitingScreen("Povezivanje sa serverom nije uspelo: " + (error.message || "nepoznata greška"));
    const button = document.querySelector("#cancelMatchmaking");
    if (button) {
      button.textContent = "Nazad u meni";
      button.onclick = () => window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"));
    }
  } finally {
    busy = false;
  }
}
async function leave() {
  stopPolling();
  mounted = false;
  try { await request("leave"); } catch { /* A failed network request is shown by the host on next join. */ }
  window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"));
}

export const RuneClashMatchmaking = {
  async mount(options = {}) {
    stopPolling();
    renderView = options.render;
    mounted = true;
    activeMatch = false;
    busy = false;
    arenaScope = "global";
    view("⚔️ Online duel", "Automatsko pronalaženje stvarnog protivnika.", `
      <div class="panel hero" style="margin:0">
        <div style="font-size:48px">🌍</div>
        <h2>Globalno uparivanje</h2>
        <p class="muted">Pronađi stvarnog igrača. Nije potrebno ručno unošenje ID-a.</p>
        <button id="findOpponent" class="primary wide">Pronađi protivnika</button>
        <p class="tiny muted">Koristi se bezbedna gostujuća Supabase sesija. Za sada je dostupan globalni red; lokalni red zahteva proverenu državu profila.</p>
        <button id="matchmakingBack" class="wide" style="margin-top:8px">Nazad</button>
      </div>`);
    document.querySelector("#matchmakingBack")?.addEventListener("click", () => {
      mounted = false;
      window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"));
    });
    document.querySelector("#findOpponent")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      button.disabled = true;
      try {
        await ensureSession();
        waitingScreen();
        await poll();
        if (mounted && !activeMatch) pollHandle = setInterval(() => { void poll(); }, 3000);
      } catch (error) {
        waitingScreen(error.message || "Prijava nije uspela.");
        const cancel = document.querySelector("#cancelMatchmaking");
        if (cancel) {
          cancel.textContent = "Nazad u meni";
          cancel.onclick = () => window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"));
        }
      }
    });
  },
  stop() {
    mounted = false;
    stopPolling();
  }
};

window.RuneClashMatchmaking = RuneClashMatchmaking;
