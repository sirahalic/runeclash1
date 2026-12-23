import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../../supabase/migrations/202612230007_guest_player_profiles.sql", import.meta.url), "utf8");

test("new Supabase auth users receive a minimal RuneClash player profile", () => {
  assert.ok(migration.includes("after insert on auth.users"));
  assert.ok(migration.includes("security definer"));
  assert.ok(migration.includes("on conflict (id) do nothing"));
  assert.ok(migration.includes("Igrač-"));
  assert.ok(migration.includes("where p.id is null"));
});

test("player profile trigger function is not callable by client roles", () => {
  assert.ok(migration.includes("revoke all on function public.create_runeclash_player_for_auth_user() from public, anon, authenticated"));
});
