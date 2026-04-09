import 'server-only';

import AdmZip from "adm-zip";
import path from "path";

import type {
  MarketplaceTemplate,
  TemplateCategory,
  TemplatePageMeta,
  TemplateFileEntry,
  TemplateManifest,
} from "@/lib/marketplace-types";
import {
  inferTemplateCategory,
  normalizeTemplateCategory,
} from "@/lib/marketplace-types";
import type { ListingSort, ListingTimeframe } from "@/lib/listing-params";
import { getTimeCutoffIso } from "@/lib/listing-params";
import { slugify } from "@/lib/slugify";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { resolvePaidTier } from "@/lib/paid-tier";
import {
  buildTemplateDetailSnapshot,
  coerceTemplateDetailSnapshot,
} from "@/lib/template-detail";
import { coerceTemplateFilePath } from "@/lib/storage-path-guards";
import { encodeCardThumbWebp } from "@/lib/image-derivatives";
import { summarizeBuildSummary } from "@/lib/build-summary";
import type { SupabaseDatabase } from "@/lib/supabase-types";

const MARKETPLACE_BUCKET = "marketplace";
const AETHER_ASSETS_BUCKET = "aether-assets";
const TEMPLATE_PREFIX = "templates";
const MAX_STUDIO_HTML_BYTES = 10 * 1024 * 1024;
const MARKETPLACE_LIST_SELECT_WITH_CATEGORY =
  "id,created_by,slug,name,category,description,author,premium,price_cents,purchase_url,is_private,share_source_code,views_count,remixes_count,downloads_count,created_at,updated_at,file_count,size_bytes,entry_path,cover_path,screenshot_paths";
const MARKETPLACE_LIST_SELECT_NO_CATEGORY =
  "id,created_by,slug,name,description,author,premium,price_cents,purchase_url,is_private,share_source_code,views_count,remixes_count,downloads_count,created_at,updated_at,file_count,size_bytes,entry_path,cover_path,screenshot_paths";
const MARKETPLACE_LIST_SELECT_WITH_CATEGORY_AND_PROFILE =
  `${MARKETPLACE_LIST_SELECT_WITH_CATEGORY},profiles:created_by(full_name,avatar_url)`;
const MARKETPLACE_LIST_SELECT_NO_CATEGORY_AND_PROFILE =
  `${MARKETPLACE_LIST_SELECT_NO_CATEGORY},profiles:created_by(full_name,avatar_url)`;
const MARKETPLACE_COMPAT_SELECT_WITH_CATEGORY =
  "id,created_by,slug,name,category,description,author,created_at,updated_at,file_count,size_bytes,entry_path,cover_path,screenshot_paths";
const MARKETPLACE_COMPAT_SELECT_NO_CATEGORY =
  "id,created_by,slug,name,description,author,created_at,updated_at,file_count,size_bytes,entry_path,cover_path,screenshot_paths";
const MARKETPLACE_COMPAT_SELECT_WITH_CATEGORY_AND_PROFILE =
  `${MARKETPLACE_COMPAT_SELECT_WITH_CATEGORY},profiles:created_by(full_name,avatar_url)`;
const MARKETPLACE_COMPAT_SELECT_NO_CATEGORY_AND_PROFILE =
  `${MARKETPLACE_COMPAT_SELECT_NO_CATEGORY},profiles:created_by(full_name,avatar_url)`;

export type StudioPublishSeoEntry = {
  title?: string;
  keywords?: string;
  description?: string;
  faviconPath?: string;
};

export type StudioPublishPreviewImageSource = "listing" | "project_thumbnail";
type MarketplaceTemplateInsert =
  SupabaseDatabase["public"]["Tables"]["marketplace_templates"]["Insert"];

export type StudioPublishState = {
  publishSlug: string;
  title: string;
  category: TemplateCategory;
  pageSlug: string;
  seoByPage: Record<string, StudioPublishSeoEntry>;
  richDescription: string;
  price: string;
  purchaseUrl: string;
  isPrivate: boolean;
  includeWatermark: boolean;
  shareSourceCode: boolean;
  canUsePrivate: boolean;
  previewImageUrl?: string;
  previewImageSource?: StudioPublishPreviewImageSource;
};

function getContentType(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".html":
    case ".htm":
      return "text/html; charset=utf-8";
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
    case ".mjs":
      return "text/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".gif":
      return "image/gif";
    case ".webp":
      return "image/webp";
    case ".ico":
      return "image/x-icon";
    case ".woff":
      return "font/woff";
    case ".woff2":
      return "font/woff2";
    case ".ttf":
      return "font/ttf";
    case ".eot":
      return "application/vnd.ms-fontobject";
    case ".mp4":
      return "video/mp4";
    case ".mp3":
      return "audio/mpeg";
    case ".pdf":
      return "application/pdf";
    case ".zip":
      return "application/zip";
    default:
      return "application/octet-stream";
  }
}

function normalizeStorageObjectPath(value: unknown) {
  const normalized = asString(value).trim().replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || normalized.includes("\\")) return "";
  return normalized;
}

function getPublicStorageUrl(bucket: string, storagePath: string) {
  const normalizedPath = normalizeStorageObjectPath(storagePath);
  if (!normalizedPath) return null;
  try {
    const admin = getSupabaseAdminClient();
    const { data } = admin.storage.from(bucket).getPublicUrl(normalizedPath);
    const publicUrl = asString(data?.publicUrl || "").trim();
    return publicUrl || null;
  } catch {
    return null;
  }
}

function normalizeAllowedImageExtension(extension: string) {
  const normalized = String(extension || "").trim().toLowerCase();
  if (!isAllowedImageExtension(normalized)) return null;
  return normalized === ".jpeg" ? ".jpg" : normalized;
}

function getAllowedImageExtensionFromPath(filePath: string) {
  return normalizeAllowedImageExtension(path.extname(filePath));
}

async function buildMarketplaceCoverPaths(args: {
  uploadBytes: (storagePath: string, bytes: Buffer) => Promise<void>;
  mediaPrefix: string;
  imageBytes: Buffer;
  imageExtension: string;
}) {
  const normalizedExtension = normalizeAllowedImageExtension(args.imageExtension);
  if (!normalizedExtension) {
    throw new Error("Preview image must be PNG, JPG, WEBP, or GIF.");
  }

  const coverOriginalPath = `${args.mediaPrefix}/cover-orig${normalizedExtension}`;
  const coverThumbPath = `${args.mediaPrefix}/cover_600w.webp`;

  await args.uploadBytes(coverOriginalPath, args.imageBytes);
  let coverPath = coverThumbPath;
  try {
    const thumbBytes = await encodeCardThumbWebp(args.imageBytes, { fit: "contain" });
    await args.uploadBytes(coverThumbPath, thumbBytes);
  } catch {
    // If conversion fails, fall back to the original image for the listing cover.
    coverPath = coverOriginalPath;
  }

  return {
    coverPath,
    coverOriginalPath,
  };
}

