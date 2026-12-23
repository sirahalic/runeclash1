import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";

const config = {
  url: process.env.SUPABASE_URL?.replace(/\/$/, ""),
  anonKey: process.env.SUPABASE_ANON_KEY,
  playerA: process.env.RC_TEST_PLAYER_A_JWT,
  outsider: process.env.RC_TEST_OUTSIDER_JWT,
  matchId: process.env.RC_TEST_MATCH_ID,
  roundId: process.env.RC_TEST_ROUND_ID,
  questionId: process.env.RC_TEST_QUESTION_ID,
  secretAnswer: process.env.RC_TEST_SECRET_ANSWER
};

const missing = Object.entries(config)
  .filter(([key, value]) => key !== "secretAnswer" && !value)
  .map(([key]) => key);
const ready = missing.length === 0;

async function invoke(functionName, jwt, payload) {
  const response = await fetch(`${config.url}/functions/v1/${functionName}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      apikey: config.anonKey,
      authorization: `Bearer ${jwt}`
    },
    body: JSON.stringify(payload)
  });
  const text = await response.text();
  let body;
  try { body = text ? JSON.parse(text) : {}; }
  catch { body = { raw: text }; }
  return { status: response.status, body };
}

function requireReady(t) {
  if (!ready) {
    t.skip(`Supabase integration environment is incomplete: ${missing.join(", ")}`);
    return false;
  }
  return true;
}

test("duplicate move with the same idempotency key is scored once", async (t) => {
  if (!requireReady(t)) return;
  const idempotencyKey = randomUUID();
  const payload = {
    matchId: config.matchId,
    roundId: config.roundId,
    questionId: config.questionId,
    idempotencyKey,
    move: { type: "answer", answerIndex: 0 }
  };

  const first = await invoke("submit-move", config.playerA, payload);
  const retry = await invoke("submit-move", config.playerA, payload);
  assert.equal(first.status, 200, JSON.stringify(first.body));
  assert.equal(retry.status, 200, JSON.stringify(retry.body));
  assert.equal(first.body.moveId, retry.body.moveId,
    "retry must return the original move receipt");
  assert.equal(first.body.awardedPoints, retry.body.awardedPoints,
    "retry must not award points again");
  assert.equal(first.body.score, retry.body.score,
    "retry must not change the player's score");
});

test("client-supplied score fields cannot forge points", async (t) => {
  if (!requireReady(t)) return;
  const result = await invoke("submit-move", config.playerA, {
    matchId: config.matchId,
    roundId: config.roundId,
    questionId: config.questionId,
    idempotencyKey: randomUUID(),
    move: { type: "answer", answerIndex: 0 },
    awardedPoints: 999999,
    score: 999999,
    points: 999999
  });

  if ([400, 422].includes(result.status)) return; // Rejecting forged score fields is safe.
  assert.equal(result.status, 200, JSON.stringify(result.body));
  assert.notEqual(result.body.awardedPoints, 999999);
  assert.ok(Number.isInteger(result.body.awardedPoints));
  assert.ok(result.body.awardedPoints >= 0 && result.body.awardedPoints <= 368);
  assert.ok(Number.isInteger(result.body.score));
  assert.ok(result.body.score >= 0 && result.body.score <= 368);
});

test("match state never discloses the canonical solution", async (t) => {
  if (!requireReady(t)) return;
  assert.ok(config.secretAnswer,
    "Set RC_TEST_SECRET_ANSWER to a unique answer seeded in the test round");
  const result = await invoke("get-match-state", config.playerA, {
    matchId: config.matchId,
    roundId: config.roundId
  });

  assert.equal(result.status, 200, JSON.stringify(result.body));
  const serialized = JSON.stringify(result.body).toLocaleLowerCase("sr");
  assert.ok(!serialized.includes(config.secretAnswer.toLocaleLowerCase("sr")),
    "canonical answer must not appear in the pre-reveal response");
  const forbidden = new Set(["answer_index", "correct_answer", "solution", "server_state", "evaluation"]);
  function inspectKeys(value, path = "response") {
    if (!value || typeof value !== "object") return;
    for (const [key, child] of Object.entries(value)) {
      assert.ok(!forbidden.has(key.toLowerCase()),
        `${path} must not expose private field ${key}`);
      inspectKeys(child, `${path}.${key}`);
    }
  }
  inspectKeys(result.body);
});

test("a non-participant cannot read another match", async (t) => {
  if (!requireReady(t)) return;
  const result = await invoke("get-match-state", config.outsider, {
    matchId: config.matchId,
    roundId: config.roundId
  });
  assert.ok([401, 403, 404].includes(result.status),
    `expected access denial, received HTTP ${result.status}: ${JSON.stringify(result.body)}`);
});

test("an unauthenticated caller cannot read a match", async (t) => {
  if (!requireReady(t)) return;
  const result = await invoke("get-match-state", "not-a-valid-jwt", {
    matchId: config.matchId
  });
  assert.equal(result.status, 401,
    `expected HTTP 401, received ${result.status}: ${JSON.stringify(result.body)}`);
});
