import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612230013_sequential_round_orchestration.sql", import.meta.url), "utf8");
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
test("Pitanja starts only when six server-side question slots exist", () => {
  assert.match(migration, /count\(\*\) from public\.round_questions where round_id=next_round\.id/);
  assert.match(migration, /start_pitanja_round\(p_match_id,next_round\.id\)/);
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