async function loadProjectThumbnailCoverCandidate(
  admin: ReturnType<typeof getSupabaseAdminClient>,
  thumbnailPathInput: unknown,
) {
  const thumbnailPath = normalizeStorageObjectPath(thumbnailPathInput);
  if (!thumbnailPath) return null;

  const extension = getAllowedImageExtensionFromPath(thumbnailPath);
  if (!extension) return null;

  const { data, error } = await admin.storage.from(AETHER_ASSETS_BUCKET).download(thumbnailPath);
  if (error || !data) return null;

  return {
    bytes: Buffer.from(await data.arrayBuffer()),
    extension,
  };
}

function selectEntryPath(files: TemplateFileEntry[]) {
  if (!files.length) return undefined;
  const htmlFiles = files.filter((file) => file.path.toLowerCase().endsWith(".html"));
  if (!htmlFiles.length) return undefined;
  const exact = htmlFiles.find((file) => file.path.toLowerCase() === "index.html");
  if (exact) return exact.path;
  return htmlFiles.sort(
    (a, b) => a.path.split("/").length - b.path.split("/").length
  )[0]?.path;
}

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNumber(value: unknown) {
  if (typeof value === "number") return value;
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

function asNullableNumber(value: unknown) {
  if (value == null) return null;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function asNullableString(value: unknown) {
  const s = asString(value).trim();
  return s ? s : null;
}

function asStringArray(value: unknown) {
  return Array.isArray(value) ? value.map((v) => asString(v)).filter(Boolean) : [];
}

function getErrorMessage(error: unknown) {
  return String((error as { message?: unknown })?.message || "").toLowerCase();
}

function isMissingCategoryColumnError(error: unknown) {
  const message = getErrorMessage(error);
  if (!message) return false;

  if (
    message.includes('column "category" does not exist') ||
    message.includes("column category does not exist") ||
    message.includes("column marketplace_templates.category does not exist") ||
    message.includes('could not find column "category"') ||
    message.includes("could not find the 'category' column")
  ) {
    return true;
  }

  return message.includes("schema cache") && message.includes("category");
}

function extractLatestBuildSummary(messages: unknown) {
  if (!Array.isArray(messages)) return "";
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const row = (messages[index] || {}) as Record<string, unknown>;
    const summary = summarizeBuildSummary(asString(row.buildSummary || ""));
    if (summary) return summary;
  }
  return "";
}

function toTemplateResponse(row: Record<string, unknown>): MarketplaceTemplate {
  const coverPath = asString(row["cover_path"]);
  const screenshotPaths = asStringArray(row["screenshot_paths"]);
  const profile = (row["profiles"] || null) as null | Record<string, unknown>;
  const profileName = asString(profile?.["full_name"]).trim() || undefined;
  const authorAvatarUrl = asString(profile?.["avatar_url"]).trim() || undefined;
  const authorTier = resolvePaidTier(profile?.["subscription_tier"], profile?.["subscription_status"]) || undefined;

  const coverImage = coverPath ? path.posix.basename(coverPath) : undefined;
  const screenshots = screenshotPaths.map((p) => path.posix.basename(p));

  const author = asString(row["author"]).trim() || profileName;

  return {
    id: asString(row["id"]),
    createdBy: asNullableString(row["created_by"]) ?? undefined,
    sourceProjectId: asNullableString(row["source_project_id"]) ?? undefined,
    slug: asString(row["slug"]),
    name: asString(row["name"]),
    category: (() => {
      const rawCategory = asNullableString(row["category"]);
      if (rawCategory) return normalizeTemplateCategory(rawCategory);
      const detailSnapshot = coerceTemplateDetailSnapshot(row["detail_snapshot"] || undefined);
      return inferTemplateCategory({
        title: asString(row["name"]),
        summary: detailSnapshot?.summary || asString(row["description"]),
        keyFeatures: detailSnapshot?.keyFeatures,
        tags: detailSnapshot?.tags,
      });
    })(),
    description: asString(row["description"]) || undefined,
    richDescription: asString(row["rich_description"]) || undefined,
    author: author || undefined,
    authorAvatarUrl,
    authorTier,
    premium: Boolean(row["premium"]),
    priceCents: asNullableNumber(row["price_cents"]),
    purchaseUrl: asNullableString(row["purchase_url"]),
    isPrivate: Boolean(row["is_private"]),
    includeWatermark: row["include_watermark"] == null ? true : Boolean(row["include_watermark"]),
    shareSourceCode: row["share_source_code"] == null ? true : Boolean(row["share_source_code"]),
    publishSlug: asNullableString(row["publish_slug"]),
    seoPageSlug: asNullableString(row["seo_page_slug"]),
    detailSnapshot: coerceTemplateDetailSnapshot(row["detail_snapshot"] || undefined) || undefined,
    pages: (() => {
      const rawPages = row["pages"];
      if (!Array.isArray(rawPages)) return undefined;
      const normalized = rawPages
        .map((entry) => {
          const page = (entry || {}) as Record<string, unknown>;
          const slug = asString(page.slug || "").trim().toLowerCase();
          const name = asString(page.name || "").trim();
          if (!slug) return null;
          return { slug, name: name || slug } satisfies TemplatePageMeta;
        })
        .filter((entry): entry is TemplatePageMeta => Boolean(entry));
      return normalized.length ? normalized : undefined;
    })(),
    viewsCount: asNullableNumber(row["views_count"]) ?? undefined,
    remixesCount: asNullableNumber(row["remixes_count"]) ?? undefined,
    downloadsCount: asNullableNumber(row["downloads_count"]) ?? undefined,
    createdAt: asString(row["created_at"]),
    updatedAt: asString(row["updated_at"]),
    fileCount: asNumber(row["file_count"]),
    sizeBytes: asNumber(row["size_bytes"]),
    entryPath: asString(row["entry_path"]) || undefined,
    coverImage,
    screenshots: screenshots?.length ? screenshots : undefined,
  };
}

async function createUniqueTemplateSlug(base: string) {
  const admin = getSupabaseAdminClient();
  const slugBase = slugify(base) || "template";
  let slug = slugBase;
  let counter = 2;
  // Try a few times; uniqueness is enforced by DB constraint too.
  while (true) {
    const { data } = await admin
      .from("marketplace_templates")
      .select("slug")
      .eq("slug", slug)
      .maybeSingle();
    if (!data) return slug;
    slug = `${slugBase}-${counter}`;
    counter += 1;
  }
}

function normalizePublishSlug(input: string) {
  return slugify(input || "");
}

function sanitizeTemplateManifest(slug: string, value: unknown): TemplateManifest | null {
  const normalizedSlug = asString(slug).trim();
  if (!normalizedSlug) return null;
  if (!value || typeof value !== "object") return null;

  const row = value as Record<string, unknown>;
  const filesRaw = Array.isArray(row.files) ? row.files : [];
  const byPath = new Map<string, TemplateFileEntry>();

  for (const entry of filesRaw) {
    const file = (entry || {}) as Record<string, unknown>;
    const filePath = coerceTemplateFilePath(file.path);
    if (!filePath) continue;
    const size = Math.max(0, asNumber(file.size));
    const extension = asString(file.extension || path.posix.extname(filePath)).trim();
    const type = asString(file.type || "").toLowerCase() === "binary" ? "binary" : "text";
    byPath.set(filePath, {
      path: filePath,
      size,
      extension,
      type,
    });
  }

  const files = Array.from(byPath.values()).sort((a, b) => a.path.localeCompare(b.path));
  if (!files.length) return null;

  const requestedEntry = coerceTemplateFilePath(row.entryPath);
  const entryPath = requestedEntry && files.some((file) => file.path === requestedEntry)
    ? requestedEntry
    : selectEntryPath(files);

  return {
    slug: normalizedSlug,
    entryPath: entryPath || undefined,
    files,
  };
}

function parseStudioSeoMap(value: unknown): Record<string, StudioPublishSeoEntry> {
  if (!value || typeof value !== "object") return {};
  const entries = Object.entries(value as Record<string, unknown>);
  const output: Record<string, StudioPublishSeoEntry> = {};
  for (const [pageSlug, entry] of entries) {
    const normalizedSlug = normalizePublishSlug(pageSlug);
    if (!normalizedSlug || !entry || typeof entry !== "object") continue;
    const row = entry as Record<string, unknown>;
    output[normalizedSlug] = {
      title: asString(row.title || "").trim() || undefined,
      keywords: asString(row.keywords || "").trim() || undefined,
      description: asString(row.description || "").trim() || undefined,
      faviconPath: asString(row.faviconPath || "").trim() || undefined,
    };
  }
  return output;
}

async function getLatestTemplateForProject(projectId: string, userId: string) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("marketplace_templates")
    .select("*")
    .eq("created_by", userId)
    .eq("source_project_id", projectId)
    .order("updated_at", { ascending: false })
    .limit(1);
  if (error) throw error;
  const rows = (data || []) as unknown as Record<string, unknown>[];
  return rows[0] || null;
}

