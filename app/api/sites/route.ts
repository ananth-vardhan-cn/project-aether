import { NextResponse } from "next/server";

import {
  deployProjectSiteFromProject,
  getStudioSiteDeployState,
  isProjectSiteSlugAvailable,
} from "@/lib/project-sites-supabase";
import { normalizeProjectSiteAccessMode, type ProjectSiteSeoEntry } from "@/lib/project-sites";
import { getUserEntitlements } from "@/lib/pro-access";
import { startApiPerf } from "@/lib/server-perf";
import { requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SiteDeployBody = {
  projectId?: string;
  title?: string;
  publishSlug?: string;
  pageSlug?: string;
  seoByPage?: Record<string, unknown>;
  accessMode?: string;
};

export async function GET(request: Request) {
  const perf = startApiPerf("api.sites.get", request);
  const done = (response: NextResponse) => perf.finalize(response);
  const url = new URL(request.url);
  const intent = String(url.searchParams.get("intent") || "").trim().toLowerCase();
  perf.setMeta("intent", intent || "settings");

  if (intent === "slug-check") {
    try {
      await perf.measure("auth", () => requireSupabaseUser(request));
      const slug = String(url.searchParams.get("slug") || "").trim();
      const projectId = String(url.searchParams.get("projectId") || "").trim();
      const result = await perf.measure("slug_check", () =>
        isProjectSiteSlugAvailable({
          slug,
          excludeProjectId: projectId || null,
        }),
      );
      return done(NextResponse.json(result, { headers: { "Cache-Control": "no-store" } }));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to check URL.";
      const unauthorized = message.toLowerCase().includes("unauthorized");
      return done(NextResponse.json(
        { error: unauthorized ? "Unauthorized." : "Unable to check URL." },
        { status: unauthorized ? 401 : 400 },
      ));
    }
  }

  try {
    const user = await perf.measure("auth", () => requireSupabaseUser(request));
    const projectId = String(url.searchParams.get("projectId") || "").trim();
    const defaultTitle = String(url.searchParams.get("defaultTitle") || "").trim();
    const defaultPageSlug = String(url.searchParams.get("defaultPageSlug") || "").trim();
    if (!projectId) {
      return done(NextResponse.json({ error: "Project id is required." }, { status: 400 }));
    }

    const entitlements = await perf.measure("entitlements", () => getUserEntitlements(user.id));
    const settings = await perf.measure("settings", () =>
      getStudioSiteDeployState({
        userId: user.id,
        projectId,
        defaultTitle,
        defaultPageSlug,
        canUsePrivate: entitlements.isPro,
        request,
      }),
    );

    return done(NextResponse.json({ settings }, { headers: { "Cache-Control": "no-store" } }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to load site settings.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return done(NextResponse.json(
      { error: unauthorized ? "Unauthorized." : "Unable to load site settings." },
      { status: unauthorized ? 401 : 400 },
    ));
  }
}

export async function POST(request: Request) {
  const perf = startApiPerf("api.sites.post", request);
  const done = (response: NextResponse) => perf.finalize(response);

  try {
    const user = await perf.measure("auth", () => requireSupabaseUser(request));
    const entitlements = await perf.measure("entitlements", () => getUserEntitlements(user.id));
    const body = (await perf.measure("read_body", () => request.json())) as SiteDeployBody;

    const projectId = String(body.projectId || "").trim();
    const title = String(body.title || "").trim();
    const publishSlug = String(body.publishSlug || "").trim();
    const pageSlug = String(body.pageSlug || "").trim();
    const accessMode = normalizeProjectSiteAccessMode(body.accessMode, entitlements.isPro);
    const seoByPage =
      body.seoByPage && typeof body.seoByPage === "object" && !Array.isArray(body.seoByPage)
        ? (body.seoByPage as Record<string, ProjectSiteSeoEntry>)
        : ({} as Record<string, ProjectSiteSeoEntry>);

    if (!projectId) {
      return done(NextResponse.json({ error: "Project id is required." }, { status: 400 }));
    }
    if (!title) {
      return done(NextResponse.json({ error: "Site title is required." }, { status: 400 }));
    }
    if (!publishSlug) {
      return done(NextResponse.json({ error: "URL slug is required." }, { status: 400 }));
    }

    const result = await perf.measure("deploy", () =>
      deployProjectSiteFromProject({
        userId: user.id,
        projectId,
        title,
        publishSlug,
        pageSlug,
        seoByPage,
        accessMode,
        canUsePrivate: entitlements.isPro,
        request,
      }),
    );

    return done(NextResponse.json({ site: result }, { status: 201 }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Deploy failed.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return done(NextResponse.json(
      { error: unauthorized ? "Unauthorized." : message || "Deploy failed." },
      { status: unauthorized ? 401 : 400 },
    ));
  }
}
