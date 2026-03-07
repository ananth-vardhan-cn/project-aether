import { NextResponse } from "next/server";

import {
  getProjectFileContentType,
  loadAuthorizedProjectForCover,
  resolveProjectAssetFile,
} from "@/lib/project-cover-capture";
import { startApiPerf } from "@/lib/server-perf";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ projectId: string; path: string[] }> },
) {
  const perf = startApiPerf("api.projects.cover.asset.get", request);
  const done = (response: Response) => perf.finalize(response);

  try {
    const { projectId, path } = await params;
    const assetPath = Array.isArray(path) ? path.join("/") : "";
    perf.setMeta("assetPath", assetPath);

    const authorizedProject = await perf.measure("load_project", () =>
      loadAuthorizedProjectForCover(request, projectId)
    );
    const asset = await perf.measure("resolve_asset", async () =>
      resolveProjectAssetFile(authorizedProject, assetPath)
    );
    if (!asset) {
      return done(NextResponse.json({ error: "Asset not found." }, { status: 404 }));
    }

    return done(new Response(asset.content, {
      status: 200,
      headers: {
        "Content-Type": getProjectFileContentType(asset.name),
        "Cache-Control": "no-store",
      },
    }));
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unable to load cover asset.";
    const status = message.toLowerCase().includes("unauthorized")
      ? 401
      : message.toLowerCase().includes("not found")
        ? 404
        : 400;
    return done(NextResponse.json({ error: message }, { status }));
  }
}
