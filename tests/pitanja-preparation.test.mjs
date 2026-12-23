import test from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
const prepare=await readFile(new URL("../supabase/migrations/20261223004044_align_pitanja_eleven_questions_six_points.sql",import.meta.url),"utf8");
const orchestration=await readFile(new URL("../supabase/migrations/20261223004054_align_pitanja_round_advance_to_eleven.sql",import.meta.url),"utf8");
const gate=await readFile(new URL("../supabase/migrations/202612230033_pitanja_readiness_gate.sql",import.meta.url),"utf8");
const scoreCap=await readFile(new URL("../supabase/migrations/20261223040222_raise_pitanja_round_score_cap_to_66.sql",import.meta.url),"utf8");

test("Pitanja prepares eleven distinct active questions shared by both players",()=>{
 assert.match(prepare,/round_type='pitanja' and t\.active=true/);
 assert.match(prepare,/order by random\(\) limit 11/);
 assert.match(prepare,/row_number\(\) over/);
 assert.match(prepare,/questionCount',11/);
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
 assert.match(orchestration,/interval '110 seconds'/);
});
test("Pitanja cannot be marked ready until at least 500 valid active tasks exist",()=>{
 assert.match(gate,/p_round_type='pitanja'/);
 assert.match(gate,/\)<500 then raise exception 'pitanja_content_not_ready'/);
});

test("Pitanja awards six points for correct and zero for wrong",()=>{ assert.ok(prepare.includes("v_awarded:=case when v_correct then 6 else 0 end")); assert.ok(prepare.includes("least(66,v_old_score+v_awarded)")); });

test("Pitanja score table allows the approved 66-point maximum",()=>{ assert.ok(scoreCap.includes("CHECK (score >= 0 AND score <= 66)")); });
