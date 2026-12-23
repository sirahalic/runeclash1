import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const prepare=await readFile(new URL("../supabase/migrations/202612230031_prepare_pitanja_round.sql",import.meta.url),"utf8");
const orchestration=await readFile(new URL("../supabase/migrations/202612230032_pitanja_orchestration_prepare.sql",import.meta.url),"utf8");
const gate=await readFile(new URL("../supabase/migrations/202612230033_pitanja_readiness_gate.sql",import.meta.url),"utf8");

test("Pitanja prepares six distinct active questions shared by both players",()=>{
 assert.match(prepare,/round_type='pitanja' and t\.active=true/);
 assert.match(prepare,/order by random\(\) limit 6/);
 assert.match(prepare,/row_number\(\) over/);
 assert.match(prepare,/questionCount',6/);
});
test("Pitanja preparation validates Serbian options and answer index without exposing the key",()=>{
 assert.match(prepare,/tr\.answer_index between 0 and 3/);
 assert.match(prepare,/jsonb_array_length\(tr\.options\)=4/);
 assert.match(prepare,/tr\.locale='sr'/);
 assert.doesNotMatch(prepare,/return jsonb_build_object\([^;]*answer_index/s);
});
test("Sequential orchestration prepares Pitanja before starting its first 10-second question",()=>{
 assert.match(orchestration,/prepare_pitanja_round\(p_match_id,next_round\.id\)/);
 assert.match(orchestration,/start_pitanja_round\(p_match_id,next_round\.id\)/);
 assert.match(orchestration,/interval '60 seconds'/);
});
test("Pitanja cannot be marked ready until at least 500 valid active tasks exist",()=>{
 assert.match(gate,/p_round_type='pitanja'/);
 assert.match(gate,/\)<500 then raise exception 'pitanja_content_not_ready'/);
});
