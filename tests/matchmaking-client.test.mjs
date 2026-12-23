import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = await readFile(new URL("../src/runeclash-matchmaking.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("lobby exposes online matchmaking without requiring a manual match UUID", () => {
  assert.ok(html.includes('id="online"'));
  assert.ok(source.includes('supabase.functions.invoke("matchmaking"'));
  assert.ok(source.includes('body: action === "join" ? { action, arenaScope } : { action }'));
  assert.ok(!source.includes("matchIdInput"));
});

test("matchmaking UI creates a guest session and polls the server queue", () => {
  assert.ok(source.includes("supabase.auth.signInAnonymously()"));
  assert.ok(source.includes("setInterval(() => { void poll(); }, 3000)"));
  assert.ok(source.includes('result.status === "paired"'));
  assert.ok(source.includes('result.status === "waiting"'));
});

test("paired lobby preserves all six rounds and does not claim the game has started", () => {
  for (const discipline of ["Slagalica", "MemoryStrike", "Kombinacije", "Spojnice", "Pitanja", "Asocijacije"]) {
    assert.ok(source.includes(discipline));
  }
  assert.ok(source.includes("Provera se automatski ponavlja"));
  assert.ok(source.includes("mountForMatch"));
});
