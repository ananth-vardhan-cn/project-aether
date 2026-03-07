import "server-only";

import { isIP } from "node:net";

import sharp from "sharp";
import { chromium, type Frame, type Page } from "playwright";

import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const AETHER_ASSETS_BUCKET = "aether-assets";
const CAPTURE_WIDTH = 1600;
const CAPTURE_HEIGHT = 1000;
const CAPTURE_TIMEOUT_MS = 25_000;
const CARD_VIEWPORT_WIDTH = 1440;
const CARD_VIEWPORT_HEIGHT = 900;
const HERO_CAPTURE_SETTLE_MS = 1_200;
const MAX_AUTOMATIC_RETRIES = 2;
const STALE_RUNNING_JOB_MS = 2 * 60_000;
const RETRY_DELAYS_MS = [1_500, 4_000] as const;
const activeCoverCaptureJobs = new Set<string>();

type ProjectCoverCaptureJobRow = {
  id: string;
  user_id: string;
  project_id: string;
  page_slug: string;
  status: "pending" | "running" | "completed" | "failed" | "cancelled";
  source_signature: string;
  retry_count: number;
  error_message?: string | null;
  thumbnail_path: string | null;
  original_image_path: string | null;
  started_at?: string | null;
  request_payload?: unknown;
};

type DispatchProjectCoverCaptureJobArgs = {
  jobId: string;
  projectId: string;
  pageSlug: string;
  requestOrigin: string;
  authorizationHeader?: string | null;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function getPublicStorageUrl(storagePath: string) {
  const normalizedPath = asString(storagePath).trim().replace(/^\/+/, "");
  if (!normalizedPath) return null;
  try {
    const admin = getSupabaseAdminClient();
    const { data } = admin.storage.from(AETHER_ASSETS_BUCKET).getPublicUrl(normalizedPath);
    return asString(data?.publicUrl).trim() || null;
  } catch {
    return null;
  }
}

function getInternalPreviewToken() {
  return String(
    process.env.AETHER_PREVIEW_CAPTURE_TOKEN
    || process.env.AETHER_INTERNAL_JOB_TOKEN
    || process.env.AETHER_WORKER_TOKEN
    || "",
  ).trim();
}

function getProjectCoverCaptureWorkerUrl() {
  return String(
    process.env.AETHER_CLOUDRUN_COVER_CAPTURE_URL
    || process.env.AETHER_COVER_CAPTURE_WORKER_URL
    || "",
  ).trim().replace(/\/+$/, "");
}

function getProjectCoverCaptureWorkerToken() {
  return String(
    process.env.AETHER_COVER_CAPTURE_WORKER_TOKEN
    || process.env.AETHER_WORKER_TOKEN
    || "",
  ).trim();
}

function isPrivateIpv4Host(hostname: string) {
  const parts = hostname.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return false;
  }

  if (parts[0] === 10) return true;
  if (parts[0] === 127) return true;
  if (parts[0] === 192 && parts[1] === 168) return true;
  if (parts[0] === 169 && parts[1] === 254) return true;
  if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
  if (parts[0] === 100 && parts[1] >= 64 && parts[1] <= 127) return true;
  return false;
}

function canRemoteWorkerReachOrigin(requestOrigin: string) {
  try {
    const url = new URL(requestOrigin);
    const hostname = asString(url.hostname).trim().toLowerCase();
    if (!hostname) return false;
    if (hostname === "localhost" || hostname === "0.0.0.0" || hostname === "::1" || hostname === "[::1]") {
      return false;
    }

    const ipVersion = isIP(hostname);
    if (ipVersion === 4) {
      return !isPrivateIpv4Host(hostname);
    }
    if (ipVersion === 6) {
      return hostname !== "::1";
    }

    return true;
  } catch {
    return false;
  }
}

function buildCoverStoragePath(job: ProjectCoverCaptureJobRow) {
  const pageSlug = asString(job.page_slug || "home").trim().toLowerCase() || "home";
  const signature = asString(job.source_signature || "").trim().slice(0, 16) || "cover";
  return `projects/${job.project_id}/thumbnails/${pageSlug}-${signature}.webp`;
}

async function loadJob(jobId: string) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("project_cover_capture_jobs")
    .select("id,user_id,project_id,page_slug,status,source_signature,retry_count,thumbnail_path,original_image_path,started_at,request_payload")
    .eq("id", jobId)
    .maybeSingle() as { data: ProjectCoverCaptureJobRow | null; error: { message?: string } | null };
  if (error) throw new Error(error.message || "Failed to load project cover capture job.");
  if (!data) throw new Error("Project cover capture job not found.");
  return data;
}

