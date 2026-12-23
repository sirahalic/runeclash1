import { createClient } from "@supabase/supabase-js";

const url = import.meta.env.VITE_SUPABASE_URL;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
const supabase = url && anonKey ? createClient(url, anonKey, {
  auth: { autoRefreshToken: true, persistSession: true, detectSessionInUrl: true }
}) : null;

const $ = (selector) => document.querySelector(selector);
let pollHandle = null;
let clockHandle = null;
let active = false;
let busy = false;
let current = null;
let myScore = 0;
let opponentScore = 0;
let onFinish = null;
let finishNotified = false;
let matchId = "";

function stopTimers() {
  if (pollHandle) clearInterval(pollHandle);
  if (clockHandle) clearInterval(clockHandle);
  pollHandle = null;
  clockHandle = null;
}
function message(text) {
  const el = $("#pitanjaStatus");
  if (el) el.textContent = text;
}
function scores(data) {
  const rows = data.roundScores || {};
  myScore = Number(rows[data.match.playerA] ?? (data.match.playerB ? rows[data.match.playerB] : 0) ?? 0);
  const opponentId = data.match.playerA === currentUserId ? data.match.playerB : data.match.playerA;
  opponentScore = Number(rows[opponentId] ?? 0);
}
let currentUserId = null;

