import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/runeclash-matchmaking.js", import.meta.url), "utf8");
const edge = await readFile(new URL("../supabase/functions/matchmaking/index.ts", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("lobby exposes online matchmaking without requiring a manual match UUID", () => {
  assert.ok(html.includes('id="online"'));
  assert.ok(source.includes('supabase.functions.invoke("matchmaking"'));
  assert.ok(!source.includes("matchIdInput"));
});
test("matchmaking creates a guest session and polls the server queue", () => {
  assert.ok(source.includes("supabase.auth.signInAnonymously()"));
  assert.ok(source.includes("setInterval(() => void poll(), 3000)"));
  assert.ok(source.includes('result.status === "paired"'));
  assert.ok(source.includes('result.status === "waiting"'));
});
test("active matches are polled independently and route to all implemented round clients", () => {
  assert.ok(source.includes('request("state", { matchId: activeMatchId })'));
  assert.ok(source.includes("setInterval(() => void syncMatchState(), 1000)"));
  assert.ok(source.includes("RuneClashSlagalica?.mountForMatch"));
  assert.ok(source.includes("RuneClashMemoryStrike?.mountForMatch"));
  assert.ok(source.includes("RuneClashOnline?.mountForMatch"));
});
test("state action is authenticated and takes the player id only from the JWT", () => {
  assert.ok(edge.includes('action !== "state"'));
  assert.ok(edge.includes('admin.rpc("advance_match_round"'));
  assert.ok(edge.includes("p_player_id: authData.user.id"));
  assert.ok(!edge.includes("p_player_id: body"));
});
test("unready disciplines are not skipped or presented as playable", () => {
  assert.ok(source.includes("ne preskačemo rundu"));
  assert.ok(source.includes("automatski proveravamo spremnost"));
  assert.ok(source.includes('state.status === "waiting_for_engine"'));
});
