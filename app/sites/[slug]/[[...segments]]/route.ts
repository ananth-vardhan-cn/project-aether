import {
  getProjectSiteRuntimePayloadBySlug,
  renderProjectSiteRequest,
} from "@/lib/project-sites-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function renderMissingSiteHtml() {
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Site not found</title>
  <style>
    :root { color-scheme: dark; }
    body {
      margin: 0;
      min-height: 100vh;
      display: grid;
      place-items: center;
      background: radial-gradient(circle at top, #172033 0%, #0a0d14 55%, #05070b 100%);
      color: #eef2ff;
      font-family: ui-sans-serif, system-ui, sans-serif;
    }
    .card {
      width: min(92vw, 460px);
      border: 1px solid rgba(255,255,255,0.12);
      background: rgba(12, 18, 29, 0.86);
      box-shadow: 0 24px 80px rgba(0,0,0,0.45);
      border-radius: 28px;
      padding: 28px;
    }
    h1 { margin: 0 0 10px; font-size: 1.4rem; }
    p { margin: 0; line-height: 1.6; color: rgba(238,242,255,0.78); }
  </style>
</head>
<body>
  <main class="card">
    <h1>Site not found</h1>
    <p>This deployed site does not exist, is no longer live, or requires a valid private access link.</p>
  </main>
</body>
</html>`;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; segments?: string[] }> },
) {
  const { slug, segments = [] } = await params;
  const runtime = await getProjectSiteRuntimePayloadBySlug(slug);

  if (!runtime) {
    return new Response(renderMissingSiteHtml(), {
      status: 404,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
      },
    });
  }

  return renderProjectSiteRequest({
    request,
    runtime,
    rawSegments: segments,
  });
}
