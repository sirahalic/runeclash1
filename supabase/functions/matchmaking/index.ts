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

  const allowed = new Set(["action", "arenaScope", "matchId"]);
  if (Object.keys(body).some((key) => !allowed.has(key))) return json(400, { error: "unexpected_fields" });
  const action = body.action;
  if (action !== "join" && action !== "leave" && action !== "state") return json(400, { error: "invalid_action" });
  if (action === "state" && (typeof body.matchId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.matchId))) return json(400, { error: "invalid_match_id" });
  if (action === "join" && body.arenaScope !== "local" && body.arenaScope !== "global") {
    return json(400, { error: "invalid_arena_scope" });
  }

  const auth = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } }
  });
  const { data: authData, error: authError } = await auth.auth.getUser(authorization.slice(7));
  if (authError || !authData.user) return json(401, { error: "unauthorized" });

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
  const rpc = action === "join"
    ? await admin.rpc("join_matchmaking_queue", {
        p_player_id: authData.user.id,
        p_arena_scope: body.arenaScope
      })
    : action === "leave"
      ? await admin.rpc("leave_matchmaking_queue", {
          p_player_id: authData.user.id
        })
      : await (async () => {
          const heartbeat = await admin.rpc("match_heartbeat", {
            p_match_id: body.matchId,
            p_player_id: authData.user.id
          });
          if (heartbeat.error) return heartbeat;
          if ((heartbeat.data as Record<string, unknown>)?.status === "queued") {
            const activation = await admin.rpc("activate_match_if_ready", { p_match_id: body.matchId });
            if (activation.error) return activation;
            const activationState = activation.data as Record<string, unknown>;
            if (activationState.status !== "active") return { data: { ...activationState, matchId: body.matchId }, error: null };
            const presence = await admin.rpc("ensure_match_presence", {
              p_match_id: body.matchId,
              p_player_id: authData.user.id
            });
            if (presence.error) return presence;
          }
          return await admin.rpc("advance_match_round", {
            p_match_id: body.matchId,
            p_player_id: authData.user.id
          });
        })();

  if (rpc.error) {
    const message = rpc.error.message ?? "";
    if (message.includes("match_not_found")) return json(404, { error: "match_not_found" });
    if (message.includes("player_profile_missing")) return json(409, { error: "player_profile_missing" });
    if (message.includes("country_required_for_local_queue")) return json(409, { error: "country_required_for_local_queue" });
    if (message.includes("invalid_arena_scope")) return json(400, { error: "invalid_arena_scope" });
    return json(500, { error: "matchmaking_unavailable" });
  }

  const result = rpc.data as Record<string, unknown>;
  if (action === "state" && result.status === "tie_break") {
    const tieBreak = await admin.rpc("get_match_tiebreak_state", {
      p_match_id: body.matchId,
      p_player_id: authData.user.id
    });
    if (tieBreak.error) return json(500, { error: "tiebreak_state_unavailable" });
    return json(200, tieBreak.data as Record<string, unknown>);
  }
  if (action === "join" && (result.status === "paired" || result.status === "matched") && typeof result.matchId === "string") {
    const activation = await admin.rpc("activate_match_if_ready", { p_match_id: result.matchId });
    if (activation.error) return json(500, { error: "match_activation_unavailable" });
    const state = activation.data as Record<string, unknown>;
    if (state.status === "active") {
      const presence = await admin.rpc("ensure_match_presence", {
        p_match_id: result.matchId,
        p_player_id: authData.user.id
      });
      if (presence.error) return json(500, { error: "match_presence_unavailable" });
    }
    return json(200, {
      ...result,
      matchStatus: state.status,
      currentRoundId: state.currentRoundId ?? null,
      currentRoundType: state.currentRoundType ?? null,
      deadlineAt: state.deadlineAt ?? null
    });
  }
  return json(200, result);
});
