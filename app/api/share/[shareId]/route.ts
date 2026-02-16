import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { pickCmsItemBySlug, pickPreferredCmsItem, renderCmsDynamicPage } from "@/aether/lib/cmsRuntime";
import { fileNameToPageSlug, normalizePageSlug, pageSlugToFileName } from "@/lib/page-path";
import { buildShareCanonicalUrl, normalizeItemSlug, requestedPathSegments } from "@/lib/share-route-helpers";
import { checkRateLimit, getClientIp } from "@/lib/rate-limit";
import { startApiPerf } from "@/lib/server-perf";
import { loadWithServerQueryCache } from "@/lib/server-query-cache";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const SHARE_ROUTE_RATE_LIMIT = {
  limit: 120,
  windowMs: 60_000,
} as const;
const SHARE_PROJECT_LOOKUP_CACHE_TTL_MS = 5_000;

type SharedProjectPayload = {
  id: string;
  name: string;
  files: Array<{ name: string; content: string; type: string }>;
  previewCode: string;
  createdAt: string;
};

export async function GET(
  request: Request,
  { params }: { params: Promise<{ shareId: string }> }
) {
  const perf = startApiPerf("api.share.get", request);
  const done = (response: NextResponse) => perf.finalize(response);
  const { shareId } = await params;
  if (!/^[a-zA-Z0-9_-]{6,128}$/.test(String(shareId || "").trim())) {
    return done(NextResponse.json({ error: "Invalid share id." }, { status: 400 }));
  }
  const clientIp = getClientIp(request);
  const rateLimit = checkRateLimit({
    key: `api:share:${clientIp}`,
    limit: SHARE_ROUTE_RATE_LIMIT.limit,
    windowMs: SHARE_ROUTE_RATE_LIMIT.windowMs,
  });
  if (!rateLimit.allowed) {
    return done(NextResponse.json(
      { error: "Too many requests. Please wait and try again." },
      { status: 429, headers: { "Retry-After": String(rateLimit.retryAfterSeconds) } }
    ));
  }
  const routeSegments = requestedPathSegments(new URL(request.url).searchParams.get("path") || "");
  perf.setMeta("pathSegments", routeSegments.length);

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return done(NextResponse.json(
      { error: "Public share API is not configured." },
      { status: 500 }
    ));
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const projectLookup = await perf.measure("fetch_project", () =>
    loadWithServerQueryCache({
      key: `share:project:v1:${shareId}`,
      ttlMs: SHARE_PROJECT_LOOKUP_CACHE_TTL_MS,
      loader: async () => {
        const { data, error } = await admin
          .from("projects")
          .select("id,name,files,preview_code,created_at,share_id,is_public")
          .eq("share_id", shareId)
          .eq("is_public", true)
          .maybeSingle();
        if (error) throw error;
        return data || null;
      },
    })
  );
  perf.setMeta("projectCacheHit", projectLookup.cacheHit);
  perf.setMeta("projectDeduped", projectLookup.deduped);
  const data = projectLookup.value;

  if (!data) {
    return done(NextResponse.json({ error: "Project not found." }, { status: 404 }));
  }

  const legacyFiles = Array.isArray(data.files)
    ? (data.files as SharedProjectPayload["files"])
    : [];

  const { data: pageRows, error: pageError } = await perf.measure("fetch_project_pages", () =>
    admin
      .from("project_pages")
      .select(
        "page_slug, code, sort_order, updated_at, is_dynamic_page, cms_collection_id, cms_item_slug, seo_cms_title_field, seo_cms_description_field, seo_cms_keywords_field, seo_cms_image_field"
      )
      .eq("project_id", data.id)
      .order("sort_order", { ascending: true })
      .order("updated_at", { ascending: false })
  );

  if (pageError) {
    return done(NextResponse.json({ error: "Unable to load shared project." }, { status: 500 }));
  }

  let finalFiles = legacyFiles;
  let resolvedPreviewHtml: string | null = null;
  if (Array.isArray(pageRows) && pageRows.length > 0) {
    const dynamicCollectionIds = Array.from(
      new Set(
        pageRows
          .filter((row) => Boolean(row.is_dynamic_page && row.cms_collection_id))
          .map((row) => String(row.cms_collection_id))
      )
    );

    const collectionItemsMap = new Map<string, Array<{ data: Record<string, unknown>; is_published: boolean }>>();
    const collectionSlugById = new Map<string, string>();
    if (dynamicCollectionIds.length > 0) {
      const { data: collectionRows, error: collectionError } = await perf.measure("fetch_dynamic_collections", () =>
        admin
          .from("cms_collections")
          .select("id, slug")
          .in("id", dynamicCollectionIds)
      );
      if (collectionError) {
        return done(NextResponse.json({ error: "Unable to load shared project." }, { status: 500 }));
      }
      for (const row of collectionRows || []) {
        const id = String(row.id || "");
        if (!id) continue;
        collectionSlugById.set(id, normalizePageSlug(String(row.slug || "")));
      }

      const { data: itemRows, error: itemError } = await perf.measure("fetch_dynamic_items", () =>
        admin
          .from("cms_items")
          .select("collection_id, data, is_published, updated_at")
          .in("collection_id", dynamicCollectionIds)
          .eq("is_published", true)
          .order("updated_at", { ascending: false })
      );
      if (itemError) {
        return done(NextResponse.json({ error: "Unable to load shared project." }, { status: 500 }));
      }
      for (const row of itemRows || []) {
        const collectionId = String(row.collection_id || "");
        if (!collectionId) continue;
        const existing = collectionItemsMap.get(collectionId) || [];
        existing.push({
          data: (row.data as Record<string, unknown>) || {},
          is_published: Boolean(row.is_published),
        });
        collectionItemsMap.set(collectionId, existing);
      }
    }

    const legacyHtmlBySlug = new Map<string, { name: string; content: string; type: string }>();
    const legacyNonHtml: Array<{ name: string; content: string; type: string }> = [];
    for (const file of legacyFiles) {
      const name = String(file.name || "").trim();
      if (!name) continue;
      if (/\.(html?|HTML?)$/.test(name)) {
        legacyHtmlBySlug.set(fileNameToPageSlug(name), file);
      } else {
        legacyNonHtml.push(file);
      }
    }

    const htmlRenderStartedAt = typeof performance !== "undefined" ? performance.now() : Date.now();
    const htmlFiles: Array<{ name: string; content: string; type: string }> = [];
    const usedSlugs = new Set<string>();
    for (const row of pageRows) {
      const slug = normalizePageSlug(String(row.page_slug || "home"));
      if (usedSlugs.has(slug)) continue;
      usedSlugs.add(slug);

      const legacy = legacyHtmlBySlug.get(slug);
      let html = String(row.code || legacy?.content || "");
      if (row.is_dynamic_page && row.cms_collection_id) {
        const collectionId = String(row.cms_collection_id);
        const collectionSlug = collectionSlugById.get(collectionId) || "";
        const explicitItemSlug = normalizeItemSlug(String(row.cms_item_slug || ""));
        const routePrimary = routeSegments[0] || "";
        const routeItem = routeSegments.length >= 2 ? normalizeItemSlug(routeSegments[1]) : "";
        const routeItemSlug =
          routeItem && (routePrimary === slug || (collectionSlug && routePrimary === collectionSlug))
            ? routeItem
            : "";
        const selectedItemSlug = explicitItemSlug || routeItemSlug || slug;

        const item = pickCmsItemBySlug(
          collectionItemsMap.get(collectionId) || [],
          selectedItemSlug,
          { publishedOnly: true, allowDraftFallback: false }
        ) || pickPreferredCmsItem(collectionItemsMap.get(collectionId) || [], {
          publishedOnly: true,
          allowDraftFallback: false,
        });
        const itemData = (item?.data as Record<string, unknown> | undefined) || null;
        if (itemData) {
          html = renderCmsDynamicPage({
            templateHtml: html,
            itemData,
            bindings: {
              titleField: row.seo_cms_title_field ? String(row.seo_cms_title_field) : null,
              descriptionField: row.seo_cms_description_field ? String(row.seo_cms_description_field) : null,
              keywordsField: row.seo_cms_keywords_field ? String(row.seo_cms_keywords_field) : null,
              imageField: row.seo_cms_image_field ? String(row.seo_cms_image_field) : null,
              canonicalUrl: buildShareCanonicalUrl(
                request,
                shareId,
                collectionSlug && normalizeItemSlug(String(itemData.slug || ""))
                  ? [collectionSlug, normalizeItemSlug(String(itemData.slug || ""))]
                  : (slug === "home" ? [] : [slug])
              ),
            },
          });
        }

        const dynamicRouteMatch =
          routeSegments.length > 0 &&
          (routePrimary === slug || (collectionSlug && routePrimary === collectionSlug));
        if (!resolvedPreviewHtml && dynamicRouteMatch) {
          resolvedPreviewHtml = html;
        }
      } else if (!resolvedPreviewHtml && routeSegments.length > 0 && routeSegments[0] === slug) {
        resolvedPreviewHtml = html;
      }

      htmlFiles.push({
        name: pageSlugToFileName(slug),
        content: html,
        type: "html",
      });
    }

    for (const [slug, legacyFile] of legacyHtmlBySlug.entries()) {
      if (usedSlugs.has(slug)) continue;
      htmlFiles.push({
        name: pageSlugToFileName(slug),
        content: String(legacyFile.content || ""),
        type: "html",
      });
    }
    perf.mark(
      "render_share_html_pages",
      htmlRenderStartedAt
    );

    finalFiles = [...htmlFiles, ...legacyNonHtml];
  }

  const previewCode =
    resolvedPreviewHtml ||
    (routeSegments.length > 0
      ? finalFiles.find((file) => fileNameToPageSlug(file.name) === routeSegments[0])?.content
      : null) ||
    (Array.isArray(pageRows) && pageRows.length > 0
      ? finalFiles.find((file) => file.name.toLowerCase() === "index.html")?.content
      : null) ||
    finalFiles.find((file) => file.name.toLowerCase() === "index.html")?.content ||
    finalFiles.find((file) => /\.(html?|HTML?)$/.test(file.name))?.content ||
    (data.preview_code ?? "");

  const payload: SharedProjectPayload = {
    id: data.id,
    name: data.name,
    files: finalFiles,
    previewCode,
    createdAt: data.created_at ?? new Date().toISOString(),
  };

  return done(NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store",
    },
  }));
}
