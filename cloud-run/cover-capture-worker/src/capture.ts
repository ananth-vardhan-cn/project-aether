import sharp from "sharp";
import { chromium, type Frame, type Page } from "playwright";
import { createClient } from "@supabase/supabase-js";

export type CoverCaptureWorkerBody = {
  jobId: string;
  userId: string;
  projectId: string;
  pageSlug: string;
  sourceSignature: string;
  requestPayload?: unknown;
  requestOrigin: string;
  authorizationHeader?: string | null;
};

const AETHER_ASSETS_BUCKET = "aether-assets";
const CAPTURE_WIDTH = 1600;
const CAPTURE_HEIGHT = 1000;
const CAPTURE_TIMEOUT_MS = 25_000;
const CARD_VIEWPORT_WIDTH = 1440;
const CARD_VIEWPORT_HEIGHT = 900;
const HERO_CAPTURE_SETTLE_MS = 1_200;

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function getSupabaseAdminClient() {
  const url = asString(process.env.SUPABASE_URL).trim();
  const key = asString(process.env.SUPABASE_SERVICE_ROLE_KEY).trim();
  if (!url || !key) {
    throw new Error("Worker misconfigured: missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY.");
  }
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

function getPreviewToken() {
  return asString(
    process.env.AETHER_PREVIEW_CAPTURE_TOKEN
    || process.env.AETHER_INTERNAL_JOB_TOKEN
    || process.env.AETHER_WORKER_TOKEN
    || "",
  ).trim();
}

function buildCoverStoragePath(body: CoverCaptureWorkerBody) {
  const pageSlug = asString(body.pageSlug || "home").trim().toLowerCase() || "home";
  const signature = asString(body.sourceSignature || "").trim().slice(0, 16) || "cover";
  return `projects/${body.projectId}/thumbnails/${pageSlug}-${signature}.webp`;
}

function getPublicStorageUrl(storagePath: string) {
  const admin = getSupabaseAdminClient();
  const { data } = admin.storage.from(AETHER_ASSETS_BUCKET).getPublicUrl(storagePath);
  return asString(data?.publicUrl).trim() || null;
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
  if (error) {
    throw new Error(error.message || "Failed to upload generated project thumbnail.");
  }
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

export async function runCoverCapture(body: CoverCaptureWorkerBody) {
  const requestPayload = (body.requestPayload || null) as null | Record<string, unknown>;
  const inlineHtml = asString(requestPayload?.inlineHtml || "");
  const captureTitle = asString(requestPayload?.title || "").trim() || `${asString(body.pageSlug || "home")} cover preview`;
  const useInlineHtml = inlineHtml.trim().length > 0;

  const pageUrl = new URL(
    `/api/projects/${encodeURIComponent(body.projectId)}/cover/page`,
    body.requestOrigin,
  );
  pageUrl.searchParams.set("page", asString(body.pageSlug || "home") || "home");

  const extraHTTPHeaders: Record<string, string> = {};
  const previewToken = getPreviewToken();
  if (previewToken) {
    extraHTTPHeaders["x-aether-preview-token"] = previewToken;
  }
  const authHeader = asString(body.authorizationHeader || "").trim();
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

    const storagePath = buildCoverStoragePath(body);
    await uploadProjectThumbnail(storagePath, webpBytes);

    return {
      storagePath,
      publicUrl: getPublicStorageUrl(storagePath),
    };
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error);
    if (message.toLowerCase().includes("executable doesn't exist")) {
      throw new Error("Playwright Chromium is not installed in the worker image.");
    }
    throw error;
  } finally {
    if (browser) {
      await browser.close().catch(() => undefined);
    }
  }
}
