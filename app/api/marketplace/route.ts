import { NextResponse } from "next/server";

import {
  createMarketplaceTemplateFromUpload,
  getStudioPublishState,
  isPublishSlugAvailable,
  listMarketplaceTemplates,
  publishStudioTemplateFromProject,
  type StudioPublishSeoEntry,
} from "@/lib/marketplace-supabase";
import { parseListingSort, parseListingTimeframe, parsePositiveInt } from "@/lib/listing-params";
import { isAdminEmailServer } from "@/lib/admin-access";
import { getUserEntitlements } from "@/lib/pro-access";
import { requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const intent = String(url.searchParams.get("intent") || "").trim().toLowerCase();

  if (intent === "slug-check") {
    try {
      await requireSupabaseUser(request);
      const slug = url.searchParams.get("slug") ?? "";
      const projectId = url.searchParams.get("projectId") ?? "";
      const result = await isPublishSlugAvailable({ slug, excludeProjectId: projectId || null });
      return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to check URL.";
      const status = message.toLowerCase().includes("unauthorized") ? 401 : 400;
      return NextResponse.json({ error: message }, { status });
    }
  }

  if (intent === "studio-settings") {
    try {
      const user = await requireSupabaseUser(request);
      const projectId = String(url.searchParams.get("projectId") || "").trim();
      const defaultTitle = String(url.searchParams.get("defaultTitle") || "").trim();
      const defaultPageSlug = String(url.searchParams.get("defaultPageSlug") || "").trim();
      if (!projectId) {
        return NextResponse.json({ error: "Project id is required." }, { status: 400 });
      }

      const entitlements = await getUserEntitlements(user.id);
      const settings = await getStudioPublishState({
        userId: user.id,
        projectId,
        defaultTitle,
        defaultPageSlug,
        canUsePrivate: entitlements.isPro,
      });
      return NextResponse.json({ settings }, { headers: { "Cache-Control": "no-store" } });
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Unable to load publish settings.";
      const status = message.toLowerCase().includes("unauthorized") ? 401 : 400;
      return NextResponse.json({ error: message }, { status });
    }
  }

  const q = url.searchParams.get("q") ?? "";
  const sort = parseListingSort(url.searchParams.get("sort"));
  const time = parseListingTimeframe(url.searchParams.get("time"));
  const page = parsePositiveInt(url.searchParams.get("page"), 1);
  const limit = parsePositiveInt(url.searchParams.get("limit"), 24);

  const { items, hasMore } = await listMarketplaceTemplates({ q, page, limit, sort, time });
  return NextResponse.json(
    { items, page, limit: Math.min(Math.max(limit, 1), 100), hasMore },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const entitlements = await getUserEntitlements(user.id);
    const formData = await request.formData();
    const publishSource = String(formData.get("publish_source") || "").trim().toLowerCase();

    if (publishSource === "studio") {
      const file = formData.get("file");
      const cover = formData.get("cover");
      const favicon = formData.get("seo_favicon");
      const projectId = String(formData.get("project_id") || "").trim();
      const title = String(formData.get("title") || "").trim();
      const author = String(formData.get("author") || "").trim();
      const publishSlug = String(formData.get("publish_slug") || "").trim();
      const pageSlug = String(formData.get("page_slug") || "").trim();
      const seoByPageRaw = String(formData.get("seo_by_page") || "{}").trim();
      const isPrivateRaw = String(formData.get("is_private") || "").trim() === "true";
      const includeWatermark = String(formData.get("include_watermark") || "").trim() !== "false";
      const shareSourceCodeRaw = String(formData.get("share_source_code") || "").trim() !== "false";
      const faviconPageSlug = String(formData.get("seo_favicon_page_slug") || "").trim();

      if (!file || typeof file === "string") {
        return NextResponse.json({ error: "Missing file." }, { status: 400 });
      }
      if (!projectId) {
        return NextResponse.json({ error: "Project id is required." }, { status: 400 });
      }
      if (!title) {
        return NextResponse.json({ error: "Title is required." }, { status: 400 });
      }
      if (!publishSlug) {
        return NextResponse.json({ error: "URL slug is required." }, { status: 400 });
      }

      let seoByPage: Record<string, StudioPublishSeoEntry> = {};
      try {
        const parsed = JSON.parse(seoByPageRaw || "{}") as unknown;
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          seoByPage = parsed as Record<string, StudioPublishSeoEntry>;
        }
      } catch {
        return NextResponse.json({ error: "Invalid SEO payload." }, { status: 400 });
      }

      const isPrivate = entitlements.isPro ? isPrivateRaw : false;
      const shareSourceCode = entitlements.isPro ? shareSourceCodeRaw : true;

      const item = await publishStudioTemplateFromProject({
        userId: user.id,
        projectId,
        file,
        cover: cover instanceof File ? cover : null,
        title,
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
      });

      return NextResponse.json({ item }, { status: 201 });
    }

    if (!isAdminEmailServer(user.email)) {
      return NextResponse.json(
        { error: "Only admin accounts can upload templates right now." },
        { status: 403 }
      );
    }

    const file = formData.get("file");
    const cover = formData.get("cover");
    const screenshots = formData.getAll("screenshots");
    const nameInput = formData.get("name")?.toString() ?? "";
    const description = formData.get("description")?.toString() ?? "";
    const author = formData.get("author")?.toString().trim() ?? "";

    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "Missing file." }, { status: 400 });
    }
    if (!cover || typeof cover === "string") {
      return NextResponse.json({ error: "Cover image is required." }, { status: 400 });
    }

    const item = await createMarketplaceTemplateFromUpload({
      userId: user.id,
      file,
      cover,
      screenshots: screenshots.filter((value): value is File => value instanceof File),
      nameInput,
      description,
      author,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload failed.";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