function drawQuestion(task, data) {
  current = task;
  const remaining = Math.max(0, (Date.parse(task.deadlineAt) - Date.now()) / 1000);
  const locked = Boolean(task.hasAnswered) || remaining <= 0;
  const choices = (task.options || []).map((option, index) =>
    `<button class="answer" data-online-answer="${index}" ${locked ? "disabled" : ""}>${escapeHtml(String(option))}</button>`
  ).join("");
  renderFrame("❓ Pitanja", "Pitanje " + (task.index + 1) + " od 6 · 10 sekundi · jedan pokušaj", `
    <div class="row"><span class="badge">SERVER-SKI DUEL</span><span class="timer" id="onlineQuizClock">10 s</span></div>
    <h3>${escapeHtml(task.prompt || "Pitanje nije dostupno")}</h3>
    <div class="answergrid">${choices}</div>
    <p class="tiny muted" id="pitanjaStatus">${task.hasAnswered ? "Odgovor je već predat i trajno zaključan." : remaining <= 0 ? "Vreme je isteklo. Čekam server." : "Izaberi jedan odgovor. Nakon dodira nema izmene."}</p>
    <div class="stats">
      <div class="stat"><span class="muted tiny">TVOJI POENI · RUNDA</span><strong id="onlineYou">${myScore}</strong></div>
      <div class="stat"><span class="muted tiny">PROTIVNIK · RUNDA</span><strong id="onlineOpponent">${opponentScore}</strong></div>
    </div>
    <p class="tiny muted">Bodove i rok potvrđuje Supabase server. Klijentski sat je samo prikaz.</p>
    <button class="wide" id="reportContentError" type="button">⚑ Prijavi grešku u pitanju</button>
    <p class="tiny muted" id="reportContentStatus"></p>
  `);
  document.querySelector("#reportContentError")?.addEventListener("click", async () => {
    const reportText = window.prompt("Opiši grešku u ovom zadatku (najmanje 5 znakova):");
    if (!reportText || reportText.trim().length < 5) return;
    const reportButton = document.querySelector("#reportContentError");
    const status = document.querySelector("#reportContentStatus");
    if (reportButton) reportButton.disabled = true;
    try {
      const { error } = await supabase.functions.invoke("content-editorial", {
        body: { action: "report", taskId: String(task.id), reportText: reportText.trim() }
      });
      if (error) throw error;
      if (status) status.textContent = "Hvala. Prijava je poslata uredniku.";
    } catch (error) {
      if (status) status.textContent = "Prijava nije poslata. Proveri vezu i prijavu.";
      if (reportButton) reportButton.disabled = false;
    }
  });
  document.querySelectorAll("[data-online-answer]").forEach((button) => {
    button.addEventListener("click", () => submitAnswer(Number(button.dataset.onlineAnswer), button));
  });
  updateClock();
  if (clockHandle) clearInterval(clockHandle);
  clockHandle = setInterval(updateClock, 100);
}
function setAnswerControlsLocked(locked) {
  document.querySelectorAll("[data-online-answer]").forEach((button) => {
    button.disabled = Boolean(locked);
  });
}
function updateClock() {
  if (!current) return;
  const left = Math.max(0, (Date.parse(current.deadlineAt) - Date.now()) / 1000);
  const el = $("#onlineQuizClock");
  if (el) el.textContent = left.toFixed(1) + " s";
  if (left <= 0) {
    setAnswerControlsLocked(true);
    message(current.hasAnswered
      ? "Odgovor je zaključan. Čekam sledeće pitanje."
      : "Vreme je isteklo. Odgovor više nije moguće poslati.");
  }
}
function escapeHtml(value) {
  return value.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
async function ensureSession() {
  if (!supabase) throw new Error("Nedostaju VITE_SUPABASE_URL ili VITE_SUPABASE_ANON_KEY.");
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) throw sessionError;
  let session = sessionData.session;
  if (!session) {
    const { data, error } = await supabase.auth.signInAnonymously();
    if (error) throw error;
    session = data.session;
  }
  if (!session?.user) throw new Error("Supabase nije vratio aktivnu sesiju.");
  currentUserId = session.user.id;
}
async function getState() {
  const { data, error } = await supabase.functions.invoke("get-match-state", {
    body: { matchId, locale: "sr" }
  });
  if (error) throw error;
  if (!data?.match) throw new Error(data?.error || "Stanje meča nije dostupno.");
  const scoresByPlayer = data.roundScores || {};
  myScore = Number(scoresByPlayer[currentUserId] || 0);
  const opponentId = data.match.playerA === currentUserId ? data.match.playerB : data.match.playerA;
  opponentScore = Number(scoresByPlayer[opponentId] || 0);
  return data;
}
async function submitAnswer(answerIndex, button) {
  if (!active || busy || !current || current.hasAnswered ||
      Date.now() >= Date.parse(current.deadlineAt)) return;
  busy = true;
  document.querySelectorAll("[data-online-answer]").forEach((b) => b.disabled = true);
  button.classList.add("selected");
  message("Odgovor se šalje serveru…");
  try {
    const { data, error } = await supabase.functions.invoke("submit-move", {
      body: {
        matchId,
        roundId: currentRoundId,
        questionId: current.id,
        idempotencyKey: crypto.randomUUID(),
        locale: "sr",
        move: { type: "answer", answerIndex }
      }
    });
    if (error) throw error;
    if (Number.isFinite(data?.score)) myScore = data.score;
    const you = $("#onlineYou");
    if (you) you.textContent = String(myScore);
    button.classList.add(data?.correct ? "correct" : "wrong");
    current.hasAnswered = true;
    setAnswerControlsLocked(true);
    const delta = Number(data?.awardedPoints ?? 0);
    const pointsText = (delta > 0 ? "+" : "") + delta;
    message(data?.correct
      ? "Tačno! " + pointsText + " poena" + (data?.speedBonus ? " (uključuje brzinski bonus)." : ".") + " Odgovor je zaključan."
      : "Netačno. " + pointsText + " poena. Odgovor je zaključan.");
  } catch (error) {
    message("Slanje nije potvrđeno: " + (error.message || "greška servera") + ". Proveri stanje pre novog pokušaja.");
  } finally {
    busy = false;
    await refresh().catch((error) => message(error.message || "Greška pri osvežavanju."));
  }
}
let currentRoundId = null;
async function refresh() {
  if (!active || busy) return;
  const data = await getState();
  const round = data.rounds?.find((item) => item.type === "pitanja");
  if (round) currentRoundId = round.id;
  const task = data.currentTask;
  if (task) {
    const changed = !current || current.id !== task.id;
    if (changed || !$("#onlineQuizClock")) drawQuestion(task, data);
    else {
      current = task;
      const you = $("#onlineYou"), opponent = $("#onlineOpponent");
      if (you) you.textContent = String(myScore);
      if (opponent) opponent.textContent = String(opponentScore);
      const expired = Date.now() >= Date.parse(task.deadlineAt);
      setAnswerControlsLocked(task.hasAnswered || expired || busy);
      if (task.hasAnswered) {
        message("Odgovor je već predat i trajno zaključan. Čekam sledeće pitanje.");
      } else if (expired) {
        message("Vreme je isteklo. Čekam server da pređe na sledeće pitanje.");
      }
    }
    return;
  }
  if (round?.status === "finished") {
    stopTimers();
    active = false;
    renderFrame("🏁 Pitanja završena", "Svih šest pitanja je obrađeno na serveru.", `
      <div class="stats"><div class="stat"><span class="muted tiny">TVOJI POENI</span><strong>${myScore}</strong></div>
      <div class="stat"><span class="muted tiny">PROTIVNIK</span><strong>${opponentScore}</strong></div></div>
      <p class="muted tiny">Rezultat je preuzet iz serverske evidencije.</p>
      <button id="pitanjaContinue" class="primary wide">Nastavi</button>`);
    $("#pitanjaContinue")?.addEventListener("click", () => { if (!finishNotified) { finishNotified = true; onFinish?.(myScore, opponentScore); } });
    if (!finishNotified) { finishNotified = true; onFinish?.(myScore, opponentScore); }
  } else {
    message("Čekam da server aktivira rundu Pitanja. Proveri da li je meč pokrenut.");
  }
}
function renderFrame(title, desc, body) { renderFrameCallback(title, desc, body); }
let renderFrameCallback = null;

