import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
  "content-type": "application/json"
};

function json(status: number, body: Record<string, unknown>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("authorization");
  if (!url || !anonKey || !serviceKey) return json(500, { error: "server_not_configured" });
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "unauthorized" });

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json(400, { error: "invalid_request" });
    body = parsed as Record<string, unknown>;
  } catch {
    return json(400, { error: "invalid_json" });
  }

  const allowedKeys = new Set(["matchId", "roundId", "questionId", "idempotencyKey", "locale", "move"]);
  if (Object.keys(body).some((key) => !allowedKeys.has(key))) {
    return json(400, { error: "unexpected_fields" });
  }
  if (![body.matchId, body.roundId, body.questionId, body.idempotencyKey].every(
    (value) => typeof value === "string" && uuid.test(value)
  )) return json(400, { error: "invalid_identifiers" });

  const locale = typeof body.locale === "string" && /^[a-z]{2}(-[A-Z]{2})?$/.test(body.locale)
    ? body.locale : "sr";
  if (!body.move || typeof body.move !== "object" || Array.isArray(body.move)) {
    return json(400, { error: "invalid_move" });
  }
  const move = body.move as Record<string, unknown>;
  if (Object.keys(move).length !== 2 || move.type !== "answer" ||
      !Number.isInteger(move.answerIndex) || (move.answerIndex as number) < 0 || (move.answerIndex as number) > 3) {
    return json(400, { error: "invalid_move" });
  }

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } }
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(authorization.slice(7));
  if (authError || !authData.user) return json(401, { error: "unauthorized" });

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const { data, error } = await admin.rpc("submit_question_answer", {
    p_match_id: body.matchId,
    p_round_id: body.roundId,
    p_question_id: body.questionId,
    p_player_id: authData.user.id,
    p_idempotency_key: body.idempotencyKey,
    p_answer_index: move.answerIndex,
    p_locale: locale
  });

  if (error) {
    const message = error.message ?? "";
    if (message.includes("match_not_found")) return json(404, { error: "match_not_found" });
    if (message.includes("question_deadline_passed")) return json(409, { error: "question_closed" });
    if (message.includes("round_not_active") || message.includes("question_not_found")) {
      return json(409, { error: "question_unavailable" });
    }
    if (message.includes("question_translation_unavailable")) return json(422, { error: "translation_unavailable" });
    if (message.includes("invalid_")) return json(400, { error: "invalid_move" });
    return json(500, { error: "move_submission_failed" });
  }

  return json(200, data as Record<string, unknown>);
});
