import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { pickPreferredCmsItem, renderCmsDynamicPage } from "@/aether/lib/cmsRuntime";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SharedProjectPayload = {
  id: string;
  name: string;
  files: Array<{ name: string; content: string; type: string }>;
  previewCode: string;
  createdAt: string;
};

function normalizePageSlug(input: string) {
  const value = String(input || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9/_:-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[-/]+|[-/]+$/g, "");
  return value || "home";
}

function pageSlugToFileName(slug: string) {
  const normalized = normalizePageSlug(slug);
  return normalized === "home" ? "index.html" : `${normalized}.html`;
}

function fileNameToPageSlug(fileName: string) {
  const raw = String(fileName || "").trim().toLowerCase();
  if (!raw) return "home";
  if (raw === "index.html" || raw === "index.htm") return "home";
  return normalizePageSlug(raw.replace(/\.(html|htm)$/i, ""));
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ shareId: string }> }
) {
  const { shareId } = await params;

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey =
    process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SERVICE_KEY;

  if (!supabaseUrl || !serviceRoleKey) {
    return NextResponse.json(
      {
        error:
          "Public share API is not configured. Set SUPABASE_SERVICE_ROLE_KEY on the server.",
      },
      { status: 500 }
    );
  }

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await admin
    .from("projects")
    .select("id,name,files,preview_code,created_at,share_id,is_public")
    .eq("share_id", shareId)
    .eq("is_public", true)
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: error.message }, { status: 500 });
  }

  if (!data) {
    return NextResponse.json({ error: "Project not found." }, { status: 404 });
  }

  const legacyFiles = Array.isArray(data.files)
    ? (data.files as SharedProjectPayload["files"])
    : [];

  const { data: pageRows, error: pageError } = await admin
    .from("project_pages")
    .select(
      "page_slug, code, sort_order, updated_at, is_dynamic_page, cms_collection_id, seo_cms_title_field, seo_cms_description_field, seo_cms_keywords_field, seo_cms_image_field"
    )
    .eq("project_id", data.id)
    .order("sort_order", { ascending: true })
    .order("updated_at", { ascending: false });

  if (pageError) {
    return NextResponse.json({ error: pageError.message }, { status: 500 });
  }

  let finalFiles = legacyFiles;
  if (Array.isArray(pageRows) && pageRows.length > 0) {
    const dynamicCollectionIds = Array.from(
      new Set(
        pageRows
          .filter((row) => Boolean(row.is_dynamic_page && row.cms_collection_id))
          .map((row) => String(row.cms_collection_id))
      )
    );

    const collectionItemsMap = new Map<string, Array<{ data: Record<string, unknown>; is_published: boolean }>>();
    if (dynamicCollectionIds.length > 0) {
      const { data: itemRows, error: itemError } = await admin
        .from("cms_items")
        .select("collection_id, data, is_published, updated_at")
        .in("collection_id", dynamicCollectionIds)
        .order("updated_at", { ascending: false });
      if (itemError) {
        return NextResponse.json({ error: itemError.message }, { status: 500 });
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
        const item = pickPreferredCmsItem(collectionItemsMap.get(collectionId) || []);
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
            },
          });
        }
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

    finalFiles = [...htmlFiles, ...legacyNonHtml];
  }

  const previewCode =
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

  return NextResponse.json(payload, {
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
