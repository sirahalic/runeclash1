import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const client=await readFile(new URL("../src/runeclash-kombinacije.js",import.meta.url),"utf8");
const algorithm=await readFile(new URL("../supabase/migrations/20261223040303_make_kombinacije_algorithmic.sql",import.meta.url),"utf8");
const engine=await readFile(new URL("../supabase/migrations/202612230014_kombinacije_server_engine.sql",import.meta.url),"utf8");
const edge=await readFile(new URL("../supabase/functions/kombinacije/index.ts",import.meta.url),"utf8");
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");
test("Kombinacije client submits one server-locked four-symbol attempt",()=>{
 assert.match(client,/guess:attempt,idempotencyKey:crypto\.randomUUID\(\)/);
 assert.match(client,/current\.playerStatus!=="active"/);
 assert.match(client,/window\.RuneClashKombinacije/);
});
test("Kombinacije client renders the server deadline and feedback",()=>{
 assert.match(client,/deadlineAt/);
 assert.match(client,/lastFeedback/);
 assert.match(client,/data-symbol/);
});
test("Kombinacije Edge Function authenticates player and rejects unexpected input",()=>{
 assert.match(edge,/auth\.auth\.getUser/);
 assert.match(edge,/Object\.keys\(b\)\.some/);
 assert.match(edge,/kombinacije_submit_guess/);
});
test("Kombinacije secrets are never returned by state RPC",()=>{
 const state=engine.slice(engine.indexOf("create or replace function public.kombinacije_get_state"),engine.indexOf("create or replace function public.kombinacije_submit_guess"));
 assert.doesNotMatch(state,/->>'secret'|'secret',\s*r\.server_state/);
 assert.match(state,/'symbols',r\.server_state->'symbols'/);
});
test("Kombinacije module is loaded by the application shell",()=>{
 assert.match(html,/src="\/src\/runeclash-kombinacije\.js"/);
});

test("Kombinacije generates a four-symbol secret without task-bank records",()=>{ const generator=algorithm.slice(0,algorithm.indexOf("CREATE OR REPLACE FUNCTION public.set_round_engine_readiness")); assert.ok(generator.includes("floor(random()*4)")); assert.ok(generator.includes("kombinacije-v2")); assert.ok(!algorithm.includes("kombinacije_content_not_ready")); assert.ok(!generator.includes("from public.tasks")); });
