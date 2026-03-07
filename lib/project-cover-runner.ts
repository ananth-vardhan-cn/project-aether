import "server-only";

import { isIP } from "node:net";

import sharp from "sharp";
import { chromium } from "playwright";

import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const AETHER_ASSETS_BUCKET = "aether-assets";
const CAPTURE_WIDTH = 1600;
const CAPTURE_HEIGHT = 1000;
const CAPTURE_TIMEOUT_MS = 25_000;
const CARD_VIEWPORT_WIDTH = 1440;
const CARD_VIEWPORT_HEIGHT = 900;
const MIN_CONTENT_SCALE = 0.88;
const MAX_CAPTURE_CONTENT_HEIGHT = Math.round(CARD_VIEWPORT_HEIGHT / MIN_CONTENT_SCALE);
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

function buildInlineCaptureDocument(args: {
  title: string;
  pageSlug: string;
}) {
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${args.title || `${args.pageSlug} cover preview`}</title>
      <style>
        :root {
          color-scheme: dark;
          --frame-width: ${CAPTURE_WIDTH}px;
          --frame-height: ${CAPTURE_HEIGHT}px;
        --frame-padding: 48px;
        --frame-radius: 36px;
        --frame-background:
          radial-gradient(circle at top, rgba(255, 255, 255, 0.08), transparent 48%),
          linear-gradient(180deg, #151515 0%, #090909 100%);
        --canvas-shadow: 0 30px 80px rgba(0, 0, 0, 0.42);
        --canvas-radius: 28px;
      }
      * { box-sizing: border-box; }
      html, body {
        margin: 0;
        min-height: 100%;
        background: #050505;
        color: #fff;
        font-family: Arial, sans-serif;
      }
      body {
        display: grid;
        place-items: center;
        padding: 24px;
      }
      #capture-frame {
        position: relative;
        width: var(--frame-width);
        height: var(--frame-height);
        overflow: hidden;
        border-radius: var(--frame-radius);
        background: var(--frame-background);
      }
      #capture-canvas {
        position: absolute;
        inset: var(--frame-padding);
        overflow: hidden;
        border-radius: var(--canvas-radius);
        background: rgba(255, 255, 255, 0.02);
        box-shadow: var(--canvas-shadow);
      }
      #capture-shell {
        position: absolute;
        left: 50%;
        top: 50%;
        transform-origin: top left;
        opacity: 0;
      }
      #page-frame {
        display: block;
        border: 0;
        background: #fff;
      }
      #status-pill {
        position: absolute;
        left: 28px;
        top: 24px;
        z-index: 10;
        display: inline-flex;
        align-items: center;
        gap: 10px;
        padding: 10px 16px;
        border-radius: 999px;
        background: rgba(0, 0, 0, 0.35);
        border: 1px solid rgba(255, 255, 255, 0.08);
        backdrop-filter: blur(16px);
        font-size: 14px;
        letter-spacing: 0.02em;
      }
      #status-dot {
        width: 8px;
        height: 8px;
        border-radius: 999px;
        background: #3ddc97;
        box-shadow: 0 0 16px rgba(61, 220, 151, 0.7);
      }
      body[data-ready="true"] #capture-shell { opacity: 1; }
      body[data-ready="error"] #status-dot {
        background: #ff6b6b;
        box-shadow: 0 0 16px rgba(255, 107, 107, 0.7);
      }
    </style>
  </head>
  <body data-ready="false">
    <div id="capture-frame">
      <div id="status-pill">
        <span id="status-dot"></span>
        <span id="status-label">Preparing cover</span>
      </div>
      <div id="capture-canvas">
        <div id="capture-shell">
          <iframe id="page-frame" title="Inline preview" loading="eager"></iframe>
        </div>
      </div>
    </div>
  </body>
