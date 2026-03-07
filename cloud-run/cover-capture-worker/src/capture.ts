import sharp from "sharp";
import { chromium } from "playwright";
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
const MIN_CONTENT_SCALE = 0.88;
const MAX_CAPTURE_CONTENT_HEIGHT = Math.round(CARD_VIEWPORT_HEIGHT / MIN_CONTENT_SCALE);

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

export async function runCoverCapture(body: CoverCaptureWorkerBody) {
  const requestPayload = (body.requestPayload || null) as null | Record<string, unknown>;
  const inlineHtml = asString(requestPayload?.inlineHtml || "");
  const captureTitle = asString(requestPayload?.title || "").trim() || `${asString(body.pageSlug || "home")} cover preview`;
  const useInlineHtml = inlineHtml.trim().length > 0;

  const frameUrl = new URL(
    `/api/projects/${encodeURIComponent(body.projectId)}/cover/frame`,
    body.requestOrigin,
  );
  frameUrl.searchParams.set("page", asString(body.pageSlug || "home") || "home");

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
        pageSlug: asString(body.pageSlug || "home") || "home",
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