export async function isPublishSlugAvailable(args: {
  slug: string;
  excludeProjectId?: string | null;
}) {
  const admin = getSupabaseAdminClient();
  const normalizedSlug = normalizePublishSlug(args.slug);
  if (!normalizedSlug) {
    return { slug: "", available: false, reason: "Slug is required." };
  }

  let query = admin
    .from("projects")
    .select("id")
    .ilike("publish_slug", normalizedSlug)
    .limit(1);

  const excludeProjectId = String(args.excludeProjectId || "").trim();
  if (excludeProjectId) {
    query = query.neq("id", excludeProjectId);
  }

  const { data, error } = await query;
  if (error) throw error;
  const rows = (data || []) as Array<Record<string, unknown>>;
  return { slug: normalizedSlug, available: rows.length === 0 };
}

export async function getStudioPublishState(args: {
  userId: string;
  projectId: string;
  defaultTitle: string;
  defaultPageSlug: string;
  canUsePrivate: boolean;
}): Promise<StudioPublishState> {
  const admin = getSupabaseAdminClient();
  const projectId = String(args.projectId || "").trim();
  if (!projectId) throw new Error("Project id is required.");

  const { data: project, error: projectError } = await admin
    .from("projects")
    .select("id,user_id,name,publish_slug,publish_settings,thumbnail_path")
    .eq("id", projectId)
    .maybeSingle();
  if (projectError) throw projectError;
  if (!project) throw new Error("Project not found.");

  const ownerId = asString((project as Record<string, unknown>).user_id).trim();
  if (!ownerId || ownerId !== args.userId) {
    throw new Error("Unauthorized: only project owners can publish.");
  }

  const settingsRaw = ((project as Record<string, unknown>).publish_settings || {}) as Record<string, unknown>;
  const general = (settingsRaw.general || {}) as Record<string, unknown>;
  const sellTemplate = (settingsRaw.sellTemplate || {}) as Record<string, unknown>;

  const listing = await getLatestTemplateForProject(projectId, args.userId);
  const listingSlug = asString(listing?.slug || "").trim();
  const coverPath = asString(listing?.cover_path || "").trim();
  const projectThumbnailUrl =
    getPublicStorageUrl(
      AETHER_ASSETS_BUCKET,
      asString((project as Record<string, unknown>).thumbnail_path || "").trim(),
    ) || undefined;
  const listingCoverUrl =
    listingSlug && coverPath
      ? `/api/marketplace/${encodeURIComponent(listingSlug)}/media/${encodeURIComponent(path.posix.basename(coverPath))}`
      : undefined;
  const previewImageUrl = projectThumbnailUrl || listingCoverUrl;
  const previewImageSource =
    projectThumbnailUrl ? "project_thumbnail" : listingCoverUrl ? "listing" : undefined;

  const projectName = asString((project as Record<string, unknown>).name || "").trim() || args.defaultTitle;
  const publishSlug =
    asString((project as Record<string, unknown>).publish_slug || "").trim() ||
    asString(general.publishSlug || "").trim() ||
    normalizePublishSlug(projectName) ||
    "my-project";

  const title = asString(general.title || "").trim() || projectName || args.defaultTitle;
  const category = (() => {
    const stored = asNullableString(sellTemplate.category) || asNullableString(listing?.category);
    if (stored) return normalizeTemplateCategory(stored);
    const detailSnapshot = coerceTemplateDetailSnapshot(listing?.detail_snapshot || undefined);
    return inferTemplateCategory({
      title,
      summary: detailSnapshot?.summary,
      keyFeatures: detailSnapshot?.keyFeatures,
      tags: detailSnapshot?.tags,
    });
  })();
  const pageSlug = normalizePublishSlug(asString(general.pageSlug || "").trim() || args.defaultPageSlug || "home") || "home";
  const seoByPage = parseStudioSeoMap(settingsRaw.seoByPage || {});

  const listingPriceCents = asNullableNumber(listing?.price_cents);
  const listingPurchaseUrl = asNullableString(listing?.purchase_url) || "";

  return {
    publishSlug,
    title,
    category,
    pageSlug,
    seoByPage,
    richDescription: asString(sellTemplate.richDescription || listing?.rich_description || "").trim(),
    price:
      asString(sellTemplate.price || "").trim() ||
      (listingPriceCents != null ? (listingPriceCents / 100).toFixed(2) : ""),
    purchaseUrl: asString(sellTemplate.purchaseUrl || listingPurchaseUrl || "").trim(),
    isPrivate: args.canUsePrivate ? Boolean(sellTemplate.isPrivate ?? listing?.is_private ?? false) : false,
    includeWatermark: Boolean(sellTemplate.includeWatermark ?? listing?.include_watermark ?? true),
    shareSourceCode: args.canUsePrivate
      ? Boolean(sellTemplate.shareSourceCode ?? listing?.share_source_code ?? true)
      : true,
    canUsePrivate: Boolean(args.canUsePrivate),
    previewImageUrl,
    previewImageSource,
  };
}

