import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../../supabase/migrations/202612230005_server_authoritative_rounds.sql", import.meta.url),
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
