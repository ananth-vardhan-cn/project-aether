import { NextResponse } from "next/server";

import {
  loadAuthorizedProjectForCover,
  resolveProjectCoverPage,
} from "@/lib/project-cover-capture";
import { startApiPerf } from "@/lib/server-perf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const perf = startApiPerf("api.projects.cover.page.get", request);
  const done = (response: Response) => perf.finalize(response);

  try {
    const { projectId } = await params;
    const requestUrl = new URL(request.url);
    const pageSlug = requestUrl.searchParams.get("page") || "home";
    perf.setMeta("pageSlug", pageSlug);

    const authorizedProject = await perf.measure("load_project", () =>
      loadAuthorizedProjectForCover(request, projectId)
    );
    const payload = await perf.measure("resolve_page", async () =>
      resolveProjectCoverPage(authorizedProject, pageSlug, requestUrl)
    );

    return done(new Response(payload.html, {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    }));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to render cover preview.";
    const status = message.toLowerCase().includes("unauthorized")
      ? 401
      : message.toLowerCase().includes("not found")
        ? 404
        : 400;
    return done(NextResponse.json({ error: message }, { status }));
  }
}
