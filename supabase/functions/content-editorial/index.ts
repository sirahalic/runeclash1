import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const cors = {
  "access-control-allow-origin": "*",
  "access-control-allow-headers": "authorization, apikey, content-type, x-client-info",
  "access-control-allow-methods": "POST, OPTIONS",
  "content-type": "application/json"
};
const reply = (status: number, body: Record<string, unknown>) =>
  new Response(JSON.stringify(body), { status, headers: cors });
const text = (value: unknown, max = 2000) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return reply(405, { error: "method_not_allowed" });

  const url = Deno.env.get("SUPABASE_URL");
  const anon = Deno.env.get("SUPABASE_ANON_KEY");
  const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const auth = req.headers.get("authorization");
  if (!url || !anon || !service || !auth?.startsWith("Bearer ")) {
    return reply(401, { error: "unauthorized" });
  }

  const userClient = createClient(url, anon, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: auth } }
  });
  const { data: { user }, error: userError } = await userClient.auth.getUser(auth.slice(7));
  if (userError || !user) return reply(401, { error: "unauthorized" });

  let body: Record<string, unknown>;
  try {
    const parsed = await req.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return reply(400, { error: "invalid_json" });
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return reply(400, { error: "invalid_json" });
  }

  const admin = createClient(url, service, { auth: { persistSession: false, autoRefreshToken: false } });

  if (body.action === "report") {
    if (typeof body.taskId !== "string" || !uuid.test(body.taskId) ||
        typeof body.reportText !== "string" ||
        body.reportText.trim().length < 5 || body.reportText.trim().length > 2000) {
      return reply(400, { error: "invalid_report" });
    }
    const { error } = await admin.from("content_error_reports").insert({
      task_id: body.taskId,
      reporter_id: user.id,
      report_text: body.reportText.trim()
    });
    if (error) return reply(400, { error: "report_failed", detail: error.message });
    return reply(200, { success: true });
  }

  if (user.app_metadata?.role !== "admin") return reply(403, { error: "admin_required" });

  if (body.action === "list") {
    const status = typeof body.status === "string" ? body.status : "predlog";
    if (!["predlog", "provereno", "odobreno", "odbijeno"].includes(status)) {
      return reply(400, { error: "invalid_status" });
    }
    const { data, error } = await admin.from("tasks")
      .select("id,round_type,category,difficulty,payload,source_name,source_url,source_ref,source_license,verified_at,editorial_status,status_reason,generator_version,generator_params,task_translations(locale,prompt,options,answer_index,extra)")
      .eq("editorial_status", status).order("created_at", { ascending: true }).limit(100);
    if (error) return reply(400, { error: "list_failed", detail: error.message });
    return reply(200, { tasks: data ?? [] });
  }

  if (body.action === "review") {
    if (typeof body.taskId !== "string" || !uuid.test(body.taskId) ||
        !["odobreno", "odbijeno", "provereno"].includes(String(body.status))) {
      return reply(400, { error: "invalid_review" });
    }

    const status = String(body.status);
    const reason = text(body.reason, 2000);
    const { data: task, error: readError } = await admin.from("tasks")
      .select("id,round_type,source_name,source_url,source_ref,source_license,verified_at,generator_version,generator_params,payload")
      .eq("id", body.taskId).maybeSingle();
    if (readError || !task) return reply(404, { error: "task_not_found" });

    const metadata: Record<string, unknown> = {};
    if (typeof body.sourceName === "string") metadata.source_name = text(body.sourceName, 300) || null;
    if (typeof body.sourceUrl === "string") {
      const sourceUrl = text(body.sourceUrl, 2000);
      if (sourceUrl && !/^https:\/\//i.test(sourceUrl)) {
        return reply(400, { error: "source_url_must_be_https" });
      }
      metadata.source_url = sourceUrl || null;
    }
    if (typeof body.sourceRef === "string") metadata.source_ref = text(body.sourceRef, 500) || null;
    if (typeof body.sourceLicense === "string") metadata.source_license = text(body.sourceLicense, 300) || null;
    if (typeof body.generatorVersion === "string") metadata.generator_version = text(body.generatorVersion, 100) || null;
    if (typeof body.verifiedAt === "string") {
      const date = text(body.verifiedAt, 30);
      if (date && !/^\d{4}-\d{2}-\d{2}$/.test(date)) return reply(400, { error: "invalid_verified_date" });
      const parsed = date ? new Date(date + "T12:00:00.000Z") : null;
      if (parsed && Number.isNaN(parsed.getTime())) return reply(400, { error: "invalid_verified_date" });
      metadata.verified_at = parsed?.toISOString() ?? null;
    }

    const merged = {
      source_name: metadata.source_name ?? task.source_name,
      source_url: metadata.source_url ?? task.source_url,
      source_license: metadata.source_license ?? task.source_license,
      verified_at: metadata.verified_at ?? task.verified_at,
      generator_version: metadata.generator_version ?? task.generator_version
    };

    if (status === "odobreno") {
      const algorithmic = ["kombinacije", "memorystrike"].includes(task.round_type);
      const provenanceMissing = algorithmic
        ? !merged.generator_version
        : (!merged.source_name || !merged.source_license || !merged.verified_at);
      const urlMissing = !algorithmic && task.round_type !== "asocijacije" &&
        !/^https:\/\//i.test(String(merged.source_url ?? ""));
      if (provenanceMissing || urlMissing) {
        return reply(422, {
          error: "approval_blocked_missing_provenance",
          detail: "Nedostaje potvrđen izvor, licenca, datum provere ili verzija generatora."
        });
      }
    }

    const update = {
      ...metadata,
      editorial_status: status,
      active: status === "odobreno",
      status_reason: reason || null,
      reviewed_by: user.id,
      reviewed_at: new Date().toISOString()
    };
    const { data, error } = await admin.from("tasks").update(update)
      .eq("id", body.taskId).select("id,editorial_status,active").maybeSingle();
    if (error || !data) {
      return reply(400, { error: "review_failed", detail: error?.message ?? "Task not found" });
    }
    return reply(200, { task: data });
  }

  if (body.action === "reports") {
    const { data, error } = await admin.from("content_error_reports")
      .select("id,task_id,report_text,status,created_at,reporter_id")
      .eq("status", "open").order("created_at", { ascending: true }).limit(100);
    if (error) return reply(400, { error: "reports_failed", detail: error.message });
    return reply(200, { reports: data ?? [] });
  }

  return reply(400, { error: "unknown_action" });
});
