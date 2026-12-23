import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && anonKey ? createClient(url, anonKey, {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
}) : null;

let queuePollHandle = null;
let matchPollHandle = null;
let busy = false;
let stateBusy = false;
let mounted = false;
let renderView = null;
let arenaScope = "global";
let activeMatch = false;
let activeMatchId = "";
let mountedRoundKey = "";

function stopDiscipline() {
  window.RuneClashSlagalica?.stop?.();
  window.RuneClashMemoryStrike?.stop?.();
  window.RuneClashOnline?.stop?.();
  window.RuneClashKombinacije?.stop?.();
  window.RuneClashSpojnice?.stop?.();
  window.RuneClashAsocijacije?.stop?.();
  window.RuneClashTiebreak?.stop?.();
}
function stopPolling() {
  if (queuePollHandle) clearInterval(queuePollHandle);
  if (matchPollHandle) clearInterval(matchPollHandle);
  queuePollHandle = null;
  matchPollHandle = null;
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
function matchSummary(data) {
  const names = ["🔤 Slagalica","🧠 MemoryStrike","🧩 Kombinacije","🔗 Spojnice","❓ Pitanja","💡 Asocijacije"];
  const current = Number(data.roundIndex ?? -1);
  return names.map((name, index) => `${index + 1}. ${name} — ${index < current ? "završena" : index === current ? "aktivna" : "čeka"}`).join("<br>");
}
function showWaitingForEngine(data) {
  const roundName = ["Slagalica","MemoryStrike","Kombinacije","Spojnice","Pitanja","Asocijacije"][Number(data.roundIndex)] || data.currentRoundType || "sledeća disciplina";
  view("⏳ Priprema sledeće discipline", "Meč ostaje sačuvan na serveru.", `
    <div class="panel hero" style="margin:0">
      <div style="font-size:44px">🛠️</div>
      <h2>${escapeHtml(roundName)}</h2>
      <p class="muted">Ova serverska disciplina još nije označena kao spremna. Ne preskačemo rundu i ne dodeljujemo lažne bodove.</p>
      <p class="tiny muted">Automatski proveravamo spremnost i nastavljamo čim engine bude aktiviran.</p>
      <button id="matchBackHome" class="wide">Nazad u meni</button>
    </div>`);
  document.querySelector("#matchBackHome")?.addEventListener("click", () => {
    mounted = false; activeMatch = false; stopPolling(); stopDiscipline();
    window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"));
  });
}
async function request(action, extra = {}) {
  const body = action === "join" ? { action, arenaScope } : { action, ...extra };
  const { data, error } = await supabase.functions.invoke("matchmaking", { body });
  if (error) throw error;
  if (!data || typeof data !== "object") throw new Error("Server nije vratio validan odgovor.");
  if (data.error) throw new Error(data.error);
  return data;
}
function mountRound(data) {
  const key = data.currentRoundType + ":" + data.currentRoundId;
  if (mountedRoundKey === key) return;
  stopDiscipline();
  mountedRoundKey = key;
  const options = {
    matchId: activeMatchId,
    roundId: data.currentRoundId,
    render: view,
    onFinish: () => {
      mountedRoundKey = "";
      void syncMatchState();
    }
  };
  if (data.currentRoundType === "slagalica" && window.RuneClashSlagalica?.mountForMatch) {
    void window.RuneClashSlagalica.mountForMatch(options);
  } else if (data.currentRoundType === "memorystrike" && window.RuneClashMemoryStrike?.mountForMatch) {
    void window.RuneClashMemoryStrike.mountForMatch(options);
  } else if (data.currentRoundType === "kombinacije" && window.RuneClashKombinacije?.mountForMatch) {
    void window.RuneClashKombinacije.mountForMatch(options);
  } else if (data.currentRoundType === "spojnice" && window.RuneClashSpojnice?.mountForMatch) {
    void window.RuneClashSpojnice.mountForMatch(options);
  } else if (data.currentRoundType === "asocijacije" && window.RuneClashAsocijacije?.mountForMatch) {
    void window.RuneClashAsocijacije.mountForMatch(options);
  } else if (data.currentRoundType === "pitanja" && window.RuneClashOnline?.mountForMatch) {
    void window.RuneClashOnline.mountForMatch(options);
  } else {
    mountedRoundKey = "";
    showWaitingForEngine({ ...data, roundIndex: data.roundIndex });
  }
}
function mountTieBreak(data) {
  const key = "tie_break:" + data.questionIndex;
  if (mountedRoundKey === key) return;
  stopDiscipline();
  mountedRoundKey = key;
  window.RuneClashTiebreak?.mountForMatch?.({
    matchId: activeMatchId,
    render: view,
    onFinish: () => { mountedRoundKey = ""; void syncMatchState(); }
  });
}
async function syncMatchState() {
  if (!mounted || !activeMatch || !activeMatchId || stateBusy) return;
  stateBusy = true;
  try {
    const state = await request("state", { matchId: activeMatchId });
    if (state.status === "tie_break") {
      mountTieBreak(state);
    } else if (state.status === "waiting_for_tiebreak_content") {
      mountedRoundKey = "";
      stopDiscipline();
      view("Nerešen rezultat", "Za taj-brejk nisu dostupna aktivna dodatna pitanja.", '<p class="tiny muted">Meč je sačuvan. Potrebno je odobriti dodatna pitanja u bazi.</p>');
    } else if (state.status === "active" && state.currentRoundId && state.currentRoundType) {
      mountRound(state);
    } else if (state.status === "reconnect_grace") {
      mountedRoundKey = "";
      stopDiscipline();
      view("Veza je prekinuta", "Meč je pauziran samo za povratak igrača; serverski sat runde se ne zaustavlja.", `
        <div class="panel hero" style="margin:0">
          <div style="font-size:42px">📶</div>
          <h2>Povratak u meč</h2>
          <p class="muted">Preostalo vreme za ponovno povezivanje: <b>${Math.ceil(Number(state.remainingMs || 0)/1000)} s</b></p>
          <p class="tiny muted">Ne zatvaraj aplikaciju. Pokušavam automatski da obnovim stanje meča.</p>
        </div>`);
    } else if (state.status === "waiting_for_engine") {
      mountedRoundKey = "";
      stopDiscipline();
      showWaitingForEngine(state);
    } else if (state.status === "finished") {
      activeMatch = false;
      mountedRoundKey = "";
      stopPolling();
      stopDiscipline();
      view("🏆 Partija završena", state.finishReason === "disconnect_timeout" ? "Meč je odlučen jer se protivnik nije vratio u roku od 30 sekundi." : "Svih šest disciplina je obrađeno.", `
        <div class="panel hero"><h2>Konačan rezultat</h2>
          <pre class="tiny">${escapeHtml(JSON.stringify(state.scores || {}, null, 2))}</pre>
          <p class="tiny muted">${state.finishReason === "tiebreak" ? "Pobednik odlučen dodatnim pitanjem." : state.winnerId ? "Pobednik: " + escapeHtml(state.winnerId) : ""}</p>
          <button id="matchFinishedHome" class="primary wide">Nazad u meni</button>
        </div>`);
      document.querySelector("#matchFinishedHome")?.addEventListener("click", () => window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home")));
    } else {
      view("⚔️ Online duel", "Čekam serversko stanje meča…", '<p class="tiny muted">Meč je sačuvan. Provera se ponavlja.</p>');
    }
  } catch (error) {
    view("Veza sa mečom je privremeno prekinuta", escapeHtml(error.message || "Greška servera."), '<p class="tiny muted">Pokušavam ponovo bez menjanja rezultata.</p>');
  } finally {
    stateBusy = false;
  }
}
function pairedScreen(data) {
  activeMatch = data.matchStatus === "active" || data.matchStatus === "waiting_for_engine";
  activeMatchId = data.matchId;
  if (activeMatch) {
    view("🤝 Protivnik pronađen!", "Meč je napravljen na Supabase serveru.", `
      <div class="panel hero" style="margin:0">
        <div style="font-size:50px">⚔️</div>
        <span class="badge">UPARIVANJE USPEŠNO</span>
        <h2>${escapeHtml(data.opponentNickname || "Pronađen protivnik")}</h2>
        <p class="tiny muted">ID meča: ${escapeHtml(data.matchId)}</p>
        <p class="tiny muted">${matchSummary({roundIndex:0})}</p>
        <p class="muted">Server je aktivirao prvu disciplinu. Sledeće runde pokreću se automatski.</p>
      </div>`);
    void syncMatchState();
    if (!matchPollHandle) matchPollHandle = setInterval(() => void syncMatchState(), 1000);
  } else {
    view("🤝 Protivnik pronađen", "Meč čeka spremnost prve discipline.", `
      <div class="panel hero"><h2>${escapeHtml(data.opponentNickname || "Protivnik pronađen")}</h2>
        <p class="muted">Server proverava da li je Slagalica spremna.</p>
      </div>`);
    if (!matchPollHandle) matchPollHandle = setInterval(() => void syncMatchState(), 1000);
  }
}
async function poll() {
  if (!mounted || busy || activeMatch) return;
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
  stopPolling(); stopDiscipline();
  mounted = false; activeMatch = false; activeMatchId = ""; mountedRoundKey = "";
  try { await request("leave"); } catch { /* Queue cleanup is retried by the server on next join. */ }
  window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"));
}

export const RuneClashMatchmaking = {
  async mount(options = {}) {
    stopPolling(); stopDiscipline();
    renderView = options.render;
    mounted = true; activeMatch = false; activeMatchId = ""; mountedRoundKey = "";
    busy = false; stateBusy = false; arenaScope = "global";
    view("⚔️ Online duel", "Automatsko pronalaženje stvarnog protivnika.", `
      <div class="panel hero" style="margin:0">
        <div style="font-size:48px">🌍</div>
        <h2>Globalno uparivanje</h2>
        <p class="muted">Pronađi stvarnog igrača. Nije potrebno ručno unošenje ID-a.</p>
        <button id="findOpponent" class="primary wide">Pronađi protivnika</button>
        <p class="tiny muted">Koristi se bezbedna gostujuća Supabase sesija.</p>
        <button id="matchmakingBack" class="wide" style="margin-top:8px">Nazad</button>
      </div>`);
    document.querySelector("#matchmakingBack")?.addEventListener("click", () => {
      mounted = false; stopPolling(); stopDiscipline();
      window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home"));
    });
    document.querySelector("#findOpponent")?.addEventListener("click", async (event) => {
      const button = event.currentTarget; button.disabled = true;
      try {
        await ensureSession(); waitingScreen(); await poll();
        if (mounted && !activeMatch) queuePollHandle = setInterval(() => void poll(), 3000);
      } catch (error) {
        waitingScreen(error.message || "Prijava nije uspela.");
        const cancel = document.querySelector("#cancelMatchmaking");
        if (cancel) { cancel.textContent = "Nazad u meni"; cancel.onclick = () => window.dispatchEvent(new CustomEvent("runeclash:matchmaking-home")); }
      }
    });
  },
  async mountExistingMatch(options = {}) {
    stopPolling(); stopDiscipline();
    renderView = options.render;
    mounted = true; activeMatch = true; activeMatchId = options.matchId || "";
    mountedRoundKey = ""; busy = false; stateBusy = false;
    await ensureSession();
    await syncMatchState();
    if (mounted && activeMatch && !matchPollHandle) matchPollHandle = setInterval(() => void syncMatchState(), 1000);
  },
  stop() {
    mounted = false; stopPolling(); stopDiscipline();
  }
};
window.RuneClashMatchmaking = RuneClashMatchmaking;
