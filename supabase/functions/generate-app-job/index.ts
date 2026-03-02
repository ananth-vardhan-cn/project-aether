// Supabase Edge Function: async generation job orchestration
// Deploy with: npx supabase functions deploy generate-app-job --no-verify-jwt

import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.89.0";

const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://localhost:3000",
  "http://127.0.0.1:5173",
];

const MAX_JOB_ATTEMPTS = 3;
const RUNNING_JOB_STALE_MS = (() => {
  const raw = Number(Deno.env.get("AETHER_GENERATION_JOB_STALE_MS") || "");
  if (Number.isFinite(raw) && raw > 0) {
    return Math.min(Math.max(Math.round(raw), 60_000), 60 * 60_000);
  }
  // Generations can take minutes (especially large prompts/models). Stale detection should
  // only re-dispatch genuinely stuck jobs.
  return 15 * 60_000;
})();

const JOB_HEARTBEAT_MS = (() => {
  const raw = Number(Deno.env.get("AETHER_GENERATION_JOB_HEARTBEAT_MS") || "");
  if (Number.isFinite(raw) && raw > 0) {
    return Math.min(Math.max(Math.round(raw), 5_000), 60_000);
  }
  return 20_000;
})();

function normalizeOrigin(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    const protocol = parsed.protocol.toLowerCase();
    const hostname = parsed.hostname.toLowerCase();
    const port = parsed.port ? `:${parsed.port}` : "";
    return `${protocol}//${hostname}${port}`;
  } catch {
    return null;
  }
}

function isLocalHostname(hostname: string) {
  const normalized = String(hostname || "").trim().toLowerCase();
  if (!normalized) return false;
  return (
    normalized === "localhost"
    || normalized === "127.0.0.1"
    || normalized === "0.0.0.0"
    || normalized.endsWith(".localhost")
  );
}

function hasConfiguredOrigins(): boolean {
  const raw = String(
    Deno.env.get("AETHER_ALLOWED_ORIGINS")
    || Deno.env.get("CORS_ALLOWED_ORIGINS")
    || "",
  ).trim();
  return Boolean(raw);
}

function getAllowedOrigins(): string[] {
  const configured = String(
    Deno.env.get("AETHER_ALLOWED_ORIGINS")
    || Deno.env.get("CORS_ALLOWED_ORIGINS")
    || "",
  )
    .split(",")
    .map((entry) => normalizeOrigin(entry.trim()))
    .filter((value): value is string => Boolean(value));

  const merged = [...DEFAULT_ALLOWED_ORIGINS, ...configured]
    .map((entry) => normalizeOrigin(entry) || "")
    .filter(Boolean);

  return Array.from(new Set(merged));
}

const ALLOWED_ORIGINS = getAllowedOrigins();
const HAS_CONFIGURED_ORIGINS = hasConfiguredOrigins();

function isLocalDevOrigin(normalizedOrigin: string | null) {
  if (!normalizedOrigin) return false;
  try {
    const parsed = new URL(normalizedOrigin);
    return parsed.protocol.toLowerCase() === "http:" && isLocalHostname(parsed.hostname);
  } catch {
    return false;
  }
}

function buildAllowedHeaders(requestedHeadersRaw: string | null): string {
  const baseline = ["authorization", "x-client-info", "apikey", "content-type"];
  const requested = String(requestedHeadersRaw || "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter(Boolean);
  return Array.from(new Set([...baseline, ...requested])).join(", ");
}

function getCorsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin");
  const normalizedOrigin = normalizeOrigin(origin);
  const fallbackOrigin = DEFAULT_ALLOWED_ORIGINS[0];
  const allowedOrigin = (() => {
    if (!normalizedOrigin) return "*";
    if (!HAS_CONFIGURED_ORIGINS) return normalizedOrigin;
    if (ALLOWED_ORIGINS.includes(normalizedOrigin) || isLocalDevOrigin(normalizedOrigin)) {
      return normalizedOrigin;
    }
    return fallbackOrigin;
  })();
  const requestedHeaders = req.headers.get("Access-Control-Request-Headers");
  return {
    "Access-Control-Allow-Origin": allowedOrigin,
    "Access-Control-Allow-Headers": buildAllowedHeaders(requestedHeaders),
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Credentials": allowedOrigin === "*" ? "false" : "true",
    "Vary": "Origin",
  };
}

