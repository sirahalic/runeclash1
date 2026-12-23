import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const migration=await readFile(new URL("../supabase/migrations/202612230028_match_tiebreak.sql",import.meta.url),"utf8");
const orchestration=await readFile(new URL("../supabase/migrations/202612230029_tiebreak_orchestration.sql",import.meta.url),"utf8");
const edge=await readFile(new URL("../supabase/functions/tiebreak/index.ts",import.meta.url),"utf8");
const matchmakingEdge=await readFile(new URL("../supabase/functions/matchmaking/index.ts",import.meta.url),"utf8");
const client=await readFile(new URL("../src/runeclash-tiebreak.js",import.meta.url),"utf8");
const coordinator=await readFile(new URL("../src/runeclash-matchmaking.js",import.meta.url),"utf8");
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");

test("A tied six-round match starts server-owned sudden-death questions",()=>{
 assert.match(orchestration,/v_a_score=v_b_score/);
 assert.match(orchestration,/advance_match_tiebreak\(p_match_id\)/);
 assert.match(migration,/interval '10 seconds'/);
});
test("Tie-break selects one active question for both players and never returns its answer key",()=>{
 assert.match(migration,/get_match_tiebreak_state/);
 assert.match(migration,/tr\.options/);
 assert.match(migration,/tr\.prompt/);
 assert.doesNotMatch(migration,/return jsonb_build_object\([^;]*answer_index/s);
});
test("Tie-break winner is decided by correctness then server receipt time; both wrong advances",()=>{
 assert.match(migration,/a\.received_at<b\.received_at/);
 assert.match(migration,/b\.received_at<a\.received_at/);
 assert.match(migration,/if v_winner is not null/);
 assert.match(migration,/create or replace function public\.advance_match_tiebreak/);
});
test("Tie-break answers are bound to their exact question to prevent replay on a later question",()=>{
 assert.match(migration,/p_question_index integer/);
 assert.match(migration,/question_index=p_question_index and player_id=p_player_id/);
 assert.match(migration,/primary key\(match_id,question_index,player_id\)/);
});
test("Tie-break Edge Function authenticates and checks match membership",()=>{
 assert.match(edge,/auth\.auth\.getUser/);
 assert.match(edge,/from\("matches"\)/);
 assert.match(edge,/p_question_index:body\.questionIndex/);
 assert.doesNotMatch(edge,/p_player_id:\s*body/);
});
test("Matchmaking returns the active tie-break state and client displays it",()=>{
 assert.match(matchmakingEdge,/get_match_tiebreak_state/);
 assert.match(coordinator,/state\.status === "tie_break"/);
 assert.match(coordinator,/mountTieBreak/);
 assert.match(client,/functions\.invoke\("tiebreak"/);
 assert.match(client,/questionIndex:state\.questionIndex/);
 assert.match(html,/runeclash-tiebreak\.js/);
});
