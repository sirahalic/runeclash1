 assert.match(client,/serverOffsetMs=Date\\.parse\\(data\\.serverNow\\)/);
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
 assert.match(migration,/deadline_at=s\.deadline_at\+/);
 assert.match(migration, /'serverNow',v_now/);
 assert.match(migration,/deadline_at=v_now\+interval '296 seconds'/);
});
test("both players use shared absolute deadlines and three tasks per level",()=>{
 assert.match(migration,/values\(p_round_id,m\.player_a,0,0,'display',v_now\+interval '12 seconds'\)/);
 assert.match(migration,/while s\.status='active'.*v_loops<7/s);
 assert.match(migration,/question_index=question_index\+1/);
 assert.match(migration,/correct_count=correct_count\+1/);
 assert.match(migration,/if not s\.level_failed and s\.correct_count=3 then/);
 assert.match(migration,/v_points:=\(s\.level_index\+1\)\*10/);
 assert.match(migration,/total_score integer not null default 0 check \(total_score between 0 and 60\)/);
});
test("answer keys stay in server state and are not returned by the state RPC",()=>{
 const stateFn=migration.slice(migration.indexOf("create or replace function public.memorystrike_get_state"),migration.indexOf("create or replace function public.memorystrike_submit_answer"));
 assert.match(migration,/'answer',v_answer_text/);
 assert.match(migration,/'answer',v_symbol/);
 assert.doesNotMatch(stateFn,/v_task->>'answer'/);
 assert.match(stateFn,/'options',case when s\.level_failed/);
});
test("each player gets one immutable answer per level task and retries are idempotent",()=>{
 assert.match(migration,/memorystrike_one_answer_per_task/);
 assert.match(migration,/idempotency_key=p_idempotency_key/);
 assert.match(migration,/move_type='memorystrike_answer'/);
 assert.match(migration,/return jsonb_build_object\('duplicate',true/);
});
test("wrong answers and expired question windows end the current level without points",()=>{
 assert.match(migration,/set level_failed=true/);
 assert.match(migration,/v_now>=s\.deadline_at/);
 assert.match(migration,/level_failed=false/);
});
test("Edge Function authenticates the caller and never accepts a player id",()=>{
 assert.match(edge,/auth\.getUser/);
 assert.doesNotMatch(edge,/p_player_id:\s*body/);
 assert.match(edge,/memorystrike_submit_answer/);
 assert.match(edge,/memorystrike_get_state/);
});
test("online screen renders server board, server deadline and locks a single answer",()=>{
 assert.match(client,/Date\.parse\(data\.deadlineAt\|\|/);
 assert.match(client,/crypto\.randomUUID\(\)/);
 assert.match(client,/document\.querySelectorAll\("\[data-memorystrike-answer\]"\)\.forEach\(b=>b\.disabled=true\)/);
 assert.match(client,/supabase\.functions\.invoke\("memorystrike"/);
 assert.match(client,/data\.phase==="display"/);
 assert.match(client,/data\.phase==="question"/);
 assert.match(client,/data\.hasAnswered/);
 assert.match(client,/Čekamo kraj zajedničkog vremenskog prozora/);
});
test("game lobby and matchmaking can open the MemoryStrike online screen",()=>{
 assert.match(html,/id="memorystrikeOnline"/);
 assert.match(html,/src="\/src\/runeclash-memorystrike\.js"/);
 assert.match(matchmaking,/data\.currentRoundType === "memorystrike"/);
 assert.match(matchmaking,/RuneClashMemoryStrike\.mountForMatch/);
});
