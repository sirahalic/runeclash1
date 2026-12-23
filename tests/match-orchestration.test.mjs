import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612230013_sequential_round_orchestration.sql", import.meta.url), "utf8");
const pitanjaMigration = await readFile(new URL("../supabase/migrations/20261223004054_align_pitanja_round_advance_to_eleven.sql", import.meta.url), "utf8");
const matchmaking = await readFile(new URL("../src/runeclash-matchmaking.js", import.meta.url), "utf8");
const slagalica = await readFile(new URL("../src/runeclash-slagalica.js", import.meta.url), "utf8");
const memorystrike = await readFile(new URL("../src/runeclash-memorystrike.js", import.meta.url), "utf8");
const pitanja = await readFile(new URL("../src/runeclash-online.js", import.meta.url), "utf8");
const edge = await readFile(new URL("../supabase/functions/matchmaking/index.ts", import.meta.url), "utf8");

test("new matches start when Slagalica is ready instead of waiting for unfinished future engines", () => {
  assert.match(migration, /where round_type='slagalica'/);
  assert.doesNotMatch(migration, /exists\(select 1 from public\.round_engine_registry where ready=false\)/);
});
test("server advances only after the current round is confirmed finished", () => {
  assert.match(migration, /slagalica_get_state\(p_match_id,active_round\.id,p_player_id\)/);
  assert.match(migration, /memorystrike_get_state\(p_match_id,active_round\.id,p_player_id\)/);
  assert.match(migration, /advance_pitanja_question\(p_match_id,active_round\.id\)/);
  assert.match(migration, /where match_id=p_match_id and status='pending' and round_index>last_index/);
  assert.match(migration, /update public\.matches set status='finished'/);
});
test("Slagalica and MemoryStrike start atomically with their official server deadlines", () => {
  assert.match(migration, /interval '45 seconds'/);
  assert.match(migration, /interval '296 seconds'/);
  assert.match(migration, /memorystrike_start_round\(p_match_id,next_round\.id\)/);
});
test("Pitanja starts only when eleven server-side question slots exist", () => {
  assert.ok(pitanjaMigration.includes("count(*) from public.round_questions where round_id=next_round.id"));
  assert.ok(pitanjaMigration.includes(")<>11 then"));
  assert.ok(pitanjaMigration.includes("interval '110 seconds'"));
  assert.ok(pitanjaMigration.includes("start_pitanja_round(p_match_id,next_round.id)"));
});
test("unsupported engines remain pending rather than being silently skipped", () => {
  assert.match(migration, /engine_start_not_implemented/);
  assert.match(migration, /waiting_for_engine/);
});
test("Slagalica and MemoryStrike notify the coordinator once on completion", () => {
  assert.match(slagalica, /onFinish\?\.\(data\.scores\|\|\{\}\)/);
  assert.match(slagalica, /finishNotified/);
  assert.match(memorystrike, /onFinish\?\.\(Number\(data\.totalScore/);
  assert.match(memorystrike, /finishNotified/);
});
test("Pitanja can mount directly inside an automatic match and notify on finish", () => {
  assert.match(pitanja, /async mountForMatch\(options = \{\}\)/);
  assert.match(pitanja, /finishNotified/);
});
test("matchmaking remounts the next discipline when the server round id changes", () => {
  assert.match(matchmaking, /mountedRoundKey/);
  assert.match(matchmaking, /mountRound\(state\)/);
  assert.match(matchmaking, /onFinish: \(\) =>/);
  assert.match(edge, /advance_match_round/);
});

const kombinacijeMigration = await readFile(new URL("../supabase/migrations/202612230014_kombinacije_server_engine.sql", import.meta.url), "utf8");
const kombinacijeOrchestration = await readFile(new URL("../supabase/migrations/202612230015_kombinacije_orchestration.sql", import.meta.url), "utf8");
const kombinacijeClient = await readFile(new URL("../src/runeclash-kombinacije.js", import.meta.url), "utf8");
const kombinacijeEdge = await readFile(new URL("../supabase/functions/kombinacije/index.ts", import.meta.url), "utf8");

test("Kombinacije keeps its secret on the server and exposes only symbols and feedback", () => {
  assert.match(kombinacijeMigration, /server_state=jsonb_build_object\('symbols',v_symbols,'secret',v_secret/);
  assert.match(kombinacijeMigration, /kombinacije_get_state/);
  assert.match(kombinacijeMigration, /'lastFeedback',s\.last_feedback/);
  assert.match(kombinacijeMigration, /revoke all on function public\.kombinacije_submit_guess/);
});
test("Kombinacije enforces four valid symbols, seven attempts, idempotency and server deadline", () => {
  assert.match(kombinacijeMigration, /cardinality\(p_guess\)<>4/);
  assert.match(kombinacijeMigration, /attempts\+1>=7/);
  assert.match(kombinacijeMigration, /where round_id=p_round_id and player_id=p_player_id and idempotency_key=p_idempotency_key/);
  assert.match(kombinacijeMigration, /v_now>=r\.deadline_at/);
  assert.match(kombinacijeMigration, /v_secret_left\[v_match_idx\]:=-1/);
});
test("Kombinacije awards 60 for attempts one and two, then reduces by eight", () => {
  assert.match(kombinacijeMigration, /s\.attempts<1 then 60 when s\.attempts<2 then 60 else greatest\(0,60-8\*\(s\.attempts\+1-2\)\)/);
});
test("Kombinacije is activated as round three and mounted by matchmaking", () => {
  assert.match(kombinacijeOrchestration, /kombinacije_start_round\(p_match_id,next_round\.id\)/);
  assert.match(kombinacijeOrchestration, /kombinacije_get_state\(p_match_id,active_round\.id,p_player_id\)/);
  assert.match(matchmaking, /currentRoundType === "kombinacije"/);
  assert.match(kombinacijeClient, /data-symbol/);
  assert.match(kombinacijeClient, /idempotencyKey:crypto\.randomUUID\(\)/);
  assert.match(kombinacijeEdge, /kombinacije_submit_guess/);
});
