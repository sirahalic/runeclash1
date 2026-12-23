import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../supabase/migrations/202612230005_server_authoritative_rounds.sql", import.meta.url),
  "utf8"
);
const pitanja = await readFile(
  new URL("../../supabase/migrations/202612230006_pitanja_server_engine.sql", import.meta.url),
  "utf8"
);
const submitEndpoint = await readFile(
  new URL("../../supabase/functions/submit-move/index.ts", import.meta.url),
  "utf8"
);

test("round state and move ledger have RLS enabled", () => {
  assert.match(migration, /alter table public\.match_rounds enable row level security/i);
  assert.match(migration, /alter table public\.match_moves enable row level security/i);
});

test("client roles have no direct access to server-only tables", () => {
  assert.match(migration, /revoke all on table public\.match_rounds from anon, authenticated/i);
  assert.match(migration, /revoke all on table public\.match_moves from anon, authenticated/i);
});

test("duplicate submissions are constrained by a per-player idempotency key", () => {
  assert.match(migration, /unique\s*\(round_id, player_id, idempotency_key\)/i);
});

test("canonical state and server evaluation are stored separately from client-readable data", () => {
  assert.match(migration, /server_state jsonb not null/i);
  assert.match(migration, /submitted_move jsonb not null/i);
  assert.match(migration, /evaluation jsonb not null/i);
});

test("Pitanja has exactly six indexed question slots and ten-second server deadlines", () => {
  assert.match(pitanja, /question_index between 0 and 5/i);
  assert.match(pitanja, /deadline_at = started_at \+ interval '10 seconds'/i);
  assert.match(pitanja, /deadline_at = v_now \+ interval '10 seconds'/i);
  assert.match(pitanja, /function public\.start_pitanja_round/i);
  assert.match(pitanja, /v_count <> 6 or v_valid <> 6/i);
  assert.match(pitanja, /v_now >= v_question\.deadline_at/i);
  assert.match(pitanja, /function public\.advance_pitanja_question/i);
});

test("a player can submit only one accepted answer per Pitanja question", () => {
  assert.match(pitanja, /unique index if not exists match_moves_one_answer_per_question/i);
  assert.match(pitanja, /on public\.match_moves\(question_id, player_id\)/i);
});

test("Pitanja scoring is calculated in a privileged SQL function", () => {
  assert.match(pitanja, /v_awarded := 7 \+ v_bonus/i);
  assert.match(pitanja, /v_awarded := -3/i);
  assert.match(pitanja, /greatest\(0, least\(60, v_old_score \+ v_awarded\)\)/i);
  assert.match(pitanja, /grant execute on function public\.submit_question_answer[\s\S]*to service_role/i);
});

test("move endpoint rejects client-supplied scoring fields and accepts only answer payload", () => {
  assert.match(submitEndpoint, /unexpected_fields/);
  assert.match(submitEndpoint, /move\.type !== "answer"/);
  assert.match(submitEndpoint, /submit_question_answer/);
  assert.doesNotMatch(submitEndpoint, /awardedPoints\s*:/);
});
