import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(new URL("../../supabase/migrations/202612230007_guest_player_profiles.sql", import.meta.url), "utf8");

test("new Supabase auth users receive a minimal RuneClash player profile", () => {
  assert.match(migration, /after insert on auth\\.users/i);
  assert.match(migration, /security definer/i);
  assert.match(migration, /on conflict \\(id\\) do nothing/i);
  assert.match(migration, /Igrač-/);
  assert.match(migration, /where p\\.id is null/i);
});

test("player profile trigger function is not callable by client roles", () => {
  assert.match(migration, /revoke all on function public\\.create_runeclash_player_for_auth_user\\(\\) from public, anon, authenticated/i);
});