type AIProvider = "gemini";

type CredentialMode = "auto" | "hosted" | "byok";

type ChatAttachment = {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  kind: "image" | "file";
};

type GenerateAppRequest = {
  prompt: string;
  currentFiles?: Array<{ name: string; content: string; type: string }>;
  sessionId?: string;
  provider: AIProvider;
  modelId: string;
  dryRun?: boolean;
  bypassCache?: boolean;
  attachments?: ChatAttachment[];
  taskType?: "app_generation" | "seo_suggestions";
  credentialMode?: CredentialMode;
  quotaConsumed?: boolean;
};

type RequestBody =
  | { action: "start"; request: GenerateAppRequest }
  | { action: "status"; jobId: string }
  | { action: "cancel"; jobId: string };

type StartJobRpcSuccess = {
  ok: true;
  deduped?: boolean;
  plan_tier: string;
  max_concurrent: number;
  start_rate_per_minute: number;
  job: {
    id: string;
    status: string;
    provider: string | null;
    model_id: string;
    created_at: string;
    started_at: string | null;
  };
};

type StartJobRpcFailure = {
  ok: false;
  code: string;
  message: string;
  plan_tier?: string;
  max_concurrent?: number;
  start_rate_per_minute?: number;
  active_jobs?: number;
  starts_last_minute?: number;
};

type StartJobRpcResult = StartJobRpcSuccess | StartJobRpcFailure;

type GenerationJobRow = {
  id: string;
  user_id: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  provider: string | null;
  model_id: string;
  request_payload: unknown;
  result_payload: unknown;
  error_message: string | null;
  retry_count: number;
  started_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
};

function jsonResponse(payload: unknown, status: number, headers: Record<string, string>) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      ...headers,
      "Content-Type": "application/json",
    },
  });
}

function getErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  try {
    return JSON.stringify(error);
  } catch {
    return String(error);
  }
}

function truncate(value: string, maxChars: number) {
  const text = String(value || "");
  if (text.length <= maxChars) return text;
  return `${text.slice(0, maxChars)}…`;
}

