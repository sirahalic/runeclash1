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

  let body: { matchId?: unknown; locale?: unknown };
  try { body = await request.json(); }
  catch { return json(400, { error: "invalid_json" }); }

  if (typeof body.matchId !== "string" ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(body.matchId)) {
    return json(400, { error: "invalid_match_id" });
  }
  const locale = typeof body.locale === "string" && /^[a-z]{2}(-[A-Z]{2})?$/.test(body.locale)
    ? body.locale : "sr";

  const authClient = createClient(url, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } }
  });
  const { data: authData, error: authError } = await authClient.auth.getUser(authorization.slice(7));
  if (authError || !authData.user) return json(401, { error: "unauthorized" });
  const userId = authData.user.id;

  const admin = createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false }
  });

  const { data: match, error: matchError } = await admin
    .from("matches")
    .select("id,arena_scope,country_code,status,player_a,player_b,bot_opponent,scores,started_at,finished_at")
    .eq("id", body.matchId)
    .or(`player_a.eq.${userId},player_b.eq.${userId}`)
    .maybeSingle();

  if (matchError || !match) return json(404, { error: "match_not_found" });

  let { data: rounds, error: roundsError } = await admin
    .from("match_rounds")
    .select("id,round_index,round_type,task_id,status,started_at,deadline_at,finished_at")
    .eq("match_id", match.id)
    .order("round_index", { ascending: true });

  if (roundsError || !rounds) return json(500, { error: "match_state_unavailable" });

  let activeRound = rounds.find((round) => round.status === "active") ?? null;
  if (activeRound?.round_type === "pitanja") {
    const { error: advanceError } = await admin.rpc("advance_pitanja_question", {
      p_match_id: match.id,
      p_round_id: activeRound.id
    });
    if (advanceError) return json(500, { error: "round_advance_unavailable" });

    const refreshed = await admin
      .from("match_rounds")
      .select("id,round_index,round_type,task_id,status,started_at,deadline_at,finished_at")
      .eq("match_id", match.id)
      .order("round_index", { ascending: true });
    if (refreshed.error || !refreshed.data) return json(500, { error: "match_state_unavailable" });
    rounds = refreshed.data;
    activeRound = rounds.find((round) => round.status === "active") ?? null;
  }

  let roundScores: Record<string, number> = {};
  const pitanjaRound = rounds.find((round) => round.round_type === "pitanja");
  if (pitanjaRound) {
    const { data: scoreRows, error: scoreError } = await admin
      .from("match_round_player_scores")
      .select("player_id,score")
      .eq("round_id", pitanjaRound.id);
    if (scoreError) return json(500, { error: "scores_unavailable" });
    for (const row of scoreRows ?? []) roundScores[row.player_id] = row.score;
  }

  let task: Record<string, unknown> | null = null;
  if (activeRound?.round_type === "pitanja") {
    const { data: question, error: questionError } = await admin
      .from("round_questions")
      .select("id,question_index,task_id,started_at,deadline_at")
      .eq("round_id", activeRound.id)
      .eq("status", "active")
      .maybeSingle();

    if (questionError) return json(500, { error: "question_unavailable" });
    if (question) {
      const [{ data: translation, error: translationError }, { data: previousMove, error: moveError }] = await Promise.all([
        admin.from("task_translations").select("prompt,options")
          .eq("task_id", question.task_id).eq("locale", locale).maybeSingle(),
        admin.from("match_moves").select("id")
          .eq("question_id", question.id).eq("player_id", userId).maybeSingle()
      ]);
      if (translationError || moveError) return json(500, { error: "question_unavailable" });
      if (translation) {
        task = {
          id: question.id,
          index: question.question_index,
          prompt: translation.prompt,
          options: translation.options,
          startedAt: question.started_at,
          deadlineAt: question.deadline_at,
          hasAnswered: Boolean(previousMove)
        };
      }
    }
  } else if (activeRound?.task_id) {
    const { data: translation } = await admin
      .from("task_translations")
      .select("prompt,options")
      .eq("task_id", activeRound.task_id)
      .eq("locale", locale)
      .maybeSingle();
    if (translation) task = { prompt: translation.prompt, options: translation.options };
  }

  return json(200, {
    match: {
      id: match.id,
      arenaScope: match.arena_scope,
      countryCode: match.country_code,
      status: match.status,
      playerA: match.player_a,
      playerB: match.player_b,
      botOpponent: match.bot_opponent,
      scores: match.scores,
      startedAt: match.started_at,
      finishedAt: match.finished_at
    },
    rounds: rounds.map((round) => ({
      id: round.id,
      index: round.round_index,
      type: round.round_type,
      status: round.status,
      startedAt: round.started_at,
      deadlineAt: round.deadline_at,
      finishedAt: round.finished_at
    })),
    currentTask: task,
    roundScores
  });
});