export async function listMarketplaceTemplates(args?: {
  page?: number;
  limit?: number;
  q?: string;
  category?: TemplateCategory;
  sort?: ListingSort;
  time?: ListingTimeframe;
}): Promise<{ items: MarketplaceTemplate[]; hasMore: boolean }> {
  const admin = getSupabaseAdminClient();
  const limit = Math.min(Math.max(Number(args?.limit || 24), 1), 100);
  const page = Math.max(Number(args?.page || 1), 1);
  const from = (page - 1) * limit;
  const to = from + limit; // fetch 1 extra for hasMore
  const q = String(args?.q || "").trim();
  const category = args?.category;
  const sort = args?.sort ?? "latest";
  const time = args?.time ?? "all";
  const timeCutoffIso = getTimeCutoffIso(time);
  const fetchRows = async (rangeFrom: number, rangeTo: number) => {
    let query = admin
      .from("marketplace_templates")
      .select(MARKETPLACE_LIST_SELECT_WITH_CATEGORY_AND_PROFILE)
      .eq("is_public", true)
      .range(rangeFrom, rangeTo);

    if (sort === "views") {
      query = query.order("views_count", { ascending: false }).order("updated_at", { ascending: false });
    } else if (sort === "downloads") {
      query = query.order("downloads_count", { ascending: false }).order("updated_at", { ascending: false });
    } else {
      query = query.order("updated_at", { ascending: false });
    }

    if (q) {
      const safeQ = q.replace(/[^a-z0-9\s_-]/gi, " ").trim();
      if (safeQ) {
        const pattern = `%${safeQ}%`;
        query = query.or(`name.ilike.${pattern},description.ilike.${pattern},author.ilike.${pattern}`);
      }
    }
    if (category) {
      query = query.eq("category", category);
    }
    if (timeCutoffIso) {
      query = query.gte("created_at", timeCutoffIso);
    }

    let data: unknown = null;
    let error: unknown = null;
    let categoryFilteredInMemory = false;

    ({ data, error } = await query);
    if (error) {
      const msg = getErrorMessage(error);
      const missingCategoryColumn = isMissingCategoryColumnError(error);
      if (
        missingCategoryColumn ||
        msg.includes("profiles") ||
        msg.includes("created_by") ||
        msg.includes("premium") ||
        msg.includes("price_cents") ||
        msg.includes("purchase_url") ||
        msg.includes("is_private") ||
        msg.includes("share_source_code") ||
        msg.includes("views_count") ||
        msg.includes("remixes_count") ||
        msg.includes("downloads_count")
      ) {
        // Backwards-compatible fallback if columns / relationships haven't been migrated yet.
        const fallbackBaseQuery = missingCategoryColumn
          ? admin
            .from("marketplace_templates")
            .select(MARKETPLACE_COMPAT_SELECT_NO_CATEGORY_AND_PROFILE)
            .eq("is_public", true)
            .order("updated_at", { ascending: false })
            .range(rangeFrom, rangeTo)
          : admin
            .from("marketplace_templates")
            .select(MARKETPLACE_COMPAT_SELECT_WITH_CATEGORY_AND_PROFILE)
            .eq("is_public", true)
            .order("updated_at", { ascending: false })
            .range(rangeFrom, rangeTo);
        const fallbackCategoryQuery =
          category && !missingCategoryColumn ? fallbackBaseQuery.eq("category", category) : fallbackBaseQuery;
        const fallbackQuery = timeCutoffIso
          ? fallbackCategoryQuery.gte("created_at", timeCutoffIso)
          : fallbackCategoryQuery;

        const { data: fallback, error: fallbackError } = await fallbackQuery;
        if (fallbackError) {
          const fallbackMsg = getErrorMessage(fallbackError);
          const fallbackMissingCategoryColumn = isMissingCategoryColumnError(fallbackError);
          if (
            fallbackMsg.includes("profiles") ||
            fallbackMsg.includes("created_by") ||
            fallbackMissingCategoryColumn
          ) {
            // Drop the profile join if the relationship doesn't exist.
            const noProfileBaseQuery =
              fallbackMissingCategoryColumn || missingCategoryColumn
                ? admin
                .from("marketplace_templates")
                .select(MARKETPLACE_COMPAT_SELECT_NO_CATEGORY)
                .eq("is_public", true)
                .order("updated_at", { ascending: false })
                .range(rangeFrom, rangeTo)
                : admin
                .from("marketplace_templates")
                .select(MARKETPLACE_COMPAT_SELECT_WITH_CATEGORY)
                .eq("is_public", true)
                .order("updated_at", { ascending: false })
                .range(rangeFrom, rangeTo);
            const noProfileCategoryQuery =
              category && !fallbackMissingCategoryColumn && !missingCategoryColumn
                ? noProfileBaseQuery.eq("category", category)
                : noProfileBaseQuery;
            const noProfileFallback = timeCutoffIso
              ? noProfileCategoryQuery.gte("created_at", timeCutoffIso)
              : noProfileCategoryQuery;
            const { data: fallback2, error: fallback2Error } = await noProfileFallback;
            if (fallback2Error) throw fallback2Error;
            data = fallback2;
            categoryFilteredInMemory = Boolean(category && (missingCategoryColumn || fallbackMissingCategoryColumn));
          } else {
            throw fallbackError;
          }
        } else {
          data = fallback;
          categoryFilteredInMemory = Boolean(category && missingCategoryColumn);
        }
      } else {
        throw error;
      }
    }

    return {
      rows: (data || []) as unknown as Record<string, unknown>[],
      categoryFilteredInMemory,
    };
  };

  const initialResult = await fetchRows(from, to);
  if (!initialResult.categoryFilteredInMemory) {
    const hasMore = initialResult.rows.length > limit;
    const items = initialResult.rows.slice(0, limit).map(toTemplateResponse);
    return { items, hasMore };
  }

  const targetCount = from + limit + 1;
  const batchSize = Math.min(Math.max(limit * 2, 48), 100);
  const matchedItems: MarketplaceTemplate[] = [];
  let batchFrom = 0;
  let rawHasMore = true;

  while (rawHasMore && matchedItems.length < targetCount) {
    const batchTo = batchFrom + batchSize;
    const { rows } = await fetchRows(batchFrom, batchTo);
    rawHasMore = rows.length > batchSize;
    matchedItems.push(
      ...rows
        .slice(0, batchSize)
        .map(toTemplateResponse)
        .filter((item) => item.category === category)
    );
    batchFrom += batchSize + 1;
  }

  return {
    items: matchedItems.slice(from, from + limit),
    hasMore: matchedItems.length > from + limit || rawHasMore,
  };
}