async function connectMatch(options = {}) {
    stopTimers();
    renderFrameCallback = options.render;
    onFinish = options.onFinish || null;
    finishNotified = false;
    matchId = options.matchId || "";
    active = false;
    busy = false;
    current = null;
    currentRoundId = null;
    await ensureSession();
    active = true;
    await refresh();
    if (active) pollHandle = setInterval(() => refresh().catch((error) => message(error.message || "Greška servera.")), 500);
  }

export const RuneClashOnline = {
  async mountForMatch(options = {}) {
    try { await connectMatch(options); }
    catch (error) { renderFrameCallback = options.render; renderFrame("Pitanja nisu dostupna", error.message || "Greška povezivanja.", '<p class="tiny muted">Pokušaj ponovo kada server bude dostupan.</p>'); }
  },
  stop() { active = false; stopTimers(); },
  async mount(options) {
    stopTimers();
    renderFrameCallback = options.render;
    onFinish = options.onFinish;
    finishNotified = false;
    active = false;
    busy = false;
    current = null;
    currentRoundId = null;
    renderFrame("❓ Pitanja · Online", "Poveži se na postojeći aktivni meč. Potreban je Supabase anonimni nalog.", `
      <label for="onlineMatchId" class="muted tiny">ID aktivnog meča (UUID)</label>
      <input id="onlineMatchId" class="wide" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autocomplete="off">
      <button id="connectPitanja" class="primary wide" style="margin-top:10px">Poveži se sa serverom</button>
      <p class="tiny muted" id="pitanjaStatus">Anonimna prijava ne traži e-mail. Mora biti omogućena u Supabase Auth podešavanjima.</p>
    `);
    $("#connectPitanja")?.addEventListener("click", async () => {
      const input = $("#onlineMatchId");
      matchId = input?.value.trim() || "";
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(matchId)) {
        message("Unesi ispravan UUID aktivnog meča."); return;
      }
      const button = $("#connectPitanja");
      button.disabled = true;
      try {
        await ensureSession();
        active = true;
        await refresh();
        pollHandle = setInterval(() => refresh().catch((error) => message(error.message || "Greška servera.")), 500);
      } catch (error) {
        active = false;
        message("Povezivanje nije uspelo: " + (error.message || "proveri Supabase konfiguraciju."));
        button.disabled = false;
      }
    });
  }
};
window.RuneClashOnline = RuneClashOnline;
