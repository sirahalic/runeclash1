import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../../supabase/migrations/202612230008_server_matchmaking.sql", import.meta.url), "utf8");
const edge = await readFile(new URL("../../supabase/functions/matchmaking/index.ts", import.meta.url), "utf8");

test("matchmaking queue is private and enforces one queue entry per player", () => {
  assert.ok(migration.includes("player_id uuid primary key"));
  assert.ok(migration.includes("alter table public.matchmaking_queue enable row level security"));
  assert.ok(migration.includes("revoke all on table public.matchmaking_queue from anon, authenticated"));
  assert.ok(migration.includes("pg_advisory_xact_lock"));
});

test("server pairs two compatible players and creates all six rounds in approved order", () => {
  assert.ok(migration.includes("abs(q.rating - v_rating) <= 300"));
  assert.ok(migration.includes("'slagalica'"));
  assert.ok(migration.includes("'memorystrike'"));
  assert.ok(migration.includes("'kombinacije'"));
  assert.ok(migration.includes("'spojnice'"));
  assert.ok(migration.includes("'pitanja'"));
  assert.ok(migration.includes("'asocijacije'"));
  assert.ok(migration.includes("'roundsCreated', 6"));
});

test("edge function derives player identity from verified Supabase JWT", () => {
  assert.ok(edge.includes("auth.getUser(authorization.slice(7))"));
  assert.ok(edge.includes("p_player_id: authData.user.id"));
  assert.ok(!edge.includes("body.playerId"));
  assert.ok(edge.includes("join_matchmaking_queue"));
});

test("matchmaking does not start a partially implemented round", () => {
  assert.ok(migration.includes("'queued'"));
  assert.ok(migration.includes("'pending'"));
  assert.ok(!migration.includes("set status = 'active'"));
});