</html>`;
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
  const frameUrl = new URL(
    `/api/projects/${encodeURIComponent(args.job.project_id)}/cover/frame`,
    args.requestOrigin,
  );
  frameUrl.searchParams.set("page", asString(args.job.page_slug || "home") || "home");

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
        width: CAPTURE_WIDTH + 48,
        height: CAPTURE_HEIGHT + 48,
      },
      deviceScaleFactor: 1,
      extraHTTPHeaders,
    });
    const page = await context.newPage();
    if (useInlineHtml) {
      await page.setContent(buildInlineCaptureDocument({
        title: captureTitle,
        pageSlug: asString(args.job.page_slug || "home") || "home",
      }), {
        waitUntil: "domcontentloaded",
        timeout: CAPTURE_TIMEOUT_MS,
      });
      await page.locator("#page-frame").evaluate((node, html) => {
        (node as HTMLIFrameElement).srcdoc = String(html || "");
      }, inlineHtml);

      const iframeHandle = await page.waitForSelector("#page-frame", { timeout: CAPTURE_TIMEOUT_MS });
      const frame = await iframeHandle.contentFrame();
      if (!frame) {
        throw new Error("Cover preview frame did not initialize.");
      }

      await frame.waitForLoadState("domcontentloaded", { timeout: CAPTURE_TIMEOUT_MS }).catch(() => undefined);
      await frame.waitForFunction(() => {
        const images = Array.from(document.images || []);
        return document.readyState === "complete" && images.every((image) => image.complete);
      }, undefined, { timeout: CAPTURE_TIMEOUT_MS }).catch(() => undefined);
      await frame.evaluate(async (title) => {
        document.title = String(title || "");
        if (document.fonts && document.fonts.status !== "loaded") {
          try {
            await Promise.race([
              document.fonts.ready,
              new Promise((resolve) => setTimeout(resolve, 800)),
            ]);
          } catch {
            // ignore font loading timeout
          }
        }
      }, captureTitle);

      const desiredViewportHeight = await frame.evaluate(({
        maxHeight,
        minHeight,
      }: {
        maxHeight: number;
        minHeight: number;
      }) => {
        const root = document.documentElement;
        const body = document.body;
        const measuredHeight = Math.max(
          root ? root.scrollHeight : 0,
          root ? root.offsetHeight : 0,
          body ? body.scrollHeight : 0,
          body ? body.offsetHeight : 0,
          minHeight,
        );
        return Math.max(minHeight, Math.min(measuredHeight, maxHeight));
      }, {
        maxHeight: MAX_CAPTURE_CONTENT_HEIGHT,
        minHeight: CARD_VIEWPORT_HEIGHT,
      });

      await page.evaluate(async ({
        width,
        height,
      }: {
        width: number;
        height: number;
      }) => {
        const body = document.body;
        const shell = document.getElementById("capture-shell") as HTMLDivElement | null;
        const canvas = document.getElementById("capture-canvas") as HTMLDivElement | null;
        const iframe = document.getElementById("page-frame") as HTMLIFrameElement | null;
        const statusLabel = document.getElementById("status-label");
        if (!body || !shell || !canvas || !iframe) {
          throw new Error("Capture frame layout failed.");
        }

        const safePadding = 12;
        const bounds = canvas.getBoundingClientRect();
        const availableWidth = Math.max(bounds.width - safePadding * 2, 1);
        const availableHeight = Math.max(bounds.height - safePadding * 2, 1);
        const scale = Math.min(
          availableWidth / width,
          availableHeight / height,
          1,
        );
        const scaledWidth = width * scale;
        const scaledHeight = height * scale;
        const left = Math.max((bounds.width - scaledWidth) / 2, safePadding);
        const top = Math.max((bounds.height - scaledHeight) / 2, safePadding);

        iframe.style.width = `${width}px`;
        iframe.style.height = `${height}px`;
        shell.style.width = `${width}px`;
        shell.style.height = `${height}px`;
        shell.style.left = `${left}px`;
        shell.style.top = `${top}px`;
        shell.style.transform = `scale(${scale})`;

        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
        body.dataset.ready = "true";
        if (statusLabel) statusLabel.textContent = "Cover ready";
      }, {
        width: CARD_VIEWPORT_WIDTH,
        height: desiredViewportHeight,
      });
    } else {
      await page.goto(frameUrl.toString(), {
        waitUntil: "domcontentloaded",
        timeout: CAPTURE_TIMEOUT_MS,
      });
      await page.waitForFunction(
        () => document.body?.dataset.ready === "true" || document.body?.dataset.ready === "error",
        undefined,
        { timeout: CAPTURE_TIMEOUT_MS },
      );
    }

    const readyState = await page.evaluate(() => document.body?.dataset.ready || "false");
    if (readyState !== "true") {
      const statusText = await page.locator("#status-label").textContent().catch(() => null);
      throw new Error(statusText || "Cover preview did not become ready.");
    }

    const screenshotTarget = useInlineHtml ? "#page-frame" : "#capture-canvas";
    const pngBytes = await page.locator(screenshotTarget).screenshot({
      type: "png",
      timeout: CAPTURE_TIMEOUT_MS,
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