function sanitizeUpstreamError(value: string) {
  let text = String(value || "");

  // Avoid leaking auth material if it ever shows up in upstream messages/logs.
  text = text.replace(/Bearer\s+[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+/gi, "Bearer [REDACTED]");
  text = text.replace(/\b(ya29\.[A-Za-z0-9\-_]+)\b/g, "[REDACTED_OAUTH_TOKEN]");
  text = text.replace(/\bAIza[0-9A-Za-z\-_]{20,}\b/g, "AIza[REDACTED]");
  text = text.replace(/\bsk-[A-Za-z0-9]{10,}\b/g, "sk-[REDACTED]");

  // Collapse excessive whitespace/newlines for UI safety.
  text = text.replace(/\s+/g, " ").trim();

  return truncate(text, 500);
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getRetryDelayMs(attempt: number) {
  const base = Math.min(8000, 1200 * Math.pow(2, Math.max(0, attempt - 1)));
  return Math.round(base + (Math.random() * 250));
}

function startJobHeartbeat(
  supabase: ReturnType<typeof createClient>,
  jobId: string,
  userId: string,
) {
  let stopped = false;

  const tick = async () => {
    if (stopped) return;
    try {
      // Bump updated_at while the job is running so stale detection doesn't re-dispatch.
      await supabase
        .from("generation_jobs")
        .update({ updated_at: new Date().toISOString() })
        .eq("id", jobId)
        .eq("user_id", userId)
        .eq("status", "running");
    } catch {
      // Best-effort heartbeat; ignore transient DB issues.
    }
  };

  const timer = setInterval(() => {
    void tick();
  }, JOB_HEARTBEAT_MS);

  return () => {
    stopped = true;
    try {
      clearInterval(timer);
    } catch {
      // ignore
    }
  };
}

function parseGenerateRequest(value: unknown): GenerateAppRequest | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const prompt = String(row.prompt || "").trim();
  const provider = String(row.provider || "").trim() as AIProvider;
  const modelId = String(row.modelId || "").trim();
  if (!prompt || !modelId) return null;
  if (provider !== "gemini") return null;
  const dryRun = Boolean(row.dryRun);

  const currentFiles = Array.isArray(row.currentFiles)
    ? row.currentFiles
      .filter((entry) => entry && typeof entry === "object")
      .map((entry) => {
        const candidate = entry as Record<string, unknown>;
        return {
          name: String(candidate.name || ""),
          content: String(candidate.content || ""),
          type: String(candidate.type || "other"),
        };
      })
      .filter((file) => file.name.trim().length > 0)
    : [];

  const attachments = Array.isArray(row.attachments)
    ? row.attachments
      .filter((entry) => entry && typeof entry === "object")
      .map((entry) => {
        const candidate = entry as Record<string, unknown>;
        return {
          id: String(candidate.id || ""),
          name: String(candidate.name || ""),
          mimeType: String(candidate.mimeType || ""),
          size: Number(candidate.size || 0),
          url: String(candidate.url || ""),
          kind: String(candidate.kind || "file") as "image" | "file",
        };
      })
    : [];

  const sessionId = String(row.sessionId || "").trim();
  const taskType = String(row.taskType || "app_generation").trim() as "app_generation" | "seo_suggestions";
  const credentialModeRaw = String(row.credentialMode || "").trim().toLowerCase();
  const credentialMode = (credentialModeRaw === "auto" || credentialModeRaw === "hosted" || credentialModeRaw === "byok")
    ? (credentialModeRaw as CredentialMode)
    : undefined;

  return {
    prompt,
    provider,
    modelId,
    dryRun,
    currentFiles,
    attachments,
    sessionId: sessionId || undefined,
    bypassCache: Boolean(row.bypassCache),
    taskType,
    credentialMode,
  };
}

function isRetryableFailure(statusCode: number | null, message: string, code?: string | null) {
  const normalizedCode = String(code || "").trim().toUpperCase();
  if (
    normalizedCode === "GENERATION_QUOTA_EXCEEDED"
    || normalizedCode === "MODEL_NOT_ALLOWED"
    || normalizedCode === "PROVIDER_NOT_ALLOWED"
    || normalizedCode === "API_KEY_MISSING"
    || normalizedCode === "AUTH_REQUIRED"
    || normalizedCode === "INVALID_API_KEY"
  ) {
    return false;
  }
  const normalized = String(message || "").toLowerCase();
  if (
    normalized.includes("generation_quota_exceeded")
    || normalized.includes("monthly_limit_reached")
    || normalized.includes("daily_limit_reached")
    || normalized.includes("monthly prompt limit")
    || normalized.includes("daily prompt limit")
  ) {
    return false;
  }
  if (statusCode != null && [429, 500, 502, 503, 504].includes(statusCode)) return true;
  return (
    normalized.includes("bad gateway")
    || normalized.includes("gateway timeout")
    || normalized.includes("upstream")
    || normalized.includes("no response")
    || normalized.includes("timed out")
    || normalized.includes("timeout")
    || normalized.includes("rate limit")
    || normalized.includes("overloaded")
    || normalized.includes("failed to fetch")
  );
}

async function markJobFailed(
  supabase: ReturnType<typeof createClient>,
  jobId: string,
  message: string,
  retryCount: number,
) {
  await supabase
    .from("generation_jobs")
    .update({
      status: "failed",
      error_message: message,
      retry_count: retryCount,
      completed_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    // Don't overwrite explicit cancellation.
    .eq("status", "running");
}

async function markJobCompleted(
  supabase: ReturnType<typeof createClient>,
  jobId: string,
  output: unknown,
  retryCount: number,
) {
  await supabase
    .from("generation_jobs")
    .update({
      status: "completed",
      result_payload: output,
      error_message: null,
      retry_count: retryCount,
      completed_at: new Date().toISOString(),
    })
    .eq("id", jobId)
    // Don't overwrite explicit cancellation.
    .eq("status", "running");
}

async function processJob(
  supabaseUrl: string,
  serviceRoleKey: string,
  jobId: string,
  userId: string,
  request: GenerateAppRequest,
  token: string,
) {
  const supabase = createClient(supabaseUrl, serviceRoleKey);
  const anonKey = String(Deno.env.get("SUPABASE_ANON_KEY") || "");
  const cloudRunUrl = String(
    Deno.env.get("AETHER_CLOUDRUN_GENERATOR_URL")
    || Deno.env.get("AETHER_CLOUD_RUN_URL")
    || "",
  ).trim().replace(/\/+$/, "");
  const cloudRunToken = String(
    Deno.env.get("AETHER_CLOUDRUN_GENERATOR_TOKEN")
    || Deno.env.get("AETHER_WORKER_TOKEN")
    || "",
  ).trim();
  const { data: jobRow } = await supabase
    .from("generation_jobs")
    .select("id,status,retry_count")
    .eq("id", jobId)
    .eq("user_id", userId)
    .maybeSingle() as { data: Pick<GenerationJobRow, "id" | "status" | "retry_count"> | null };

  if (!jobRow) return;
  if (jobRow.status === "completed" || jobRow.status === "cancelled") return;

  let attempt = Math.max(0, Number(jobRow.retry_count || 0));

  await supabase
    .from("generation_jobs")
    .update({
      status: "running",
      error_message: null,
      started_at: new Date().toISOString(),
      completed_at: null,
    })
    .eq("id", jobId)
    .eq("user_id", userId)
    .in("status", ["pending", "running"]);

  const stopHeartbeat = startJobHeartbeat(supabase, jobId, userId);
  try {
    while (attempt < MAX_JOB_ATTEMPTS) {
      attempt += 1;
      try {
        const { data: statusRow } = await supabase
          .from("generation_jobs")
          .select("status")
          .eq("id", jobId)
          .eq("user_id", userId)
          .maybeSingle() as { data: Pick<GenerationJobRow, "status"> | null };
        if (statusRow?.status === "cancelled") return;

        const internalJobToken = String(Deno.env.get("AETHER_INTERNAL_JOB_TOKEN") || "");
        if (!internalJobToken) {
          throw new Error("Server misconfigured: missing AETHER_INTERNAL_JOB_TOKEN.");
        }

        const response = cloudRunUrl
          ? await fetch(`${cloudRunUrl}/generate`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              // Cloud Run is internal. We authenticate with a shared token.
              // Prefer a dedicated token if configured; otherwise fall back to internal job token.
              Authorization: `Bearer ${cloudRunToken || internalJobToken}`,
              "X-Aether-Job-Token": cloudRunToken || internalJobToken,
            },
            body: JSON.stringify({
              jobId,
              userId,
              request: { ...request, quotaConsumed: true },
            }),
          })
          : await fetch(`${supabaseUrl}/functions/v1/generate-app`, {
            method: "POST",
            headers: {
              // Supabase Edge Functions are fronted by the API gateway which expects `apikey`.
              // (The browser/supabase-js always includes it; internal fetches must as well.)
              ...(anonKey ? { apikey: anonKey } : {}),
              "Content-Type": "application/json",
              "X-Aether-Job-Token": internalJobToken,
              "X-Aether-User-Id": userId,
            },
            body: JSON.stringify({ ...request, quotaConsumed: true }),
          });

        const contentType = (response.headers.get("Content-Type") || "").toLowerCase();
        const parsedPayload = contentType.includes("application/json")
          ? await response.json().catch(() => null)
          : await response.text().catch(() => "");

        if (response.ok) {
          await markJobCompleted(supabase, jobId, parsedPayload, Math.max(0, attempt - 1));
          return;
        }

        const payloadObject = (typeof parsedPayload === "object" && parsedPayload)
          ? parsedPayload as Record<string, unknown>
          : null;
        const payloadCode = payloadObject && typeof payloadObject.code !== "undefined"
          ? String(payloadObject.code || "")
          : null;
        const message = (() => {
          if (typeof parsedPayload === "string") {
            const trimmed = parsedPayload.trim();
            return trimmed || "Generation failed";
          }
          if (payloadObject) {
            // Supabase gateway errors often use { message }, while our own handlers use { error }.
            const candidate =
              payloadObject.error
              ?? payloadObject.message
              ?? payloadObject.error_description
              ?? payloadObject.details
              ?? payloadObject.hint;
            const rendered = typeof candidate === "string" ? candidate.trim() : "";
            if (rendered) return rendered;
            try {
              const asJson = JSON.stringify(payloadObject);
              return asJson && asJson !== "{}" ? asJson : "Generation failed";
            } catch {
              return "Generation failed";
            }
          }
          return "Generation failed";
        })();
        const messageWithStatus = sanitizeUpstreamError(`HTTP ${response.status}: ${message}`);
        const retryable = isRetryableFailure(response.status, message, payloadCode);

        if (retryable && attempt < MAX_JOB_ATTEMPTS) {
          await supabase
            .from("generation_jobs")
            .update({
              status: "running",
              retry_count: attempt,
              error_message: `Attempt ${attempt} failed: ${messageWithStatus}`,
            })
            .eq("id", jobId)
            .eq("user_id", userId);
          await sleep(getRetryDelayMs(attempt));
          continue;
        }

        await markJobFailed(supabase, jobId, messageWithStatus, attempt);
        return;
      } catch (error: unknown) {
        const message = getErrorMessage(error);
        const retryable = isRetryableFailure(null, message, null);

        if (retryable && attempt < MAX_JOB_ATTEMPTS) {
          await supabase
            .from("generation_jobs")
            .update({
              status: "running",
              retry_count: attempt,
              error_message: `Attempt ${attempt} failed: ${message}`,
            })
            .eq("id", jobId)
            .eq("user_id", userId);
          await sleep(getRetryDelayMs(attempt));
          continue;
        }

        await markJobFailed(supabase, jobId, message, attempt);
        return;
      }
    }
  } finally {
    stopHeartbeat();
  }
}

function dispatchJobProcessing(args: {
  supabaseUrl: string;
  serviceRoleKey: string;
  jobId: string;
  userId: string;
  request: GenerateAppRequest;
  token: string;
}) {
  const backgroundPromise = processJob(
    args.supabaseUrl,
    args.serviceRoleKey,
    args.jobId,
    args.userId,
    args.request,
    args.token,
  ).catch((error: unknown) => {
    console.error("generate-app-job background processor failed:", error);
  });

  const edgeRuntime = (globalThis as { EdgeRuntime?: { waitUntil?: (promise: Promise<unknown>) => void } }).EdgeRuntime;
  if (edgeRuntime?.waitUntil) {
    edgeRuntime.waitUntil(backgroundPromise);
    return;
  }

  void backgroundPromise;
}

function isRunningJobStale(updatedAtRaw: string | null | undefined) {
  if (!updatedAtRaw) return true;
  const updatedAtMs = Date.parse(updatedAtRaw);
  if (!Number.isFinite(updatedAtMs)) return true;
  return Date.now() - updatedAtMs > RUNNING_JOB_STALE_MS;
}

serve(async (req) => {
  const corsHeaders = getCorsHeaders(req);

  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405, corsHeaders);
  }

  const authHeader = req.headers.get("Authorization") || "";
  const token = authHeader.replace(/^Bearer\s+/i, "").trim();
  if (!token) {
    return jsonResponse({ error: "Unauthorized", code: "AUTH_REQUIRED" }, 401, corsHeaders);
  }

  const supabaseUrl = Deno.env.get("SUPABASE_URL") || "";
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || "";
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: "Server is not configured." }, 500, corsHeaders);
  }

  const supabase = createClient(supabaseUrl, serviceRoleKey);

  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser(token);

  if (userError || !user) {
    return jsonResponse({ error: userError?.message || "Invalid user session", code: "AUTH_REQUIRED" }, 401, corsHeaders);
  }

  let body: RequestBody | null = null;
  try {
    body = (await req.json()) as RequestBody;
  } catch {
    return jsonResponse({ error: "Invalid JSON body." }, 400, corsHeaders);
  }

  if (!body || typeof body !== "object") {
    return jsonResponse({ error: "Invalid request body." }, 400, corsHeaders);
  }

  if (body.action === "status") {
    const jobId = String(body.jobId || "").trim();
    if (!jobId) {
      return jsonResponse({ error: "jobId is required for status action." }, 400, corsHeaders);
    }

    const { data: job, error: jobError } = await supabase
      .from("generation_jobs")
      .select("id,user_id,status,provider,model_id,request_payload,result_payload,error_message,retry_count,created_at,started_at,completed_at,updated_at")
      .eq("id", jobId)
      .eq("user_id", user.id)
      .maybeSingle() as { data: GenerationJobRow | null; error: { message?: string } | null };

    if (jobError) {
      return jsonResponse({ error: jobError.message || "Failed to load generation job." }, 500, corsHeaders);
    }

    if (!job) {
      return jsonResponse({ error: "Generation job not found." }, 404, corsHeaders);
    }

    let effectiveJob = job;

    if (job.status === "pending") {
      const queuedRequest = parseGenerateRequest(job.request_payload);
      if (queuedRequest) {
        const nowIso = new Date().toISOString();
        const { data: claimedJob } = await supabase
          .from("generation_jobs")
          .update({
            status: "running",
            started_at: nowIso,
            error_message: null,
          })
          .eq("id", job.id)
          .eq("user_id", user.id)
          .eq("status", "pending")
          .select("id,user_id,status,provider,model_id,request_payload,result_payload,error_message,retry_count,created_at,started_at,completed_at,updated_at")
          .maybeSingle() as { data: GenerationJobRow | null };

        if (claimedJob) {
          effectiveJob = claimedJob;
          dispatchJobProcessing({
            supabaseUrl,
            serviceRoleKey,
            jobId: claimedJob.id,
            userId: user.id,
            request: queuedRequest,
            token,
          });
        }
      }
    } else if (job.status === "running" && isRunningJobStale(job.updated_at)) {
      const queuedRequest = parseGenerateRequest(job.request_payload);
      if (!queuedRequest) {
        const nowIso = new Date().toISOString();
        const { data: failedJob } = await supabase
          .from("generation_jobs")
          .update({
            status: "failed",
            error_message: "Job request payload is invalid.",
            completed_at: nowIso,
          })
          .eq("id", job.id)
          .eq("user_id", user.id)
          .select("id,user_id,status,provider,model_id,request_payload,result_payload,error_message,retry_count,created_at,started_at,completed_at,updated_at")
          .maybeSingle() as { data: GenerationJobRow | null };
        if (failedJob) {
          effectiveJob = failedJob;
        }
      } else if (job.retry_count >= MAX_JOB_ATTEMPTS) {
        const nowIso = new Date().toISOString();
        const { data: failedJob } = await supabase
          .from("generation_jobs")
          .update({
            status: "failed",
            error_message: "Generation job exceeded retry budget after repeated worker stalls.",
            completed_at: nowIso,
          })
          .eq("id", job.id)
          .eq("user_id", user.id)
          .eq("status", "running")
          .select("id,user_id,status,provider,model_id,request_payload,result_payload,error_message,retry_count,created_at,started_at,completed_at,updated_at")
          .maybeSingle() as { data: GenerationJobRow | null };
        if (failedJob) {
          effectiveJob = failedJob;
        }
      } else {
        const nowIso = new Date().toISOString();
        const nextRetryCount = job.retry_count + 1;
        const { data: requeuedJob } = await supabase
          .from("generation_jobs")
          .update({
            status: "running",
            retry_count: nextRetryCount,
            started_at: nowIso,
            error_message: "Previous worker attempt stalled; re-dispatching job.",
          })
          .eq("id", job.id)
          .eq("user_id", user.id)
          .eq("status", "running")
          .select("id,user_id,status,provider,model_id,request_payload,result_payload,error_message,retry_count,created_at,started_at,completed_at,updated_at")
          .maybeSingle() as { data: GenerationJobRow | null };
        if (requeuedJob) {
          effectiveJob = requeuedJob;
          dispatchJobProcessing({
            supabaseUrl,
            serviceRoleKey,
            jobId: requeuedJob.id,
            userId: user.id,
            request: queuedRequest,
            token,
          });
        }
      }
    }

    return jsonResponse(
      {
        jobId: effectiveJob.id,
        status: effectiveJob.status,
        provider: effectiveJob.provider,
        modelId: effectiveJob.model_id,
        output: effectiveJob.result_payload ?? null,
        error: effectiveJob.error_message ?? null,
        retryCount: effectiveJob.retry_count,
        createdAt: effectiveJob.created_at,
        startedAt: effectiveJob.started_at,
        completedAt: effectiveJob.completed_at,
        updatedAt: effectiveJob.updated_at,
      },
      200,
      corsHeaders,
    );
  }

  if (body.action === "cancel") {
    const jobId = String(body.jobId || "").trim();
    if (!jobId) {
      return jsonResponse({ error: "jobId is required for cancel action." }, 400, corsHeaders);
    }

    const nowIso = new Date().toISOString();
    const { data: cancelledJob, error: cancelError } = await supabase
      .from("generation_jobs")
      .update({
        status: "cancelled",
        error_message: "Cancelled by user.",
        completed_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", jobId)
      .eq("user_id", user.id)
      .in("status", ["pending", "running"])
      .select("id,user_id,status,provider,model_id,request_payload,result_payload,error_message,retry_count,created_at,started_at,completed_at,updated_at")
      .maybeSingle() as { data: GenerationJobRow | null; error: { message?: string } | null };

    if (cancelError) {
      return jsonResponse({ error: cancelError.message || "Failed to cancel generation job." }, 500, corsHeaders);
    }

    // If it wasn't pending/running, return current job state for clarity.
    const effective = cancelledJob ?? (await supabase
      .from("generation_jobs")
      .select("id,user_id,status,provider,model_id,request_payload,result_payload,error_message,retry_count,created_at,started_at,completed_at,updated_at")
      .eq("id", jobId)
      .eq("user_id", user.id)
      .maybeSingle() as { data: GenerationJobRow | null }).data;

    if (!effective) {
      return jsonResponse({ error: "Generation job not found." }, 404, corsHeaders);
    }

    return jsonResponse(
      {
        jobId: effective.id,
        status: effective.status,
        provider: effective.provider,
        modelId: effective.model_id,
        output: effective.result_payload ?? null,
        error: effective.error_message ?? null,
        retryCount: effective.retry_count,
        createdAt: effective.created_at,
        startedAt: effective.started_at,
        completedAt: effective.completed_at,
        updatedAt: effective.updated_at,
      },
      200,
      corsHeaders,
    );
  }

  if (body.action !== "start") {
    return jsonResponse({ error: "Invalid action. Use 'start' or 'status'." }, 400, corsHeaders);
  }

  const request = parseGenerateRequest(body.request);
  if (!request) {
    return jsonResponse({ error: "Invalid generation request payload." }, 400, corsHeaders);
  }

  const { data: rpcData, error: rpcError } = await supabase.rpc("start_generation_job", {
    p_user_id: user.id,
    p_provider: request.provider,
    p_model_id: request.modelId,
    p_request_payload: request,
  }) as { data: StartJobRpcResult | null; error: { message?: string } | null };

  if (rpcError || !rpcData) {
    return jsonResponse({ error: rpcError?.message || "Failed to start generation job." }, 500, corsHeaders);
  }

  if (!rpcData.ok) {
    const code = String(rpcData.code || "RATE_LIMITED");
    const status = code === "RATE_LIMITED" || code === "CONCURRENCY_LIMIT"
      ? 429
      : code === "GENERATION_QUOTA_EXCEEDED"
        ? 402
        : 400;
    return jsonResponse(
      {
        error: rpcData.message || "Generation start denied.",
        code,
        planTier: rpcData.plan_tier ?? null,
        maxConcurrent: rpcData.max_concurrent ?? null,
        startRatePerMinute: rpcData.start_rate_per_minute ?? null,
        activeJobs: rpcData.active_jobs ?? null,
        startsLastMinute: rpcData.starts_last_minute ?? null,
      },
      status,
      corsHeaders,
    );
  }

  const createdJob = rpcData.job;

  if (!rpcData.deduped) {
    dispatchJobProcessing({
      supabaseUrl,
      serviceRoleKey,
      jobId: createdJob.id,
      userId: user.id,
      request,
      token,
    });
  }

  return jsonResponse(
    {
      jobId: createdJob.id,
      status: "pending",
      provider: createdJob.provider,
      modelId: createdJob.model_id,
      output: null,
      error: null,
      queued: true,
      createdAt: createdJob.created_at,
      startedAt: createdJob.started_at,
    },
    202,
    corsHeaders,
  );
});
