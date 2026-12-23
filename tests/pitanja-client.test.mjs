import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const client = await readFile(new URL("../src/runeclash-online.js", import.meta.url), "utf8");
const html = await readFile(new URL("../index.html", import.meta.url), "utf8");

test("Pitanja screen uses Supabase Edge Functions, not local answer keys", () => {
  assert.match(client, /functions\.invoke\("get-match-state"/);
  assert.match(client, /functions\.invoke\("submit-move"/);
  assert.doesNotMatch(client, /answer_index|correctIndex/);
  assert.match(client, /crypto\.randomUUID\(\)/);
});

test("Pitanja UI locks choices and uses server deadline", () => {
  assert.match(client, /task\.hasAnswered/);
  assert.match(client, /Date\.parse\(current\.deadlineAt\)/);
  assert.match(client, /b\.disabled = true/);
  assert.match(client, /idempotencyKey/);
});

test("legacy local 11-question quiz is replaced with online client", () => {
  assert.match(html, /RuneClashOnline\.mount/);
  assert.doesNotMatch(html, /11 pitanja završeno/);
});


test("Pitanja shows server-confirmed answer feedback and refreshes answer locks", () => {
  assert.match(client, /button\.classList\.add\(data\?\.correct \? "correct" : "wrong"\)/);
  assert.match(client, /setAnswerControlsLocked\(task\.hasAnswered \|\| expired \|\| busy\)/);
  assert.match(client, /roundScores/);
});