export async function getMarketplaceTemplateBySlug(slug: string): Promise<MarketplaceTemplate | null> {
  const admin = getSupabaseAdminClient();
  let data: Record<string, unknown> | null = null;

  const withProfile = await admin
    .from("marketplace_templates")
    .select("*,profiles:created_by(full_name,avatar_url,subscription_tier,subscription_status)")
    .eq("slug", slug)
    .maybeSingle();

  if (withProfile.error) {
    const message = String(withProfile.error.message || "").toLowerCase();
    if (
      message.includes("profiles")
      || message.includes("created_by")
      || message.includes("subscription_tier")
      || message.includes("subscription_status")
    ) {
      const fallback = await admin
        .from("marketplace_templates")
        .select("*")
        .eq("slug", slug)
        .maybeSingle();
      if (fallback.error) throw fallback.error;
      data = (fallback.data || null) as Record<string, unknown> | null;
    } else {
      throw withProfile.error;
    }
  } else {
    data = (withProfile.data || null) as Record<string, unknown> | null;
  }

  if (!data) return null;
  return toTemplateResponse(data);
}

export async function listMoreTemplatesByCreatorSupabase(args: {
  creatorId: string;
  excludeSlug: string;
  limit?: number;
}): Promise<MarketplaceTemplate[]> {
  const admin = getSupabaseAdminClient();
  const creatorId = String(args.creatorId || "").trim();
  const excludeSlug = String(args.excludeSlug || "").trim();
  if (!creatorId || !excludeSlug) return [];

  const limit = Math.min(Math.max(Number(args.limit || 5), 1), 12);
  const runQuery = (select: string) =>
    admin
      .from("marketplace_templates")
      .select(select)
      .eq("is_public", true)
      .eq("created_by", creatorId)
      .neq("slug", excludeSlug)
      .order("updated_at", { ascending: false })
      .limit(limit);

  let { data, error } = await runQuery(MARKETPLACE_LIST_SELECT_WITH_CATEGORY_AND_PROFILE);
  if (error && isMissingCategoryColumnError(error)) {
    ({ data, error } = await runQuery(MARKETPLACE_LIST_SELECT_NO_CATEGORY_AND_PROFILE));
  }
  if (error) return [];
  return ((data || []) as unknown as Record<string, unknown>[]).map(toTemplateResponse);
}

export async function listTemplatesByCreatorSupabase(args: {
  creatorId: string;
  limit?: number;
}): Promise<MarketplaceTemplate[]> {
  const admin = getSupabaseAdminClient();
  const creatorId = String(args.creatorId || "").trim();
  if (!creatorId) return [];

  const limit = Math.min(Math.max(Number(args.limit || 24), 1), 100);
  const runQuery = (select: string) =>
    admin
      .from("marketplace_templates")
      .select(select)
      .eq("is_public", true)
      .eq("created_by", creatorId)
      .order("updated_at", { ascending: false })
      .limit(limit);

  let { data, error } = await runQuery(MARKETPLACE_LIST_SELECT_WITH_CATEGORY_AND_PROFILE);
  if (error && isMissingCategoryColumnError(error)) {
    ({ data, error } = await runQuery(MARKETPLACE_LIST_SELECT_NO_CATEGORY_AND_PROFILE));
  }
  if (error) return [];
  return ((data || []) as unknown as Record<string, unknown>[]).map(toTemplateResponse);
}

export async function listPrivateTemplatesByCreatorSupabase(args: {
  creatorId: string;
  limit?: number;
}): Promise<MarketplaceTemplate[]> {
  const admin = getSupabaseAdminClient();
  const creatorId = String(args.creatorId || "").trim();
  if (!creatorId) return [];

  const limit = Math.min(Math.max(Number(args.limit || 60), 1), 100);
  const runQuery = (select: string) =>
    admin
      .from("marketplace_templates")
      .select(select)
      .eq("created_by", creatorId)
      .eq("is_private", true)
      .order("updated_at", { ascending: false })
      .limit(limit);

  let { data, error } = await runQuery(MARKETPLACE_LIST_SELECT_WITH_CATEGORY_AND_PROFILE);
  if (error && isMissingCategoryColumnError(error)) {
    ({ data, error } = await runQuery(MARKETPLACE_LIST_SELECT_NO_CATEGORY_AND_PROFILE));
  }
  if (error) return [];
  return ((data || []) as unknown as Record<string, unknown>[]).map(toTemplateResponse);
}

export async function listRelatedTemplatesSupabase(args: {
  excludeSlug: string;
  excludeCreatorId?: string | null;
  keyword?: string | null;
  limit?: number;
}): Promise<MarketplaceTemplate[]> {
  const admin = getSupabaseAdminClient();
  const excludeSlug = String(args.excludeSlug || "").trim();
  if (!excludeSlug) return [];
  const limit = Math.min(Math.max(Number(args.limit || 5), 1), 12);

  const excludeCreatorId = String(args.excludeCreatorId || "").trim();
  const keyword = String(args.keyword || "").trim();
  const runQuery = (select: string) => {
    let query = admin
      .from("marketplace_templates")
      .select(select)
      .eq("is_public", true)
      .neq("slug", excludeSlug)
      .order("views_count", { ascending: false })
      .order("updated_at", { ascending: false })
      .limit(limit);

    if (excludeCreatorId) {
      query = query.neq("created_by", excludeCreatorId);
    }

    if (keyword) {
      const safeKeyword = keyword.replace(/[^a-z0-9\s_-]/gi, " ").trim();
      if (safeKeyword) {
        const pattern = `%${safeKeyword}%`;
        query = query.or(`name.ilike.${pattern},description.ilike.${pattern}`);
      }
    }

    return query;
  };

  let { data, error } = await runQuery(MARKETPLACE_LIST_SELECT_WITH_CATEGORY_AND_PROFILE);
  if (error && isMissingCategoryColumnError(error)) {
    ({ data, error } = await runQuery(MARKETPLACE_LIST_SELECT_NO_CATEGORY_AND_PROFILE));
  }
  if (error) return [];
  return ((data || []) as unknown as Record<string, unknown>[]).map(toTemplateResponse);
}

