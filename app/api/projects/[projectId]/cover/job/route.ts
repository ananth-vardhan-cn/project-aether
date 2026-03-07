import { NextResponse } from "next/server";

import {
  getProjectCoverCaptureJobById,
  getLatestProjectCoverCaptureJob,
  startProjectCoverCaptureJob,
} from "@/lib/project-cover-jobs";
import { dispatchProjectCoverCaptureJob } from "@/lib/project-cover-runner";
import { startApiPerf } from "@/lib/server-perf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function buildCoverRouteUrls(requestUrl: URL, projectId: string, pageSlug: string) {
  const frameUrl = new URL(
    `/api/projects/${encodeURIComponent(projectId)}/cover/frame`,
    requestUrl.origin,
  );
  frameUrl.searchParams.set("page", pageSlug);

  const pageUrl = new URL(
    `/api/projects/${encodeURIComponent(projectId)}/cover/page`,
    requestUrl.origin,
  );
  pageUrl.searchParams.set("page", pageSlug);

  return {
    frameUrl: frameUrl.toString(),
    pageUrl: pageUrl.toString(),
  };
}

function getCoverUrl(job: {
  thumbnailPath?: string | null;
  resultPayload?: unknown;
} | null) {
  const resultPayload = (job?.resultPayload || null) as null | Record<string, unknown>;
  const directUrl = typeof resultPayload?.publicUrl === "string" ? resultPayload.publicUrl.trim() : "";
  return directUrl || null;
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const perf = startApiPerf("api.projects.cover.job.get", request);
  const done = (response: Response) => perf.finalize(response);

  try {
    const { projectId } = await params;
    const requestUrl = new URL(request.url);
    const jobId = requestUrl.searchParams.get("jobId") || "";
    const pageSlug = requestUrl.searchParams.get("page") || "home";
    perf.setMeta("jobId", jobId || null);
    perf.setMeta("pageSlug", pageSlug);

    const job = await perf.measure("load_cover_job", () =>
      jobId
        ? getProjectCoverCaptureJobById({
            request,
            projectId,
            jobId,
          })
        : getLatestProjectCoverCaptureJob({
            request,
            projectId,
            pageSlug,
          })
    );

    if (job && (job.status === "pending" || job.status === "running")) {
      dispatchProjectCoverCaptureJob({
        jobId: job.id,
        projectId,
        pageSlug,
        requestOrigin: requestUrl.origin,
        authorizationHeader: request.headers.get("authorization"),
      });
    }

    return done(NextResponse.json({
      job,
      coverUrl: getCoverUrl(job),
      ...buildCoverRouteUrls(requestUrl, projectId, pageSlug),
    }, { headers: { "Cache-Control": "no-store" } }));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to load cover capture job.";
    const status = message.toLowerCase().includes("unauthorized")
      ? 401
      : message.toLowerCase().includes("not found")
        ? 404
        : 400;
    return done(NextResponse.json({ error: message }, { status }));
  }
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ projectId: string }> },
) {
  const perf = startApiPerf("api.projects.cover.job.post", request);
  const done = (response: Response) => perf.finalize(response);

  try {
    const { projectId } = await params;
    const requestUrl = new URL(request.url);
    const body = await perf.measure("read_body", async () =>
      request.json().catch(() => ({}))
    ) as { pageSlug?: unknown; inlineHtml?: unknown; title?: unknown; forceRefresh?: unknown };
    const pageSlug = typeof body?.pageSlug === "string" ? body.pageSlug : "home";
    const inlineHtml = typeof body?.inlineHtml === "string" ? body.inlineHtml : "";
    const title = typeof body?.title === "string" ? body.title : "";
    const forceRefresh = body?.forceRefresh === true || body?.forceRefresh === "true";
    perf.setMeta("pageSlug", pageSlug);
    perf.setMeta("inlineHtmlLength", inlineHtml.length || 0);
    perf.setMeta("forceRefresh", forceRefresh);

    const result = await perf.measure("start_cover_job", () =>
      startProjectCoverCaptureJob({
        request,
        projectId,
        pageSlug,
        inlineHtml,
        title,
        forceRefresh,
      })
    );

    if (result.job.status === "pending" || result.job.status === "running") {
      dispatchProjectCoverCaptureJob({
        jobId: result.job.id,
        projectId,
        pageSlug: result.prepared.pageSlug,
        requestOrigin: requestUrl.origin,
        authorizationHeader: request.headers.get("authorization"),
      });
    }

    return done(NextResponse.json({
      deduped: result.deduped,
      sourceSignature: result.prepared.sourceSignature,
      job: result.job,
      coverUrl: getCoverUrl(result.job),
      ...buildCoverRouteUrls(requestUrl, projectId, result.prepared.pageSlug),
    }, {
      status: result.deduped ? 200 : 202,
      headers: { "Cache-Control": "no-store" },
    }));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to start cover capture job.";
    const status = message.toLowerCase().includes("unauthorized")
      ? 401
      : message.toLowerCase().includes("not found")
        ? 404
        : 400;
    return done(NextResponse.json({ error: message }, { status }));
  }
}
