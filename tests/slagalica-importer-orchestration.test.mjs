import test from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
const migration=await readFile(new URL("../supabase/migrations/202612230010_match_engine_readiness_gate.sql",import.meta.url),"utf8");
const orchestration=await readFile(new URL("../supabase/migrations/202612230013_sequential_round_orchestration.sql",import.meta.url),"utf8");
const audit=await readFile(new URL("../supabase/migrations/202612230011_slagalica_lexicon_review_audit.sql",import.meta.url),"utf8");
const extractor=new URL("../scripts/extract-hunspell-candidates.mjs",import.meta.url);
const importer=await readFile(new URL("../scripts/import-slagalica-lexicon.mjs",import.meta.url),"utf8");
const matchmaking=await readFile(new URL("../supabase/functions/matchmaking/index.ts",import.meta.url),"utf8");
const client=await readFile(new URL("../src/runeclash-matchmaking.js",import.meta.url),"utf8");
const game=await readFile(new URL("../src/runeclash-slagalica.js",import.meta.url),"utf8");

test("matchmaking starts Slagalica when ready and gates each following round separately",()=>{
 assert.match(migration,/ready boolean not null default false/);
 assert.match(migration,/insert into public\.round_engine_registry[\s\S]*\('slagalica',false\)[\s\S]*\('asocijacije',false\)/);
 assert.match(orchestration,/where round_type='slagalica'/);
 assert.match(orchestration,/advance_match_round/);
 assert.match(orchestration,/waiting_for_engine/);
 assert.match(migration,/public\.slagalica_start_round\(p_match_id,first_round\.id\)/);
 assert.match(migration,/after insert or update of ready on public\.round_engine_registry/);
 assert.match(migration,/count\(\*\).*<500/);
 assert.match(matchmaking,/activate_match_if_ready/);
});
test("lexicon approval requires a named human reviewer and a base form",()=>{
 assert.match(audit,/not approved or \(is_base_form and not is_proper and not is_abbreviation/);
 assert.match(audit,/reviewed_by is not null/);
 assert.match(importer,/approved&&\(!base\|\|proper\|\|abbr\|\|!reviewer\)/);
});
test("Hunspell extraction creates unapproved candidates, never automatic approved words",async()=>{
 const dir=await mkdtemp(join(tmpdir(),"runeclash-dict-"));
 try{
  const input=join(dir,"sample.dic"),output=join(dir,"candidates.tsv");
  await writeFile(input,"3\nljubav\nDŽEZ/AB\nNJIVA\n");
  execFileSync(process.execPath,[extractor.pathname,input,output]);
  const rows=(await readFile(output,"utf8")).trim().split("\n");
  assert.equal(rows[0],"word\tapproved\tis_base_form\tis_proper\tis_abbreviation\treviewed_by");
  assert.ok(rows.slice(1).every(row=>row.split("\t").slice(1,5).every(x=>x==="false")));
  assert.ok(rows.some(row=>row.startsWith("DŽEZ\t")));
 }finally{await rm(dir,{recursive:true,force:true})}
});
test("paired lobby keeps waiting until readiness gate activates and then auto-mounts Slagalica",()=>{
 assert.match(client,/data\.matchStatus === "active"/);
 assert.match(client,/mountForMatch/);
 assert.match(client,/setInterval\(\(\) => void poll\(\), 3000\)/);
 assert.match(client,/syncMatchState/);
 assert.match(game,/async mountForMatch\(options=\{\}\)/);
 assert.match(game,/request\("state"\)/);
 assert.match(game,/request\("start"\)/);
 assert.match(game,/onFinish\?\.\(data\.scores/);
});
