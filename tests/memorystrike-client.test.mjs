import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration=await readFile(new URL("../supabase/migrations/202612230012_memorystrike_server_engine.sql",import.meta.url),"utf8");
const edge=await readFile(new URL("../supabase/functions/memorystrike/index.ts",import.meta.url),"utf8");
const client=await readFile(new URL("../src/runeclash-memorystrike.js",import.meta.url),"utf8");
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
const matchmaking=await readFile(new URL("../src/runeclash-matchmaking.js",import.meta.url),"utf8");

test("MemoryStrike uses the approved server-controlled level and answer timings",()=>{
 for(const seconds of [12,18,20,25,30,35]) assert.match(migration,new RegExp(String(seconds)));
 assert.match(migration,/clock_timestamp\(\)/);
 assert.match(migration,/deadline_at=v_now\+interval '296 seconds'/);
});
test("each level has three tasks and level points are awarded only after all three are correct",()=>{
 assert.match(migration,/jsonb_build_array\(public\.memorystrike_build_level\(0\),public\.memorystrike_build_level\(1\),public\.memorystrike_build_level\(2\)\)/);
 assert.match(migration,/if p_question_index<2 then/);
 assert.match(migration,/v_points:=\(p_level_index\+1\)\*10/);
 assert.match(migration,/total_score integer not null default 0 check \(total_score between 0 and 60\)/);
});
test("answer keys stay in server state and are not returned by the state RPC",()=>{
 const stateFn=migration.slice(migration.indexOf("create or replace function public.memorystrike_get_state"),migration.indexOf("create or replace function public.memorystrike_submit_answer"));
 assert.match(migration,/'answer',v_answer_text/);
 assert.match(migration,/'answer',v_symbol/);
 assert.doesNotMatch(stateFn,/v_task->>'answer'/);
 assert.match(stateFn,/'options',v_task->'options'/);
});
test("each player gets one immutable answer per level task and retries are idempotent",()=>{
 assert.match(migration,/memorystrike_one_answer_per_task/);
 assert.match(migration,/idempotency_key=p_idempotency_key/);
 assert.match(migration,/move_type='memorystrike_answer'/);
 assert.match(migration,/return jsonb_build_object\('duplicate',true/);
});
test("wrong answers and expired question windows end the current level without points",()=>{
 assert.match(migration,/else\s+update public\.memorystrike_player_states set level_index/);
 assert.match(migration,/v_now>=s\.deadline_at/);
 assert.match(migration,/status=case when p_level_index<2 then 'active' else 'finished' end/);
});
test("Edge Function authenticates the caller and never accepts a player id",()=>{
 assert.match(edge,/auth\.getUser/);
 assert.doesNotMatch(edge,/p_player_id:\s*body/);
 assert.match(edge,/memorystrike_submit_answer/);
 assert.match(edge,/memorystrike_get_state/);
});
test("online screen renders server board, server deadline and locks a single answer",()=>{
 assert.match(client,/Date\\.parse\\(data\\.deadlineAt\\|\\|/);
 assert.match(client,/crypto\.randomUUID\(\)/);
 assert.match(client,/document\.querySelectorAll\("\[data-memorystrike-answer\]"\)\.forEach\(b=>b\.disabled=true\)/);
 assert.match(client,/supabase\.functions\.invoke\("memorystrike"/);
 assert.match(client,/data\.phase==="display"/);
 assert.match(client,/data\.phase==="question"/);
});
test("game lobby and matchmaking can open the MemoryStrike online screen",()=>{
 assert.match(html,/id="memorystrikeOnline"/);
 assert.match(html,/src="\/src\/runeclash-memorystrike\.js"/);
 assert.match(matchmaking,/data\.currentRoundType === "memorystrike"/);
 assert.match(matchmaking,/RuneClashMemoryStrike\.mountForMatch/);
});
