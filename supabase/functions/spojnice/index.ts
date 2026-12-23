import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const headers = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
  "content-type": "application/json"
};
const json = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers });

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return json(405, { error: "method_not_allowed" });
  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("authorization");
  if (!url || !anon || !service) return json(500, { error: "server_not_configured" });
  if (!authorization?.startsWith("Bearer ")) return json(401, { error: "unauthorized" });

  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return json(400, { error: "invalid_request" });
    body = parsed as Record<string, unknown>;
  } catch { return json(400, { error: "invalid_json" }); }

  const allowed = new Set(["action", "matchId", "roundId", "idempotencyKey", "leftIndex", "rightIndex"]);
  if (Object.keys(body).some(k => !allowed.has(k))) return json(400, { error: "unexpected_fields" });
  if (!["start", "state", "submit"].includes(String(body.action))) return json(400, { error: "invalid_action" });
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  if (typeof body.matchId !== "string" || !uuid.test(body.matchId) ||
      typeof body.roundId !== "string" || !uuid.test(body.roundId)) return json(400, { error: "invalid_ids" });
  if (body.action === "submit") {
    if (typeof body.idempotencyKey !== "string" || !uuid.test(body.idempotencyKey) ||
        !Number.isInteger(body.leftIndex) || !Number.isInteger(body.rightIndex) ||
        Number(body.leftIndex) < 0 || Number(body.leftIndex) > 7 ||
        Number(body.rightIndex) < 0 || Number(body.rightIndex) > 7) return json(400, { error: "invalid_move" });
  }

  const auth = createClient(url, anon, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: userData, error: authError } = await auth.auth.getUser(authorization.slice(7));
  if (authError || !userData.user) return json(401, { error: "unauthorized" });
  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });
  const playerId = userData.user.id;
  const { data: membership, error: membershipError } = await admin
    .from("matches").select("id")
    .eq("id", body.matchId)
    .or(`player_a.eq.${playerId},player_b.eq.${playerId}`)
    .maybeSingle();
  if (membershipError || !membership) return json(404, { error: "match_not_found" });

  const result = body.action === "start"
    ? await admin.rpc("spojnice_start_round", { p_match_id: body.matchId, p_round_id: body.roundId })
    : body.action === "state"
      ? await admin.rpc("spojnice_get_state", { p_match_id: body.matchId, p_round_id: body.roundId, p_player_id: playerId })
      : await admin.rpc("spojnice_submit_pair", {
          p_match_id: body.matchId, p_round_id: body.roundId, p_player_id: playerId,
          p_idempotency_key: body.idempotencyKey, p_left_index: body.leftIndex, p_right_index: body.rightIndex
        });
  if (result.error) {
    const message = result.error.message ?? "";
    const known = ["match_not_found", "round_not_active", "round_not_found", "spojnice_not_started",
      "spojnice_task_unavailable", "spojnice_task_invalid", "spojnice_task_duplicate_terms",
      "left_item_already_used", "right_item_already_matched", "deadline_passed", "attempts_locked"];
    const code = known.find(x => message.includes(x));
    return json(code ? 409 : 500, { error: code ?? "spojnice_unavailable" });
  }
  return json(200, result.data as Record<string, unknown>);
});
