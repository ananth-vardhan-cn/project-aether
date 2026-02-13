import { NextResponse } from "next/server";

import { AccessError, enforceGate, getMarketplaceTemplateGate } from "@/lib/access-gating";
import type { TemplateFileEntry, TemplateManifest } from "@/lib/marketplace-types";
import { getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";
import { getUserEntitlements } from "@/lib/pro-access";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const FREE_PAGE_LIMIT = 2;
const PRO_PAGE_LIMIT = 100;
const MARKETPLACE_BUCKET = "marketplace";

type TemplateRow = Record<string, unknown>;
type SourceProjectRow = Record<string, unknown>;
type SourcePageRow = Record<string, unknown>;
type SourceCollectionRow = Record<string, unknown>;
type SourceFieldRow = Record<string, unknown>;
type SourceItemRow = Record<string, unknown>;

type ProjectFile = {
  name: string;
  content: string;
  type: "html" | "css" | "javascript" | "typescript" | "json";
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNullableString(value: unknown) {
  const next = asString(value).trim();
  return next ? next : null;
}

function asNumber(value: unknown, fallback = 0) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function asBoolean(value: unknown, fallback = false) {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (lower === "true") return true;
    if (lower === "false") return false;
  }
  return fallback;
}

function normalizeFilePath(filePath: string) {
  const slash = String(filePath || "").replace(/\\/g, "/").trim();
  if (!slash) return "";
  return slash.replace(/^\.?\/*/, "").replace(/\/{2,}/g, "/");
}

function inferProjectFileType(filePath: string): ProjectFile["type"] {
  const ext = normalizeFilePath(filePath).split(".").pop()?.toLowerCase();
  switch (ext) {
    case "css":
      return "css";
    case "json":
      return "json";
    case "js":
    case "jsx":
      return "javascript";
    case "ts":
    case "tsx":
      return "typescript";
    case "html":
    case "htm":
      return "html";
    default:
      return "typescript";
  }
}

function isHtmlPath(filePath: string) {
  const lower = normalizeFilePath(filePath).toLowerCase();
  return lower.endsWith(".html") || lower.endsWith(".htm");
}

function normalizePageSlug(value: string) {
  const normalized = String(value || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9/_:-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[-/]+|[-/]+$/g, "");
  return normalized || "home";
}

function filePathToPageSlug(filePath: string) {
  const normalized = normalizeFilePath(filePath).toLowerCase();
  if (!normalized) return "home";
  if (normalized === "index.html" || normalized === "index.htm") return "home";
  const withoutExt = normalized.replace(/\.(html|htm)$/i, "");
  return normalizePageSlug(withoutExt || "home");
}

function pageSlugToFileName(pageSlug: string) {
  const normalized = normalizePageSlug(pageSlug);
  return normalized === "home" ? "index.html" : `${normalized}.html`;
}

function labelFromSlug(slug: string) {
  if (slug === "home") return "Home";
  const parts = slug
    .split(/[-_/]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  return parts.join(" ") || "Page";
}

function dedupeProjectFiles(files: ProjectFile[]) {
  const map = new Map<string, ProjectFile>();
  for (const file of files) {
    const normalizedName = normalizeFilePath(file.name);
    if (!normalizedName) continue;
    map.set(normalizedName, {
      name: normalizedName,
      content: asString(file.content),
      type: file.type,
    });
  }
  return Array.from(map.values());
}

function parseProjectFiles(raw: unknown): ProjectFile[] {
  if (!Array.isArray(raw)) return [];
  return dedupeProjectFiles(
    raw
      .map((entry) => {
        const row = (entry || {}) as Record<string, unknown>;
        const name = normalizeFilePath(asString(row.name || ""));
        if (!name) return null;
        return {
          name,
          content: asString(row.content || ""),
          type: inferProjectFileType(name),
        } satisfies ProjectFile;
      })
      .filter((entry): entry is ProjectFile => Boolean(entry))
  );
}

function injectBaseHref(html: string, baseHref: string) {
  const source = asString(html);
  if (!source.trim()) return source;
  if (/<base\b/i.test(source)) return source;

  const baseTag = `<base href="${baseHref}">`;
  const headOpen = source.match(/<head\b[^>]*>/i);
  if (headOpen && headOpen.index != null) {
    const insertAt = headOpen.index + headOpen[0].length;
    return `${source.slice(0, insertAt)}${baseTag}${source.slice(insertAt)}`;
  }

  const htmlOpen = source.match(/<html\b[^>]*>/i);
  if (htmlOpen && htmlOpen.index != null) {
    const insertAt = htmlOpen.index + htmlOpen[0].length;
    return `${source.slice(0, insertAt)}<head>${baseTag}</head>${source.slice(insertAt)}`;
  }

  return `<!doctype html><html><head>${baseTag}</head><body>${source}</body></html>`;
}

function pickPreviewCode(files: ProjectFile[], entryPath: string | null, fallback: string) {
  const normalizedEntry = normalizeFilePath(entryPath || "");
  if (normalizedEntry) {
    const entryFile = files.find((file) => normalizeFilePath(file.name) === normalizedEntry);
    if (entryFile?.content?.trim()) return entryFile.content;
  }
  const indexFile = files.find((file) => normalizeFilePath(file.name).toLowerCase() === "index.html");
  if (indexFile?.content?.trim()) return indexFile.content;
  const firstHtml = files.find((file) => isHtmlPath(file.name));
  if (firstHtml?.content?.trim()) return firstHtml.content;
  return asString(fallback || "");
}

function coerceManifest(value: unknown): TemplateManifest | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const filesRaw = Array.isArray(row.files) ? row.files : [];
  const files = filesRaw
    .map((entry) => {
      const file = (entry || {}) as Record<string, unknown>;
      const filePath = normalizeFilePath(asString(file.path || ""));
      if (!filePath) return null;
      const type = asString(file.type || "").toLowerCase() === "binary" ? "binary" : "text";
      return {
        path: filePath,
        size: asNumber(file.size, 0),
        extension: asString(file.extension || ""),
        type,
      } satisfies TemplateFileEntry;
    })
    .filter((entry): entry is TemplateFileEntry => Boolean(entry));

  return {
    slug: asString(row.slug || ""),
    entryPath: asNullableString(row.entryPath) || undefined,
    files,
  };
}

function buildPagesFromFiles(files: ProjectFile[], entryPath: string | null, previewCode: string) {
  const htmlBySlug = new Map<string, { slug: string; code: string }>();
  for (const file of files) {
    if (!isHtmlPath(file.name)) continue;
    const slug = filePathToPageSlug(file.name);
    if (!htmlBySlug.has(slug)) {
      htmlBySlug.set(slug, { slug, code: file.content || "" });
    }
  }

  if (htmlBySlug.size === 0 && previewCode.trim()) {
    return {
      rows: [
        {
          name: "Home",
          page_slug: "home",
          code: previewCode,
          sort_order: 0,
          is_dynamic_page: false,
        },
      ],
      homePageSlug: "home",
    };
  }

  const entrySlug = entryPath && isHtmlPath(entryPath) ? filePathToPageSlug(entryPath) : null;
  const ordered = Array.from(htmlBySlug.values()).sort((a, b) => {
    if (entrySlug && a.slug === entrySlug && b.slug !== entrySlug) return -1;
    if (entrySlug && b.slug === entrySlug && a.slug !== entrySlug) return 1;
    if (a.slug === "home" && b.slug !== "home") return -1;
    if (b.slug === "home" && a.slug !== "home") return 1;
    return a.slug.localeCompare(b.slug);
  });

  const rows = ordered.map((page, index) => ({
    name: labelFromSlug(page.slug),
    page_slug: page.slug,
    code: page.code || "",
    sort_order: index,
    is_dynamic_page: false,
  }));
  const homePageSlug = rows.find((row) => row.page_slug === "home")?.page_slug || rows[0]?.page_slug || "home";
  return { rows, homePageSlug };
}

function mapTemplatePrivateAccess(template: TemplateRow, userId: string) {
  const isOwner = asString(template.created_by || "").trim() === userId;
  const isPublic = asBoolean(template.is_public, true);
  const shareSourceCode = asBoolean(template.share_source_code, true);
  if (isOwner) {
    return { allowed: true as const };
  }
  if (isPublic && shareSourceCode) {
    return { allowed: true as const };
  }
  return { allowed: false as const };
}

async function fetchTemplateBySlug(slug: string): Promise<TemplateRow | null> {
  const admin = getSupabaseAdminClient() as any;
  const { data, error } = await admin
    .from("marketplace_templates")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  return (data || null) as TemplateRow | null;
}

async function cloneCmsData(args: {
  sourceProjectId: string;
  targetProjectId: string;
}): Promise<Map<string, string>> {
  const admin = getSupabaseAdminClient() as any;
  const { sourceProjectId, targetProjectId } = args;

  const { data: sourceCollectionsData, error: sourceCollectionsError } = await admin
    .from("cms_collections")
    .select("id,name,slug,created_at")
    .eq("project_id", sourceProjectId)
    .order("created_at", { ascending: true });
  if (sourceCollectionsError) throw sourceCollectionsError;
  const sourceCollections = (sourceCollectionsData || []) as SourceCollectionRow[];
  if (!sourceCollections.length) return new Map<string, string>();

  const sourceCollectionIds = sourceCollections
    .map((collection) => asString(collection.id || "").trim())
    .filter(Boolean);

  const [sourceFieldsRes, sourceItemsRes] = await Promise.all([
    sourceCollectionIds.length
      ? admin
          .from("cms_fields")
          .select("id,collection_id,name,slug,field_type,options,is_required,sort_order")
          .in("collection_id", sourceCollectionIds)
          .order("sort_order", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
    sourceCollectionIds.length
      ? admin
          .from("cms_items")
          .select("id,collection_id,data,is_published,created_at")
          .in("collection_id", sourceCollectionIds)
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (sourceFieldsRes.error) throw sourceFieldsRes.error;
  if (sourceItemsRes.error) throw sourceItemsRes.error;

  const sourceFields = (sourceFieldsRes.data || []) as SourceFieldRow[];
  const sourceItems = (sourceItemsRes.data || []) as SourceItemRow[];
  const collectionIdMap = new Map<string, string>();

  for (const sourceCollection of sourceCollections) {
    const sourceCollectionId = asString(sourceCollection.id || "").trim();
    if (!sourceCollectionId) continue;
    const { data: insertedCollection, error: insertCollectionError } = await admin
      .from("cms_collections")
      .insert({
        project_id: targetProjectId,
        name: asString(sourceCollection.name || "") || "Collection",
        slug: asString(sourceCollection.slug || "") || "collection",
      })
      .select("id")
      .single();
    if (insertCollectionError) throw insertCollectionError;
    const targetCollectionId = asString((insertedCollection as Record<string, unknown>).id || "").trim();
    if (!targetCollectionId) continue;
    collectionIdMap.set(sourceCollectionId, targetCollectionId);

    // `cms_collections` insert auto-creates default fields; remove them before cloning exact schema.
    const { error: clearFieldsError } = await admin
      .from("cms_fields")
      .delete()
      .eq("collection_id", targetCollectionId);
    if (clearFieldsError) throw clearFieldsError;
  }

  const fieldRows = sourceFields
    .map((field) => {
      const sourceCollectionId = asString(field.collection_id || "").trim();
      const targetCollectionId = collectionIdMap.get(sourceCollectionId);
      if (!targetCollectionId) return null;
      return {
        collection_id: targetCollectionId,
        name: asString(field.name || "") || "Field",
        slug: asString(field.slug || "") || "field",
        field_type: asString(field.field_type || "") || "text",
        options: (field.options || {}) as Record<string, unknown>,
        is_required: asBoolean(field.is_required, false),
        sort_order: asNumber(field.sort_order, 0),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  if (fieldRows.length) {
    const { error: insertFieldsError } = await admin.from("cms_fields").insert(fieldRows);
    if (insertFieldsError) throw insertFieldsError;
  }

  const itemRows = sourceItems
    .map((item) => {
      const sourceCollectionId = asString(item.collection_id || "").trim();
      const targetCollectionId = collectionIdMap.get(sourceCollectionId);
      if (!targetCollectionId) return null;
      return {
        collection_id: targetCollectionId,
        data: (item.data || {}) as Record<string, unknown>,
        is_published: asBoolean(item.is_published, false),
      };
    })
    .filter((entry): entry is NonNullable<typeof entry> => Boolean(entry));
  if (itemRows.length) {
    const { error: insertItemsError } = await admin.from("cms_items").insert(itemRows);
    if (insertItemsError) throw insertItemsError;
  }

  return collectionIdMap;
}

async function cloneFromSourceProject(args: {
  template: TemplateRow;
  userId: string;
  pageLimit: number;
}): Promise<{ projectId: string; homePageSlug: string }> {
  const admin = getSupabaseAdminClient() as any;
  const sourceProjectId = asString(args.template.source_project_id || "").trim();
  if (!sourceProjectId) throw new Error("Missing source project.");

  const [sourceProjectRes, sourcePagesRes] = await Promise.all([
    admin
      .from("projects")
      .select("id,name,files,preview_code")
      .eq("id", sourceProjectId)
      .maybeSingle(),
    admin
      .from("project_pages")
      .select(
        "name,page_slug,code,sort_order,is_dynamic_page,cms_collection_id,image_320w,image_800w,image_1600w,seo_cms_title_field,seo_cms_description_field,seo_cms_keywords_field,seo_cms_image_field,transition_type,transition_duration_ms,transition_easing,transition_distance,cms_item_slug"
      )
      .eq("project_id", sourceProjectId)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);
  if (sourceProjectRes.error) throw sourceProjectRes.error;
  if (sourcePagesRes.error) throw sourcePagesRes.error;

  const sourceProject = (sourceProjectRes.data || null) as SourceProjectRow | null;
  if (!sourceProject) throw new Error("Template source project not found.");

  const sourcePages = (sourcePagesRes.data || []) as SourcePageRow[];
  if (sourcePages.length > args.pageLimit) {
    throw new Error(`This template has ${sourcePages.length} pages. Your plan supports up to ${args.pageLimit} pages per project.`);
  }

  let sourceFiles = parseProjectFiles(sourceProject.files);
  if (!sourceFiles.length && sourcePages.length) {
    sourceFiles = sourcePages.map((page) => {
      const slug = normalizePageSlug(asString(page.page_slug || "home"));
      return {
        name: pageSlugToFileName(slug),
        content: asString(page.code || ""),
        type: "html",
      } satisfies ProjectFile;
    });
  }
  sourceFiles = dedupeProjectFiles(sourceFiles);

  const previewCode = pickPreviewCode(
    sourceFiles,
    null,
    asString(sourceProject.preview_code || "")
  );

  const projectName =
    asString(args.template.name || "").trim() ||
    asString(sourceProject.name || "").trim() ||
    "Remixed Template";

  const { data: insertedProjectData, error: insertProjectError } = await admin
    .from("projects")
    .insert({
      user_id: args.userId,
      name: projectName,
      files: sourceFiles,
      preview_code: previewCode,
      messages: [],
    })
    .select("id")
    .single();
  if (insertProjectError) throw insertProjectError;
  const projectId = asString((insertedProjectData as Record<string, unknown>).id || "").trim();
  if (!projectId) throw new Error("Failed to create remix project.");

  try {
    const collectionIdMap = await cloneCmsData({
      sourceProjectId,
      targetProjectId: projectId,
    });

    if (sourcePages.length) {
      const pageRows = sourcePages.map((page, index) => {
        const sourceCollectionId = asNullableString(page.cms_collection_id);
        const targetCollectionId = sourceCollectionId ? collectionIdMap.get(sourceCollectionId) || null : null;
        return {
          project_id: projectId,
          name: asString(page.name || "") || "Page",
          page_slug: normalizePageSlug(asString(page.page_slug || "home")),
          code: asString(page.code || ""),
          sort_order: asNumber(page.sort_order, index),
          is_dynamic_page: asBoolean(page.is_dynamic_page, false),
          cms_collection_id: targetCollectionId,
          image_320w: asNullableString(page.image_320w),
          image_800w: asNullableString(page.image_800w),
          image_1600w: asNullableString(page.image_1600w),
          seo_cms_title_field: asNullableString(page.seo_cms_title_field),
          seo_cms_description_field: asNullableString(page.seo_cms_description_field),
          seo_cms_keywords_field: asNullableString(page.seo_cms_keywords_field),
          seo_cms_image_field: asNullableString(page.seo_cms_image_field),
          transition_type: asString(page.transition_type || "") || "Instant",
          transition_duration_ms: asNumber(page.transition_duration_ms, 300),
          transition_easing: asString(page.transition_easing || "") || "Ease In Out",
          transition_distance: asNumber(page.transition_distance, 12),
          cms_item_slug: asNullableString(page.cms_item_slug),
        };
      });
      const { error: insertPagesError } = await admin.from("project_pages").insert(pageRows);
      if (insertPagesError) throw insertPagesError;
    } else {
      const { rows: pageRows } = buildPagesFromFiles(sourceFiles, null, previewCode);
      if (pageRows.length > args.pageLimit) {
        throw new Error(`This template has ${pageRows.length} pages. Your plan supports up to ${args.pageLimit} pages per project.`);
      }
      if (pageRows.length) {
        const { error: insertPagesError } = await admin.from("project_pages").insert(
          pageRows.map((row) => ({ ...row, project_id: projectId }))
        );
        if (insertPagesError) throw insertPagesError;
      }
    }
  } catch (err: unknown) {
    await admin.from("projects").delete().eq("id", projectId).eq("user_id", args.userId);
    throw err;
  }

  const homePageSlug =
    sourcePages.find((page) => normalizePageSlug(asString(page.page_slug || "")) === "home")
      ? "home"
      : normalizePageSlug(asString(sourcePages[0]?.page_slug || "home"));
  return { projectId, homePageSlug };
}

async function cloneFromManifest(args: {
  template: TemplateRow;
  userId: string;
  slug: string;
  pageLimit: number;
}): Promise<{ projectId: string; homePageSlug: string }> {
  const admin = getSupabaseAdminClient() as any;
  const manifest = coerceManifest(args.template.manifest);
  if (!manifest || !Array.isArray(manifest.files) || manifest.files.length === 0) {
    throw new Error("Template manifest is unavailable for remix.");
  }

  const textFiles = manifest.files
    .filter((entry) => entry.type === "text")
    .map((entry) => ({ ...entry, path: normalizeFilePath(entry.path) }))
    .filter((entry) => Boolean(entry.path));
  if (!textFiles.length) {
    throw new Error("Template has no remixable source files.");
  }

  const storagePaths = getMarketplaceStoragePaths(args.slug);
  const baseHref = `/api/marketplace/${encodeURIComponent(args.slug)}/asset/`;
  const downloaded = await Promise.all(
    textFiles.map(async (entry) => {
      const storagePath = `${storagePaths.filesPrefix}/${entry.path}`;
      const { data, error } = await admin.storage.from(MARKETPLACE_BUCKET).download(storagePath);
      if (error || !data) return null;
      const raw = Buffer.from(await data.arrayBuffer()).toString("utf-8");
      const content = isHtmlPath(entry.path) ? injectBaseHref(raw, baseHref) : raw;
      return {
        name: entry.path,
        content,
        type: inferProjectFileType(entry.path),
      } satisfies ProjectFile;
    })
  );

  const files = dedupeProjectFiles(downloaded.filter((entry): entry is ProjectFile => Boolean(entry)));
  if (!files.length) {
    throw new Error("Template files are unavailable for remix.");
  }

  const entryPath = asNullableString(manifest.entryPath) || asNullableString(args.template.entry_path);
  const previewCode = pickPreviewCode(files, entryPath, "");
  const { rows: pageRows, homePageSlug } = buildPagesFromFiles(files, entryPath, previewCode);
  if (!pageRows.length) {
    throw new Error("Template has no HTML pages to remix.");
  }
  if (pageRows.length > args.pageLimit) {
    throw new Error(`This template has ${pageRows.length} pages. Your plan supports up to ${args.pageLimit} pages per project.`);
  }

  const projectName = asString(args.template.name || "").trim() || "Remixed Template";
  const { data: insertedProjectData, error: insertProjectError } = await admin
    .from("projects")
    .insert({
      user_id: args.userId,
      name: projectName,
      files,
      preview_code: previewCode,
      messages: [],
    })
    .select("id")
    .single();
  if (insertProjectError) throw insertProjectError;
  const projectId = asString((insertedProjectData as Record<string, unknown>).id || "").trim();
  if (!projectId) throw new Error("Failed to create remix project.");

  try {
    const { error: insertPagesError } = await admin.from("project_pages").insert(
      pageRows.map((row) => ({ ...row, project_id: projectId }))
    );
    if (insertPagesError) throw insertPagesError;
  } catch (err: unknown) {
    await admin.from("projects").delete().eq("id", projectId).eq("user_id", args.userId);
    throw err;
  }

  return { projectId, homePageSlug };
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const normalizedSlug = asString(slug).trim().toLowerCase();
  if (!normalizedSlug) {
    return NextResponse.json({ error: "Template slug is required." }, { status: 400 });
  }

  try {
    const user = await requireSupabaseUser(request);
    const gate = await getMarketplaceTemplateGate(normalizedSlug);
    if (!gate) {
      return NextResponse.json({ error: "Template not found." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const template = await fetchTemplateBySlug(normalizedSlug);
    if (!template) {
      return NextResponse.json({ error: "Template not found." }, { status: 404 });
    }

    const access = mapTemplatePrivateAccess(template, user.id);
    if (!access.allowed) {
      return NextResponse.json(
        { error: "This template is private and source remix is disabled." },
        { status: 403 }
      );
    }

    const entitlements = await getUserEntitlements(user.id);
    const pageLimit = entitlements.isPro ? PRO_PAGE_LIMIT : FREE_PAGE_LIMIT;

    let remixResult: { projectId: string; homePageSlug: string };
    const sourceProjectId = asString(template.source_project_id || "").trim();
    if (sourceProjectId) {
      remixResult = await cloneFromSourceProject({
        template,
        userId: user.id,
        pageLimit,
      });
    } else {
      remixResult = await cloneFromManifest({
        template,
        userId: user.id,
        slug: normalizedSlug,
        pageLimit,
      });
    }

    try {
      const admin = getSupabaseAdminClient() as any;
      await (admin as any).rpc("increment_marketplace_template_remixes", { p_slug: normalizedSlug });
      await (admin as any).rpc("increment_marketplace_template_downloads", { p_slug: normalizedSlug });
    } catch {
      // best effort analytics
    }

    return NextResponse.json(
      {
        projectId: remixResult.projectId,
        homePageSlug: remixResult.homePageSlug,
        homePageFileName: pageSlugToFileName(remixResult.homePageSlug),
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Failed to remix template.";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