export async function getMarketplaceTemplateManifest(slug: string): Promise<TemplateManifest | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("marketplace_templates")
    .select("manifest,is_public,slug")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const row = data as Record<string, unknown>;
  if (row["is_public"] === false) return null;
  const rowSlug = asString(row["slug"]).trim();
  if (!rowSlug) return null;
  return sanitizeTemplateManifest(rowSlug, row["manifest"]);
}

export async function getMarketplacePublicUrl(storagePath: string) {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin.storage.from(MARKETPLACE_BUCKET).createSignedUrl(storagePath, 60);
  if (error) throw error;
  return data.signedUrl;
}

export function getMarketplaceStoragePaths(slug: string) {
  const base = `${TEMPLATE_PREFIX}/${slug}`;
  return {
    base,
    zipPath: `${base}/package.zip`,
    manifestPath: `${base}/manifest.json`,
    filesPrefix: `${base}/files`,
    mediaPrefix: `${base}/media`,
  };
}

export async function publishStudioTemplateFromProject(args: {
  userId: string;
  projectId: string;
  file: File;
  cover?: File | null;
  coverSource?: "project_thumbnail" | null;
  title: string;
  category?: TemplateCategory;
  author: string;
  publishSlug: string;
  pageSlug: string;
  seoByPage: Record<string, StudioPublishSeoEntry>;
  richDescription: string;
  priceCents: number | null;
  purchaseUrl: string | null;
  isPrivate: boolean;
  includeWatermark: boolean;
  shareSourceCode: boolean;
  canUsePrivate: boolean;
  faviconFile?: File | null;
  faviconPageSlug?: string | null;
}) {
  const admin = getSupabaseAdminClient();
  const projectId = String(args.projectId || "").trim();
  if (!projectId) throw new Error("Project id is required.");

  const fileName = asString(args.file?.name || "");
  const lowerName = fileName.toLowerCase();
  if (!lowerName.endsWith(".html") && !lowerName.endsWith(".htm")) {
    throw new Error("Only single .html files are supported.");
  }
  if (typeof args.file.size === "number" && args.file.size > MAX_STUDIO_HTML_BYTES) {
    throw new Error(`HTML file is too large (${Math.ceil(args.file.size / 1024 / 1024)}MB). Max ${Math.round(MAX_STUDIO_HTML_BYTES / 1024 / 1024)}MB.`);
  }

  const normalizedPublishSlug = normalizePublishSlug(args.publishSlug);
  if (!normalizedPublishSlug) {
    throw new Error("URL slug is required.");
  }

  const availability = await isPublishSlugAvailable({
    slug: normalizedPublishSlug,
    excludeProjectId: projectId,
  });
  if (!availability.available) {
    throw new Error("This URL is already taken.");
  }

  const { data: project, error: projectError } = await admin
    .from("projects")
    .select("id,user_id,publish_settings,name,messages,thumbnail_path")
    .eq("id", projectId)
    .maybeSingle();
  if (projectError) throw projectError;
  if (!project) throw new Error("Project not found.");

  const ownerId = asString((project as Record<string, unknown>).user_id).trim();
  if (!ownerId || ownerId !== args.userId) {
    throw new Error("Unauthorized: only project owners can publish.");
  }

  const existingTemplate = await getLatestTemplateForProject(projectId, args.userId);
  const projectName = asString((project as Record<string, unknown>).name || "").trim() || "template";
  const templateSlug =
    asString(existingTemplate?.slug || "").trim() ||
    (await createUniqueTemplateSlug(args.title || projectName));
  const paths = getMarketplaceStoragePaths(templateSlug);

  const uploadBytes = async (storagePath: string, bytes: Buffer) => {
    const { error } = await admin.storage
      .from(MARKETPLACE_BUCKET)
      .upload(storagePath, bytes, {
        upsert: true,
        contentType: getContentType(storagePath),
        cacheControl: "3600",
      });
    if (error) throw error;
  };

  const htmlBuffer = Buffer.from(await args.file.arrayBuffer());
  const htmlRelPath = "index.html";
  await uploadBytes(`${paths.filesPrefix}/${htmlRelPath}`, htmlBuffer);

  const zip = new AdmZip();
  zip.addFile(htmlRelPath, htmlBuffer);
  await uploadBytes(paths.zipPath, zip.toBuffer());

  const fileEntries: TemplateFileEntry[] = [{
    path: htmlRelPath,
    size: htmlBuffer.length,
    extension: ".html",
    type: "text",
  }];

  let coverPath = asString(existingTemplate?.cover_path || "").trim() || null;
  let coverOriginalPath =
    asString((existingTemplate as Record<string, unknown> | null)?.cover_original_path || "").trim() ||
    null;
  if (args.cover) {
    const coverExt = getImageExtension(args.cover);
    if (!coverExt) throw new Error("Preview image must be PNG, JPG, WEBP, or GIF.");
    const coverBytes = Buffer.from(await args.cover.arrayBuffer());
    const storedCover = await buildMarketplaceCoverPaths({
      uploadBytes,
      mediaPrefix: paths.mediaPrefix,
      imageBytes: coverBytes,
      imageExtension: coverExt,
    });
    coverPath = storedCover.coverPath;
    coverOriginalPath = storedCover.coverOriginalPath;
  } else if (args.coverSource === "project_thumbnail" || !coverPath) {
    const projectThumbnail = await loadProjectThumbnailCoverCandidate(
      admin,
      (project as Record<string, unknown>).thumbnail_path,
    );
    if (projectThumbnail) {
      const storedCover = await buildMarketplaceCoverPaths({
        uploadBytes,
        mediaPrefix: paths.mediaPrefix,
        imageBytes: projectThumbnail.bytes,
        imageExtension: projectThumbnail.extension,
      });
      coverPath = storedCover.coverPath;
      coverOriginalPath = storedCover.coverOriginalPath;
    }
  }

  if (!coverPath) {
    throw new Error("Preview image is required.");
  }

  const nextSeoByPage = parseStudioSeoMap(args.seoByPage);
  const faviconPageSlug = normalizePublishSlug(args.faviconPageSlug || "");
  if (args.faviconFile && faviconPageSlug) {
    const faviconExt = getImageExtension(args.faviconFile);
    if (!faviconExt) {
      throw new Error("Favicon must be PNG, JPG, WEBP, or GIF.");
    }
    const faviconPath = `${paths.mediaPrefix}/favicon-${faviconPageSlug}${faviconExt}`;
    const faviconBytes = Buffer.from(await args.faviconFile.arrayBuffer());
    await uploadBytes(faviconPath, faviconBytes);
    nextSeoByPage[faviconPageSlug] = {
      ...(nextSeoByPage[faviconPageSlug] || {}),
      faviconPath,
    };
  }

  const normalizedPageSlug = normalizePublishSlug(args.pageSlug) || "home";
  const normalizedCategory = normalizeTemplateCategory(args.category);
  const selectedSeo = nextSeoByPage[normalizedPageSlug] || {};
  const canUsePrivate = Boolean(args.canUsePrivate);
  const isPrivate = canUsePrivate ? Boolean(args.isPrivate) : false;
  const shareSourceCode = canUsePrivate ? Boolean(args.shareSourceCode) : true;
  const isPublic = !isPrivate;
  const buildSummary = extractLatestBuildSummary((project as Record<string, unknown>).messages);

  let publishPages: TemplatePageMeta[] = [];
  const { data: pageRows, error: pageRowsError } = await admin
    .from("project_pages")
    .select("name,page_slug,sort_order")
    .eq("project_id", projectId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (!pageRowsError) {
    const rows = (pageRows || []) as Array<Record<string, unknown>>;
    publishPages = rows
      .map((row) => {
        const slug = normalizePublishSlug(asString(row.page_slug || ""));
        if (!slug) return null;
        const name = asString(row.name || "").trim() || slug;
        return { name, slug } satisfies TemplatePageMeta;
      })
      .filter((entry): entry is TemplatePageMeta => Boolean(entry));
  }
  if (!publishPages.length) {
    publishPages = [{ name: "Home", slug: normalizedPageSlug || "home" }];
  }

  const detailSnapshot = buildTemplateDetailSnapshot({
    title: args.title.trim() || projectName,
    seoDescription: asString(selectedSeo.description || "").trim(),
    seoKeywords: asString(selectedSeo.keywords || "").trim(),
    buildSummary,
    pages: publishPages,
  });

  const settingsPayload = {
    general: {
      title: args.title.trim(),
      pageSlug: normalizedPageSlug,
      publishSlug: normalizedPublishSlug,
    },
    seoByPage: nextSeoByPage,
    sellTemplate: {
      category: normalizedCategory,
      richDescription: args.richDescription.trim(),
      price: "",
      purchaseUrl: "",
      isPrivate,
      includeWatermark: Boolean(args.includeWatermark),
      shareSourceCode,
    },
    updatedAt: new Date().toISOString(),
    listingSlug: templateSlug,
  };

  const entryPath = selectEntryPath(fileEntries);
  const sizeBytes = fileEntries.reduce((sum, file) => sum + file.size, 0);
  const manifest: TemplateManifest = {
    slug: templateSlug,
    entryPath,
    files: fileEntries.sort((a, b) => a.path.localeCompare(b.path)),
  };

  await uploadBytes(paths.manifestPath, Buffer.from(JSON.stringify(manifest, null, 2), "utf-8"));

  const upsertPayload = {
    slug: templateSlug,
    name: args.title.trim() || "Untitled",
    category: normalizedCategory,
    description: asString(selectedSeo.description || "").trim() || detailSnapshot.summary,
    rich_description: args.richDescription.trim() || null,
    author: args.author.trim() || null,
    created_by: args.userId,
    source_project_id: projectId,
    publish_slug: normalizedPublishSlug,
    seo_page_slug: normalizedPageSlug,
    seo: nextSeoByPage,
    detail_snapshot: detailSnapshot,
    is_public: isPublic,
    is_private: isPrivate,
    include_watermark: Boolean(args.includeWatermark),
    share_source_code: shareSourceCode,
    premium: false,
    price_cents: null,
    purchase_url: null,
    file_count: manifest.files.length,
    size_bytes: sizeBytes,
    entry_path: entryPath ?? null,
    zip_path: paths.zipPath,
    cover_path: coverPath,
    cover_original_path: coverOriginalPath,
    manifest,
    favicon_path: asString(selectedSeo.faviconPath || "").trim() || null,
  };

  const upsertListing = async (payload: Record<string, unknown>) => {
    if (existingTemplate?.id) {
      return admin
        .from("marketplace_templates")
        .update(payload)
        .eq("id", asString(existingTemplate.id))
        .select("*")
        .single();
    }
    return admin
      .from("marketplace_templates")
      .insert(payload)
      .select("*")
      .single();
  };

  let row: Record<string, unknown> | null = null;
  let { data, error } = await upsertListing(upsertPayload);
  if (error) {
    const msg = getErrorMessage(error);
    if (msg.includes("cover_original_path") || isMissingCategoryColumnError(error)) {
      const fallbackPayload = { ...upsertPayload } as Record<string, unknown>;
      if (msg.includes("cover_original_path")) delete fallbackPayload.cover_original_path;
      if (isMissingCategoryColumnError(error)) delete fallbackPayload.category;
      ({ data, error } = await upsertListing(fallbackPayload));
    }
  }
  if (error) throw error;
  row = (data || null) as Record<string, unknown> | null;

  const { error: projectUpdateError } = await admin
    .from("projects")
    .update({
      publish_slug: normalizedPublishSlug,
      publish_settings: settingsPayload,
    })
    .eq("id", projectId)
    .eq("user_id", args.userId);
  if (projectUpdateError) throw projectUpdateError;

  if (!row) throw new Error("Publish failed.");
  return toTemplateResponse(row);
}

export async function createMarketplaceTemplateFromUpload(args: {
  userId: string;
  file: File;
  cover: File;
  screenshots: File[];
  nameInput: string;
  category?: TemplateCategory;
  description: string;
  author: string;
}) {
  const admin = getSupabaseAdminClient();

  const fileName = args.file.name;
  const lowerName = fileName.toLowerCase();
  const isHtml = lowerName.endsWith(".html") || lowerName.endsWith(".htm");
  if (!isHtml) {
    throw new Error("Only single .html files are supported.");
  }

  // Avoid server crashes when extremely large uploads are posted.
  // This code path reads the entire file into memory (Buffer.from(arrayBuffer)).
  if (typeof args.file.size === "number" && args.file.size > MAX_STUDIO_HTML_BYTES) {
    throw new Error(`HTML file is too large (${Math.ceil(args.file.size / 1024 / 1024)}MB). Max ${Math.round(MAX_STUDIO_HTML_BYTES / 1024 / 1024)}MB.`);
  }

  const baseName =
    args.nameInput.trim() || fileName.replace(/\.(html?|htm)$/i, "").trim();
  const normalizedCategory = normalizeTemplateCategory(args.category);
  const slug = await createUniqueTemplateSlug(baseName);
  const paths = getMarketplaceStoragePaths(slug);

  const buffer = Buffer.from(await args.file.arrayBuffer());

  const fileEntries: TemplateFileEntry[] = [];

  const uploadBytes = async (storagePath: string, bytes: Buffer) => {
    const { error } = await admin.storage
      .from(MARKETPLACE_BUCKET)
      .upload(storagePath, bytes, {
        upsert: false,
        contentType: getContentType(storagePath),
        cacheControl: "3600",
      });
    if (error) throw error;
  };

  // Single-file upload: store as index.html and generate a zip for downloads.
  const htmlRelPath = "index.html";
  await uploadBytes(`${paths.filesPrefix}/${htmlRelPath}`, buffer);

  const zip = new AdmZip();
  zip.addFile(htmlRelPath, buffer);
  await uploadBytes(paths.zipPath, zip.toBuffer());

  fileEntries.push({
    path: htmlRelPath,
    size: buffer.length,
    extension: ".html",
    type: "text",
  });

  const coverExt = getImageExtension(args.cover);
  if (!coverExt) throw new Error("Cover image must be PNG, JPG, WEBP, or GIF.");
  const coverBytes = Buffer.from(await args.cover.arrayBuffer());
  const coverOriginalPath = `${paths.mediaPrefix}/cover-orig${coverExt}`;
  const coverThumbPath = `${paths.mediaPrefix}/cover_600w.webp`;
  await uploadBytes(coverOriginalPath, coverBytes);
  let coverPath = coverOriginalPath;
  try {
    const coverThumbBytes = await encodeCardThumbWebp(coverBytes, { fit: "contain" });
    await uploadBytes(coverThumbPath, coverThumbBytes);
    coverPath = coverThumbPath;
  } catch {
    // If conversion fails, fall back to the original image for the listing cover.
  }

  const screenshotFiles = (args.screenshots || [])
    .filter((f): f is File => f instanceof File)
    .slice(0, 2);
  const screenshotOriginalPaths: string[] = [];
  const screenshotPaths: string[] = [];
  for (let index = 0; index < screenshotFiles.length; index += 1) {
    const shot = screenshotFiles[index];
    const ext = getImageExtension(shot);
    if (!ext) continue;
    const shotBytes = Buffer.from(await shot.arrayBuffer());
    const originalShotPath = `${paths.mediaPrefix}/shot-${index + 1}-orig${ext}`;
    const thumbShotPath = `${paths.mediaPrefix}/shot-${index + 1}_600w.webp`;
    await uploadBytes(originalShotPath, shotBytes);
    screenshotOriginalPaths.push(originalShotPath);
    try {
      const thumbShotBytes = await encodeCardThumbWebp(shotBytes, { fit: "contain" });
      await uploadBytes(thumbShotPath, thumbShotBytes);
      screenshotPaths.push(thumbShotPath);
    } catch {
      screenshotPaths.push(originalShotPath);
    }
  }

  const entryPath = selectEntryPath(fileEntries);
  const manifest: TemplateManifest = {
    slug,
    entryPath,
    files: fileEntries.sort((a, b) => a.path.localeCompare(b.path)),
  };
  const sizeBytes = fileEntries.reduce((sum, file) => sum + file.size, 0);

  // Store manifest in storage too (handy for debugging / external tooling)
  await uploadBytes(paths.manifestPath, Buffer.from(JSON.stringify(manifest, null, 2), "utf-8"));

  const insertPayload: MarketplaceTemplateInsert = {
    slug,
    name: baseName,
    category: normalizedCategory,
    description: args.description.trim() || null,
    author: args.author.trim() || null,
    created_by: args.userId,
    is_public: true,
    file_count: manifest.files.length,
    size_bytes: sizeBytes,
    entry_path: entryPath ?? null,
    zip_path: paths.zipPath,
    cover_path: coverPath,
    cover_original_path: coverOriginalPath,
    screenshot_paths: screenshotPaths,
    screenshot_original_paths: screenshotOriginalPaths,
    manifest,
  };

  let { data, error } = await admin
    .from("marketplace_templates")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    const msg = getErrorMessage(error);
    if (
      msg.includes("cover_original_path") ||
      msg.includes("screenshot_original_paths") ||
      isMissingCategoryColumnError(error)
    ) {
      const fallbackPayload: MarketplaceTemplateInsert = { ...insertPayload };
      if (msg.includes("cover_original_path")) delete fallbackPayload.cover_original_path;
      if (msg.includes("screenshot_original_paths")) delete fallbackPayload.screenshot_original_paths;
      if (isMissingCategoryColumnError(error)) delete fallbackPayload.category;
      ({ data, error } = await admin
        .from("marketplace_templates")
        .insert(fallbackPayload)
        .select("*")
        .single());
    }
  }

  if (error) throw error;

  if (!data) throw new Error("Upload failed.");
  return toTemplateResponse(data as Record<string, unknown>);
}

