import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration=await readFile(new URL("../supabase/migrations/202612230021_asocijacije_server_engine.sql",import.meta.url),"utf8");
const orchestration=await readFile(new URL("../supabase/migrations/202612230022_asocijacije_orchestration.sql",import.meta.url),"utf8");
const gate=await readFile(new URL("../supabase/migrations/20261223040412_adjust_spojnice_asocijacije_content_targets.sql",import.meta.url),"utf8");
const edge=await readFile(new URL("../supabase/functions/asocijacije/index.ts",import.meta.url),"utf8");
const client=await readFile(new URL("../src/runeclash-asocijacije.js",import.meta.url),"utf8");
const matchmaking=await readFile(new URL("../src/runeclash-matchmaking.js",import.meta.url),"utf8");
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");

test("Asocijacije keeps answers private and only returns revealed clues",()=>{
 assert.match(migration,/server_state=jsonb_build_object\('columns',v_columns,'finalAnswer'/);
 assert.match(migration,/'clues',\(select coalesce\(jsonb_agg/);
 assert.doesNotMatch(migration,/return jsonb_build_object\([^;]*'answer',r\.server_state/s);
});
test("Each correct column scores ten, correct final scores forty, wrong answer deducts five and locks for three seconds",()=>{
 assert.match(migration,/v_score:=case when v_correct then 10 else -5 end/);
 assert.match(migration,/v_score:=case when v_correct then 40 else -5 end/);
 assert.match(migration,/v_now\+interval '3 seconds'/);
 assert.match(migration,/cardinality\(s\.solved_columns\)<>4 then raise exception 'columns_not_solved'/);
});
test("Asocijacije actions are idempotent and use server-side deadlines and penalty windows",()=>{
 assert.match(migration,/idempotency_key=p_idempotency_key/);
 assert.match(migration,/v_now>=r\.deadline_at/);
 assert.match(migration,/v_now<s\.penalty_until/);
 assert.match(migration,/revoke all on function public\.asocijacije_submit_final/);
});
test("Asocijacije is activated at round six with the approved 75-second limit",()=>{
 assert.match(orchestration,/asocijacije_get_state/);
 assert.match(orchestration,/asocijacije_start_round/);
 assert.match(orchestration,/interval '75 seconds'/);
 assert.match(matchmaking,/currentRoundType === "asocijacije"/);
 assert.match(html,/runeclash-asocijacije\.js/);
});
test("Asocijacije readiness requires 300 valid four-column tasks",()=>{
 assert.match(gate,/p_round_type='asocijacije'/);
 assert.match(gate,/jsonb_array_length\(t\.payload->'columns'\)=4/);
 assert.match(gate,/\)<300 then raise exception 'asocijacije_content_not_ready'/);
});
test("Asocijacije Edge Function authenticates the user and verifies match membership",()=>{
 assert.match(edge,/auth\.auth\.getUser/);
 assert.match(edge,/from\("matches"\)/);
 assert.match(edge,/player_a\.eq/);
 assert.match(edge,/p_player_id:playerId/);
 assert.doesNotMatch(edge,/p_player_id:\s*body/);
});
test("Asocijacije client reveals clues, submits answers with unique ids and refreshes state after actions",()=>{
 assert.match(client,/data-reveal/);
 assert.match(client,/submit_column/);
 assert.match(client,/submit_final/);
 assert.match(client,/idempotencyKey:crypto\.randomUUID\(\)/);
 assert.match(client,/finally\{/);
 assert.match(client,/await refresh\(\)/);
});