async function markJobRunning(jobId: string) {
  const admin = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  const { data } = await (admin as any)
    .from("project_cover_capture_jobs")
    .update({
      status: "running",
      error_message: null,
      started_at: nowIso,
      completed_at: null,
      updated_at: nowIso,
    })
    .eq("id", jobId)
    .eq("status", "pending")
    .select("id")
    .maybeSingle();
  return Boolean(data);
}

async function markJobPendingForRetry(args: {
  jobId: string;
  retryCount: number;
  message: string;
  expectedStatus?: ProjectCoverCaptureJobRow["status"];
}) {
  const admin = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  let query = (admin as any)
    .from("project_cover_capture_jobs")
    .update({
      status: "pending",
      retry_count: args.retryCount,
      error_message: args.message,
      started_at: null,
      completed_at: null,
      updated_at: nowIso,
    })
    .eq("id", args.jobId);

  if (args.expectedStatus) {
    query = query.eq("status", args.expectedStatus);
  }

  const { data } = await query.select("id").maybeSingle();
  return Boolean(data);
}

async function markJobFailed(jobId: string, retryCount: number, message: string) {
  const admin = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  await (admin as any)
    .from("project_cover_capture_jobs")
    .update({
      status: "failed",
      retry_count: retryCount,
      error_message: message,
      completed_at: nowIso,
      updated_at: nowIso,
    })
    .eq("id", jobId)
    .neq("status", "cancelled");
}

function getRetryDelayMs(retryCount: number) {
  const index = Math.max(0, Math.min(retryCount - 1, RETRY_DELAYS_MS.length - 1));
  return RETRY_DELAYS_MS[index] ?? RETRY_DELAYS_MS[RETRY_DELAYS_MS.length - 1];
}

function isStaleRunningJob(job: ProjectCoverCaptureJobRow) {
  if (job.status !== "running") return false;
  const startedAt = Date.parse(asString(job.started_at || ""));
  if (!Number.isFinite(startedAt)) return true;
  return Date.now() - startedAt >= STALE_RUNNING_JOB_MS;
}

async function recoverStaleRunningJob(job: ProjectCoverCaptureJobRow) {
  if (!isStaleRunningJob(job)) return job;

  const nextRetryCount = Number(job.retry_count || 0) + 1;
  const staleMessage = "Previous cover capture attempt timed out or the worker stopped unexpectedly.";

  if (nextRetryCount > MAX_AUTOMATIC_RETRIES) {
    await markJobFailed(job.id, nextRetryCount, staleMessage);
    return {
      ...job,
      status: "failed" as const,
      retry_count: nextRetryCount,
      error_message: staleMessage,
    };
  }

  const reset = await markJobPendingForRetry({
    jobId: job.id,
    retryCount: nextRetryCount,
    message: staleMessage,
    expectedStatus: "running",
  });

  if (!reset) {
    return await loadJob(job.id);
  }

  return await loadJob(job.id);
}

async function markJobCompleted(args: {
  jobId: string;
  retryCount: number;
  storagePath: string;
  publicUrl: string | null;
}) {
  const admin = getSupabaseAdminClient();
  const nowIso = new Date().toISOString();
  const resultPayload = {
    publicUrl: args.publicUrl,
    width: CAPTURE_WIDTH,
    height: CAPTURE_HEIGHT,
    contentType: "image/webp",
  };

  await (admin as any)
    .from("project_cover_capture_jobs")
    .update({
      status: "completed",
      retry_count: args.retryCount,
      error_message: null,
      completed_at: nowIso,
      updated_at: nowIso,
      thumbnail_path: args.storagePath,
      original_image_path: args.storagePath,
      result_payload: resultPayload,
    })
    .eq("id", args.jobId)
    .neq("status", "cancelled");
}

async function updateProjectThumbnail(projectId: string, storagePath: string) {
  const admin = getSupabaseAdminClient();
  await admin
    .from("projects")
    .update({
      thumbnail_path: storagePath,
      updated_at: new Date().toISOString(),
    })
    .eq("id", projectId);
}

async function uploadProjectThumbnail(storagePath: string, bytes: Buffer) {
  const admin = getSupabaseAdminClient();
  const { error } = await admin.storage
    .from(AETHER_ASSETS_BUCKET)
    .upload(storagePath, bytes, {
      upsert: true,
      contentType: "image/webp",
      cacheControl: "3600",
    });
  if (error) throw new Error(error.message || "Failed to upload project thumbnail.");
}

