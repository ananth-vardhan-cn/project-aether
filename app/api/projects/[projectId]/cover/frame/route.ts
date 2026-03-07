import { NextResponse } from "next/server";

import { loadAuthorizedProjectForCover } from "@/lib/project-cover-capture";
import { startApiPerf } from "@/lib/server-perf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const CAPTURE_WIDTH = 1600;
const CAPTURE_HEIGHT = 1000;

function escapeHtml(value: string) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildFrameDocument(args: {
  pageUrl: string;
  pageSlug: string;
  projectName: string;
}) {
  const title = escapeHtml(`${args.projectName} cover preview`);
  const pageUrl = escapeHtml(args.pageUrl);
  const pageSlug = escapeHtml(args.pageSlug);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${title}</title>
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

      * {
        box-sizing: border-box;
      }

      html,
      body {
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

      body[data-ready="true"] #capture-shell {
        opacity: 1;
      }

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
        <span id="status-label">Preparing ${pageSlug} cover</span>
      </div>
      <div id="capture-canvas">
        <div id="capture-shell">
          <iframe
            id="page-frame"
            title="${title}"
            src="${pageUrl}"
            loading="eager"
            referrerpolicy="no-referrer"
          ></iframe>
        </div>
      </div>
    </div>

    <script>
      (() => {
        const body = document.body;
        const shell = document.getElementById("capture-shell");
        const canvas = document.getElementById("capture-canvas");
        const frame = document.getElementById("page-frame");
        const statusLabel = document.getElementById("status-label");
        const safePadding = 12;
        const maxWaitMs = 8000;

        function markReady() {
          body.dataset.ready = "true";
          if (statusLabel) statusLabel.textContent = "Cover ready";
        }

        function markError(message) {
          body.dataset.ready = "error";
          if (statusLabel) statusLabel.textContent = message || "Cover preview failed";
        }

        async function waitForPageReady(frameWindow) {
          const startedAt = Date.now();
          while (Date.now() - startedAt < maxWaitMs) {
            const frameDocument = frameWindow.document;
            const hasBody = Boolean(frameDocument.body);
            const readyState = frameDocument.readyState;
            const images = Array.from(frameDocument.images || []);
            const pendingImages = images.some((image) => !image.complete);
            const fonts = frameDocument.fonts;
            if (hasBody && readyState === "complete" && !pendingImages) {
              if (fonts && fonts.status !== "loaded") {
                try {
                  await Promise.race([
                    fonts.ready,
                    new Promise((resolve) => setTimeout(resolve, 600)),
                  ]);
                } catch {}
              }
              return;
            }
            await new Promise((resolve) => setTimeout(resolve, 120));
          }
          throw new Error("Timed out while waiting for the project page to settle.");
        }

        function measureDocument(frameWindow) {
          const frameDocument = frameWindow.document;
          const root = frameDocument.documentElement;
          const bodyNode = frameDocument.body;
          const width = Math.max(
            root ? root.scrollWidth : 0,
            root ? root.offsetWidth : 0,
            bodyNode ? bodyNode.scrollWidth : 0,
            bodyNode ? bodyNode.offsetWidth : 0,
            1,
          );
          const height = Math.max(
            root ? root.scrollHeight : 0,
            root ? root.offsetHeight : 0,
            bodyNode ? bodyNode.scrollHeight : 0,
            bodyNode ? bodyNode.offsetHeight : 0,
            1,
          );
          return { width, height };
        }

        async function layoutFrame() {
          try {
            const frameWindow = frame.contentWindow;
            if (!frameWindow) throw new Error("Project preview frame did not initialize.");

            await waitForPageReady(frameWindow);

            const frameSize = measureDocument(frameWindow);
            const bounds = canvas.getBoundingClientRect();
            const availableWidth = Math.max(bounds.width - safePadding * 2, 1);
            const availableHeight = Math.max(bounds.height - safePadding * 2, 1);
            const scale = Math.min(
              availableWidth / frameSize.width,
              availableHeight / frameSize.height,
              1,
            );
            const scaledWidth = frameSize.width * scale;
            const scaledHeight = frameSize.height * scale;
            const left = (bounds.width - scaledWidth) / 2;
            const top = (bounds.height - scaledHeight) / 2;

            frame.style.width = frameSize.width + "px";
            frame.style.height = frameSize.height + "px";
            shell.style.width = frameSize.width + "px";
            shell.style.height = frameSize.height + "px";
            shell.style.left = left + "px";
            shell.style.top = top + "px";
            shell.style.transform = "scale(" + scale + ")";

            await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            markReady();
          } catch (error) {
            markError(error instanceof Error ? error.message : "Cover preview failed");
          }
        }

        frame.addEventListener("load", () => {
          void layoutFrame();
        }, { once: true });

        setTimeout(() => {
          if (body.dataset.ready === "false") {
            void layoutFrame();
          }
        }, 400);
      })();
    </script>
  </body>
</html>`;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const perf = startApiPerf("api.projects.cover.frame.get", request);
  const done = (response: Response) => perf.finalize(response);

  try {
    const { projectId } = await params;
    const requestUrl = new URL(request.url);
    const pageSlug = requestUrl.searchParams.get("page") || "home";
    perf.setMeta("pageSlug", pageSlug);

    const authorizedProject = await perf.measure("load_project", () =>
      loadAuthorizedProjectForCover(request, projectId)
    );

    const pageUrl = new URL(
      `/api/projects/${encodeURIComponent(projectId)}/cover/page`,
      requestUrl.origin,
    );
    pageUrl.searchParams.set("page", pageSlug);

    const html = buildFrameDocument({
      pageUrl: pageUrl.toString(),
      pageSlug,
      projectName: authorizedProject.project.name || "Untitled Project",
    });

    return done(new Response(html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to render cover frame.";
    const status = message.toLowerCase().includes("unauthorized")
      ? 401
      : message.toLowerCase().includes("not found")
        ? 404
        : 400;
    return done(NextResponse.json({ error: message }, { status }));
  }
}
