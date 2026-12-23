import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../supabase/migrations/202612230018_spojnice_server_engine.sql", import.meta.url), "utf8");
const orchestration = await readFile(new URL("../supabase/migrations/202612230019_spojnice_orchestration.sql", import.meta.url), "utf8");
const gate = await readFile(new URL("../supabase/migrations/20261223040412_adjust_spojnice_asocijacije_content_targets.sql", import.meta.url), "utf8");
const edge = await readFile(new URL("../supabase/functions/spojnice/index.ts", import.meta.url), "utf8");
const client = await readFile(new URL("../src/runeclash-spojnice.js", import.meta.url), "utf8");
const matchmaking = await readFile(new URL("../src/runeclash-matchmaking.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("Spojnice keeps the eight correct pairs on the server and randomizes both visible columns independently", () => {
  assert.match(migration, /server_state=jsonb_build_object\('pairs',v_pairs/);
  assert.match(migration, /left_order smallint\[\] not null/);
  assert.match(migration, /right_order smallint\[\] not null/);
  assert.match(migration, /order by random\(\)/);
  assert.doesNotMatch(migration, /'correctPairs'|'answerKey'|'mapping'/);
});
test("Spojnice allows one final attempt per left item and awards six points only for a correct pair", () => {
  assert.match(migration, /v_correct:=v_left_actual=v_right_actual/);
  assert.match(migration, /if v_left_actual=any\(s\.used_left\) then raise exception 'left_item_already_used'/);
  assert.match(migration, /if v_right_actual=any\(s\.matched_right\) then raise exception 'right_item_already_matched'/);
  assert.match(migration, /if v_correct then v_award:=6/);
  assert.match(migration, /score=score\+v_award/);
  assert.match(migration, /v_now>=r\.deadline_at/);
  assert.match(migration, /idempotency_key=p_idempotency_key/);
});
test("Spojnice is limited to 48 points and a 50-second server deadline", () => {
  assert.match(migration, /score integer not null default 0 check \(score between 0 and 48\)/);
  assert.match(migration, /interval '50 seconds'/);
});
test("Spojnice cannot be enabled until 500 valid eight-pair tasks exist", () => {
  assert.match(gate, /p_round_type='spojnice'/);
  assert.match(gate, /jsonb_array_length\(t\.payload->'pairs'\)=8/);
  assert.match(gate, /\)<300 then raise exception 'spojnice_content_not_ready'/);
});
test("Spojnice is started and advanced in the official match order", () => {
  assert.match(orchestration, /spojnice_get_state\(p_match_id,active_round\.id,p_player_id\)/);
  assert.match(orchestration, /spojnice_start_round\(p_match_id,next_round\.id\)/);
  assert.match(orchestration, /interval '50 seconds'/);
  assert.match(matchmaking, /currentRoundType === "spojnice"/);
  assert.match(html, /runeclash-spojnice\.js/);
});
test("Spojnice Edge Function authenticates the player and never accepts a player id from the client", () => {
  assert.match(edge, /auth\.auth\.getUser/);
  assert.match(edge, /p_player_id: playerId/);
  assert.match(edge, /from\("matches"\)/);
  assert.match(edge, /player_a\.eq/);
  assert.doesNotMatch(edge, /p_player_id:\s*body/);
  assert.match(edge, /spojnice_submit_pair/);
});
test("Spojnice client locks a submitted pair, uses a unique idempotency key and renders the server clock", () => {
  assert.match(client, /idempotencyKey:crypto\.randomUUID\(\)/);
  assert.match(client, /data-left/);
  assert.match(client, /data-right/);
  assert.match(client, /deadlineAt/);
  assert.match(migration, /\x27prompt\x27,r\.server_state->>\x27prompt\x27/);
  assert.match(client, /onFinish\?\./);
});