async function runRemoteProjectCoverCapture(args: {
  workerUrl: string;
  job: ProjectCoverCaptureJobRow;
  requestOrigin: string;
  authorizationHeader?: string | null;
}) {
  const token = getProjectCoverCaptureWorkerToken();
  if (!token) {
    throw new Error("Cover capture worker token is missing.");
  }

  const response = await fetch(`${args.workerUrl}/capture`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
      "X-Aether-Job-Token": token,
    },
    body: JSON.stringify({
      jobId: args.job.id,
      userId: args.job.user_id,
      projectId: args.job.project_id,
      pageSlug: args.job.page_slug,
      sourceSignature: args.job.source_signature,
      requestPayload: args.job.request_payload ?? null,
      requestOrigin: args.requestOrigin,
      authorizationHeader: args.authorizationHeader || null,
    }),
  });

  const payload = await response.json().catch(() => ({})) as {
    storagePath?: unknown;
    publicUrl?: unknown;
    error?: unknown;
  };

  if (!response.ok) {
    throw new Error(asString(payload.error || "Remote cover capture failed.") || "Remote cover capture failed.");
  }

  const storagePath = asString(payload.storagePath).trim();
  if (!storagePath) {
    throw new Error("Remote cover capture did not return a storage path.");
  }

  return {
    storagePath,
    publicUrl: asString(payload.publicUrl).trim() || getPublicStorageUrl(storagePath),
  };
}

async function waitForHeroViewportCapture(target: Page | Frame, title: string) {
  await target.waitForLoadState("domcontentloaded", { timeout: CAPTURE_TIMEOUT_MS }).catch(() => undefined);
  await target.waitForLoadState("load", { timeout: CAPTURE_TIMEOUT_MS }).catch(() => undefined);
  if ("waitForLoadState" in target) {
    await target.waitForLoadState("networkidle", { timeout: 4_000 }).catch(() => undefined);
  }

  await target.evaluate(async ({
    title,
    settleMs,
  }: {
    title: string;
    settleMs: number;
  }) => {
    document.title = String(title || "");

    try {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body?.scrollTo?.(0, 0);
    } catch {
      // ignore scroll failures
    }

    const images = Array.from(document.images || []);
    await Promise.all(images.map((image) => {
      try {
        image.loading = "eager";
        image.decoding = "sync";
      } catch {
        // ignore image hint failures
      }

      if (image.complete) {
        return Promise.resolve();
      }

      return new Promise<void>((resolve) => {
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve();
        };

        image.addEventListener("load", finish, { once: true });
        image.addEventListener("error", finish, { once: true });
        setTimeout(finish, settleMs);
      });
    }));

    if (document.fonts && document.fonts.status !== "loaded") {
      try {
        await Promise.race([
          document.fonts.ready,
          new Promise((resolve) => setTimeout(resolve, settleMs)),
        ]);
      } catch {
        // ignore font loading timeout
      }
    }

    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await new Promise((resolve) => setTimeout(resolve, settleMs));

    try {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
      document.documentElement.scrollTop = 0;
      document.body?.scrollTo?.(0, 0);
    } catch {
      // ignore scroll failures
    }
  }, {
    title,
    settleMs: HERO_CAPTURE_SETTLE_MS,
  });
}

