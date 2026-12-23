import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
const migration=await readFile(new URL("../supabase/migrations/202612230009_slagalica_server_engine.sql",import.meta.url),"utf8");
const edge=await readFile(new URL("../supabase/functions/slagalica/index.ts",import.meta.url),"utf8");
const client=await readFile(new URL("../src/runeclash-slagalica.js",import.meta.url),"utf8");
const html=await readFile(new URL("../index.html",import.meta.url),"utf8");

test("Slagalica lexicon requires provenance, licence and manual approval",()=>{
 assert.match(migration,/source_license text not null/);
 assert.match(migration,/source_name text not null/);
 assert.match(migration,/approved boolean not null default false/);
 assert.match(migration,/is_base_form boolean not null default false/);
 assert.match(migration,/is_proper boolean not null default false/);
 assert.match(migration,/is_abbreviation boolean not null default false/);
});
test("Serbian digraphs are single tiles and board contains twelve tiles",()=>{
 assert.match(migration,/DŽ\|LJ\|NJ/);
 assert.match(migration,/while cardinality\(tiles\)<12/);
 assert.match(migration,/token_count between 7 and 12/);
});
test("round uses a server deadline of 45 seconds",()=>{
 assert.match(migration,/interval '45 seconds'/);
 assert.match(migration,/deadline_at=now_at\+interval '45 seconds'/);
});
test("one answer per player, unique tile indices, and score capped at 60",()=>{
 assert.match(migration,/match_moves_one_slagalica_answer/);
 assert.match(migration,/count\(distinct x\)/);
 assert.match(migration,/x<0 or x>11/);
 assert.match(migration,/least\(60,cardinality\(p_tile_indices\)\*5\)/);
});
test("answer keys and computer solutions are revealed only after the round ends",()=>{
 assert.match(migration,/case when r.status='finished' then best else null end/);
 assert.match(migration,/case when r.status='finished' then r.server_state->>'sourceWord' else null end/);
 assert.match(migration,/opponentAnswer/);
});
test("Edge Function authenticates the player and does not accept player id from client",()=>{
 assert.match(edge,/auth\.getUser/);
 assert.doesNotMatch(edge,/p_player_id:\s*body/);
 assert.match(edge,/slagalica_submit_answer/);
 assert.match(edge,/slagalica_start_round/);
});
test("Slagalica screen uses server deadline and sends one immutable tile selection",()=>{
 assert.match(client,/crypto\.randomUUID\(\)/);
 assert.match(client,/Date\.parse\(data\.deadlineAt\)/);
 assert.match(client,/locked=Boolean\(data\.hasAnswered\)/);
 assert.match(client,/tileIndices:picked/);
 assert.match(client,/const changed=lastStatus===null\|\|data\.roundStatus!==lastStatus\|\|Boolean\(data\.hasAnswered\)!==lastAnswered/);
 assert.match(html,/RuneClashSlagalica/);
});
