import { NextResponse } from "next/server";

import {
  createMarketplaceTemplateFromUpload,
  getStudioPublishState,
  isPublishSlugAvailable,
  listMarketplaceTemplates,
  publishStudioTemplateFromProject,
  type StudioPublishSeoEntry,
} from "@/lib/marketplace-supabase";
import {
  deployProjectSiteFromProject,
  getStudioSiteDeployState,
  isProjectSiteSlugAvailable,
} from "@/lib/project-sites-supabase";
import { isAdminEmailServer } from "@/lib/admin-access";
import { isTemplateCategory, normalizeTemplateCategory } from "@/lib/marketplace-types";
import { parseListingSort, parseListingTimeframe, parsePositiveInt } from "@/lib/listing-params";
import { getUserEntitlements } from "@/lib/pro-access";
import { startApiPerf } from "@/lib/server-perf";
import { loadWithServerQueryCache } from "@/lib/server-query-cache";
import { requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const MARKETPLACE_LIST_CACHE_TTL_MS = 5_000;
const MARKETPLACE_LIST_CACHE_CONTROL = "public, max-age=0, s-maxage=10, stale-while-revalidate=60";

export async function GET(request: Request) {
  const perf = startApiPerf("api.marketplace.get", request);
  const done = (response: NextResponse) => perf.finalize(response);
  const url = new URL(request.url);
  const intent = String(url.searchParams.get("intent") || "").trim().toLowerCase();
  perf.setMeta("intent", intent || "listing");

  if (intent === "slug-check") {
    try {
      const user = await perf.measure("auth", () => requireSupabaseUser(request));
      const slug = url.searchParams.get("slug") ?? "";
      const projectId = url.searchParams.get("projectId") ?? "";
      const entitlements = await perf.measure("entitlements", () => getUserEntitlements(user.id));
      const [publishResult, siteResult] = await perf.measure("slug_check", () =>
        Promise.all([
        isPublishSlugAvailable({ slug, excludeProjectId: projectId || null })
          ,
          isProjectSiteSlugAvailable({ slug, excludeProjectId: projectId || null }),
        ])
      );
      const result = {
        slug: publishResult.slug,
        available: publishResult.available && siteResult.available,
        canUsePrivate: entitlements.isPro,
      };
      return done(NextResponse.json(result, { headers: { "Cache-Control": "no-store" } }));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to check URL.";
      const unauthorized = message.toLowerCase().includes("unauthorized");
      return done(NextResponse.json(
        { error: unauthorized ? "Unauthorized." : "Unable to check URL." },
        { status: unauthorized ? 401 : 400 }
      ));
    }
  }

  if (intent === "studio-settings") {
    try {
      const user = await perf.measure("auth", () => requireSupabaseUser(request));
      const projectId = String(url.searchParams.get("projectId") || "").trim();
      const defaultTitle = String(url.searchParams.get("defaultTitle") || "").trim();
      const defaultPageSlug = String(url.searchParams.get("defaultPageSlug") || "").trim();
      if (!projectId) {
        return done(NextResponse.json({ error: "Project id is required." }, { status: 400 }));
      }

      const entitlements = await perf.measure("entitlements", () => getUserEntitlements(user.id));
      const [settings, siteSettings] = await perf.measure("studio_settings", () =>
        Promise.all([
        getStudioPublishState({
          userId: user.id,
          projectId,
          defaultTitle,
          defaultPageSlug,
          canUsePrivate: entitlements.isPro,
        }),
        getStudioSiteDeployState({
          userId: user.id,
          projectId,
          defaultTitle,
          defaultPageSlug,
          canUsePrivate: entitlements.isPro,
          request,
        }),
        ])
      );
      return done(NextResponse.json({
        settings: {
          ...settings,
          accessMode: siteSettings.accessMode,
          deploymentStatus: siteSettings.deploymentStatus,
          deploymentVersionNumber: siteSettings.deploymentVersionNumber,
          deployedUrl: siteSettings.deployedUrl,
        },
      }, { headers: { "Cache-Control": "no-store" } }));
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to load publish settings.";
      const unauthorized = message.toLowerCase().includes("unauthorized");
      return done(NextResponse.json(
        { error: unauthorized ? "Unauthorized." : "Unable to load publish settings." },
        { status: unauthorized ? 401 : 400 }
      ));
    }
  }

  const q = url.searchParams.get("q") ?? "";
  const categoryParam = String(url.searchParams.get("category") || "").trim();
  const category = isTemplateCategory(categoryParam)
    ? normalizeTemplateCategory(categoryParam)
    : undefined;
  const sort = parseListingSort(url.searchParams.get("sort"));
  const time = parseListingTimeframe(url.searchParams.get("time"));
  const page = parsePositiveInt(url.searchParams.get("page"), 1);
  const limit = parsePositiveInt(url.searchParams.get("limit"), 24);

  const normalizedLimit = Math.min(Math.max(limit, 1), 100);
  const cacheKey = [
    "marketplace:list:v1",
    `q=${encodeURIComponent(q.trim().toLowerCase())}`,
    `category=${category || "all"}`,
    `sort=${sort}`,
    `time=${time}`,
    `page=${page}`,
    `limit=${normalizedLimit}`,
  ].join("|");
  const listResult = await perf.measure("list_templates", () =>
    loadWithServerQueryCache({
      key: cacheKey,
      ttlMs: MARKETPLACE_LIST_CACHE_TTL_MS,
      loader: () => listMarketplaceTemplates({ q, category, page, limit: normalizedLimit, sort, time }),
    })
  );
  perf.setMeta("listCacheHit", listResult.cacheHit);
  perf.setMeta("listDeduped", listResult.deduped);
  const { items, hasMore } = listResult.value;
  return done(NextResponse.json(
    { items, page, limit: normalizedLimit, hasMore },
    { headers: { "Cache-Control": MARKETPLACE_LIST_CACHE_CONTROL } }
  ));
}

export async function POST(request: Request) {
  const perf = startApiPerf("api.marketplace.post", request);
  const done = (response: NextResponse) => perf.finalize(response);
  try {
    const user = await perf.measure("auth", () => requireSupabaseUser(request));
    const entitlements = await perf.measure("entitlements", () => getUserEntitlements(user.id));
    const formData = await perf.measure("read_form_data", () => request.formData());
    const publishSource = String(formData.get("publish_source") || "").trim().toLowerCase();
    perf.setMeta("publishSource", publishSource || "upload");

    if (publishSource === "studio") {
      const file = formData.get("file");
      const cover = formData.get("cover");
      const favicon = formData.get("seo_favicon");
      const projectId = String(formData.get("project_id") || "").trim();
      const title = String(formData.get("title") || "").trim();
      const category = normalizeTemplateCategory(formData.get("category"));
      const author = String(formData.get("author") || "").trim();
      const publishSlug = String(formData.get("publish_slug") || "").trim();
      const pageSlug = String(formData.get("page_slug") || "").trim();
      const seoByPageRaw = String(formData.get("seo_by_page") || "{}").trim();
      const isPrivateRaw = String(formData.get("is_private") || "").trim() === "true";
      const includeWatermark = String(formData.get("include_watermark") || "").trim() !== "false";
      const shareSourceCodeRaw = String(formData.get("share_source_code") || "").trim() !== "false";
      const coverSourceRaw = String(formData.get("cover_source") || "").trim().toLowerCase();
      const faviconPageSlug = String(formData.get("seo_favicon_page_slug") || "").trim();
      const coverSource = coverSourceRaw === "project_thumbnail" ? "project_thumbnail" : null;

      if (!file || typeof file === "string") {
        return done(NextResponse.json({ error: "Missing file." }, { status: 400 }));
      }
      if (!projectId) {
        return done(NextResponse.json({ error: "Project id is required." }, { status: 400 }));
      }
      if (!title) {
        return done(NextResponse.json({ error: "Title is required." }, { status: 400 }));
      }
      if (!publishSlug) {
        return done(NextResponse.json({ error: "URL slug is required." }, { status: 400 }));
      }

      let seoByPage: Record<string, StudioPublishSeoEntry> = {};
      try {
        const parsed = JSON.parse(seoByPageRaw || "{}") as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          seoByPage = parsed as Record<string, StudioPublishSeoEntry>;
        }
      } catch {
        return done(NextResponse.json({ error: "Invalid SEO payload." }, { status: 400 }));
      }

      const isPrivate = entitlements.isPro ? isPrivateRaw : false;
      const shareSourceCode = entitlements.isPro ? shareSourceCodeRaw : true;

      const item = await perf.measure("publish_studio_template", () =>
        publishStudioTemplateFromProject({
          userId: user.id,
          projectId,
          file,
          cover: cover instanceof File ? cover : null,
          coverSource,
          title,
          category,
          author: author || user.email?.split("@")[0] || "You",
          publishSlug,
          pageSlug,
          seoByPage,
          richDescription: "",
          priceCents: null,
          purchaseUrl: null,
          isPrivate,
          includeWatermark,
          shareSourceCode,
          canUsePrivate: entitlements.isPro,
          faviconFile: favicon instanceof File ? favicon : null,
          faviconPageSlug: faviconPageSlug || null,
        })
      );
      const site = await perf.measure("deploy_site", () =>
        deployProjectSiteFromProject({
          userId: user.id,
          projectId,
          title,
          publishSlug,
          pageSlug,
          seoByPage,
          accessMode: isPrivate ? "private" : "public",
          canUsePrivate: entitlements.isPro,
          request,
        })
      );

      return done(NextResponse.json({ item, site }, { status: 201 }));
    }

    const file = formData.get("file");
    const cover = formData.get("cover");
    const screenshots = formData.getAll("screenshots");
    const nameInput = formData.get("name")?.toString() ?? "";
    const category = normalizeTemplateCategory(formData.get("category"));
    const description = formData.get("description")?.toString() ?? "";
    const author = formData.get("author")?.toString().trim() ?? "";

    if (!isAdminEmailServer(user.email)) {
      return done(NextResponse.json({ error: "Forbidden." }, { status: 403 }));
    }

    if (!file || typeof file === "string") {
      return done(NextResponse.json({ error: "Missing file." }, { status: 400 }));
    }
    if (!cover || typeof cover === "string") {
      return done(NextResponse.json({ error: "Cover image is required." }, { status: 400 }));
    }

    const item = await perf.measure("create_marketplace_template_upload", () =>
      createMarketplaceTemplateFromUpload({
        userId: user.id,
        file,
        cover,
        screenshots: screenshots.filter((value): value is File => value instanceof File),
        nameInput,
        category,
        description,
        author,
      })
    );

    return done(NextResponse.json({ item }, { status: 201 }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload failed.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return done(NextResponse.json(
      { error: unauthorized ? "Unauthorized." : "Upload failed." },
      { status: unauthorized ? 401 : 400 }
    ));
  }
}