async function runLocalProjectCoverCapture(args: {
  job: ProjectCoverCaptureJobRow;
  requestOrigin: string;
  authorizationHeader?: string | null;
}) {
  const requestPayload = (args.job.request_payload || null) as null | Record<string, unknown>;
  const inlineHtml = asString(requestPayload?.inlineHtml || "");
  const captureTitle = asString(requestPayload?.title || "").trim() || `${asString(args.job.page_slug || "home")} cover preview`;
  const useInlineHtml = inlineHtml.trim().length > 0;
  const pageUrl = new URL(
    `/api/projects/${encodeURIComponent(args.job.project_id)}/cover/page`,
    args.requestOrigin,
  );
  pageUrl.searchParams.set("page", asString(args.job.page_slug || "home") || "home");

  const extraHTTPHeaders: Record<string, string> = {};
  const internalToken = getInternalPreviewToken();
  if (internalToken) {
    extraHTTPHeaders["x-aether-preview-token"] = internalToken;
  }
  const authHeader = asString(args.authorizationHeader || "").trim();
  if (authHeader) {
    extraHTTPHeaders.Authorization = authHeader;
  }

  let browser: Awaited<ReturnType<typeof chromium.launch>> | null = null;
  try {
    browser = await chromium.launch({
      headless: true,
      args: ["--disable-dev-shm-usage", "--no-sandbox"],
    });
    const context = await browser.newContext({
      viewport: {
        width: CARD_VIEWPORT_WIDTH,
        height: CARD_VIEWPORT_HEIGHT,
      },
      deviceScaleFactor: 1,
      extraHTTPHeaders,
    });
    const page = await context.newPage();
    if (useInlineHtml) {
      await page.setContent(String(inlineHtml || ""), {
        waitUntil: "domcontentloaded",
        timeout: CAPTURE_TIMEOUT_MS,
      });
      await waitForHeroViewportCapture(page, captureTitle);
    } else {
      await page.goto(pageUrl.toString(), {
        waitUntil: "domcontentloaded",
        timeout: CAPTURE_TIMEOUT_MS,
      });
      await waitForHeroViewportCapture(page, captureTitle);
    }

    const pngBytes = await page.screenshot({
      type: "png",
      timeout: CAPTURE_TIMEOUT_MS,
      clip: {
        x: 0,
        y: 0,
        width: CARD_VIEWPORT_WIDTH,
        height: CARD_VIEWPORT_HEIGHT,
      },
    });
    const webpBytes = await sharp(pngBytes)
      .resize(CAPTURE_WIDTH, CAPTURE_HEIGHT, { fit: "cover" })
      .webp({ quality: 90 })
      .toBuffer();

    const storagePath = buildCoverStoragePath(args.job);
    await uploadProjectThumbnail(storagePath, webpBytes);

    return {
      storagePath,
      publicUrl: getPublicStorageUrl(storagePath),
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("executable doesn't exist")) {
      throw new Error("Playwright Chromium is not installed. Run `npx playwright install chromium`.");
    }
    throw error;
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
  }
}

async function processProjectCoverCaptureJob(args: DispatchProjectCoverCaptureJobArgs) {
  try {
    let job = await loadJob(args.jobId);
    if (job.status === "running") {
      job = await recoverStaleRunningJob(job);
    }
    if (job.status !== "pending") return;

    const claimed = await markJobRunning(job.id);
    if (!claimed) return;

    const workerUrl = getProjectCoverCaptureWorkerUrl();
    const shouldUseRemoteWorker = Boolean(workerUrl) && canRemoteWorkerReachOrigin(args.requestOrigin);
    const output = shouldUseRemoteWorker
      ? await runRemoteProjectCoverCapture({
          workerUrl,
          job,
          requestOrigin: args.requestOrigin,
          authorizationHeader: args.authorizationHeader,
        })
      : await runLocalProjectCoverCapture({
          job,
          requestOrigin: args.requestOrigin,
          authorizationHeader: args.authorizationHeader,
        });

    await updateProjectThumbnail(job.project_id, output.storagePath);
    await markJobCompleted({
      jobId: job.id,
      retryCount: Number(job.retry_count || 0),
      storagePath: output.storagePath,
      publicUrl: output.publicUrl,
    });
  } catch (error: unknown) {
    const job = await loadJob(args.jobId).catch(() => null);
    const message = error instanceof Error ? error.message : String(error);
    const nextRetryCount = Number(job?.retry_count || 0) + 1;

    if (job && nextRetryCount <= MAX_AUTOMATIC_RETRIES) {
      const requeued = await markJobPendingForRetry({
        jobId: job.id,
        retryCount: nextRetryCount,
        message: message || "Project cover capture failed.",
        expectedStatus: "running",
      });
      if (requeued) {
        const retryDelayMs = getRetryDelayMs(nextRetryCount);
        globalThis.setTimeout(() => {
          dispatchProjectCoverCaptureJob(args);
        }, retryDelayMs);
        return;
      }
    }

    if (job) {
      await markJobFailed(job.id, nextRetryCount, message || "Project cover capture failed.");
      return;
    }

    throw error;
  }
}

export function dispatchProjectCoverCaptureJob(args: DispatchProjectCoverCaptureJobArgs) {
  if (activeCoverCaptureJobs.has(args.jobId)) {
    return;
  }
  activeCoverCaptureJobs.add(args.jobId);
  const promise = processProjectCoverCaptureJob(args).catch((error: unknown) => {
    console.error("project-cover-capture failed:", error);
  }).finally(() => {
    activeCoverCaptureJobs.delete(args.jobId);
  });

  void promise;
}