export async function downloadMarketplaceTextFile(args: {
  slug: string;
  filePath: string;
}): Promise<{ kind: "text"; content: string } | { kind: "binary" } | { kind: "missing" }> {
  const admin = getSupabaseAdminClient();
  const normalizedPath = coerceTemplateFilePath(args.filePath);
  if (!normalizedPath) return { kind: "missing" };

  const manifest = await getMarketplaceTemplateManifest(args.slug);
  if (!manifest) return { kind: "missing" };

  const entry = (manifest.files || []).find((f) => f.path === normalizedPath);
  if (!entry) return { kind: "missing" };
  if (entry.type === "binary") return { kind: "binary" };

  const storagePath = `${getMarketplaceStoragePaths(args.slug).filesPrefix}/${normalizedPath}`;
  const { data, error } = await admin.storage.from(MARKETPLACE_BUCKET).download(storagePath);
  if (error || !data) return { kind: "missing" };
  const buf = Buffer.from(await data.arrayBuffer());
  return { kind: "text", content: buf.toString("utf-8") };
}

function getImageExtension(file: File) {
  const fromName = path.extname(file.name).toLowerCase();
  if (fromName && isAllowedImageExtension(fromName)) return fromName;
  switch (file.type) {
    case "image/png":
      return ".png";
    case "image/jpeg":
      return ".jpg";
    case "image/webp":
      return ".webp";
    case "image/gif":
      return ".gif";
    default:
      return null;
  }
}

function isAllowedImageExtension(extension: string) {
  return [".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(extension);
}
