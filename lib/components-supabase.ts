import 'server-only';

import path from "path";

import type { ComponentCategory, ComponentDetail, ComponentSummary } from "@/lib/components-types";
import { slugify } from "@/lib/slugify";
import type { ListingSort, ListingTimeframe } from "@/lib/listing-params";
import { getTimeCutoffIso } from "@/lib/listing-params";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { resolvePaidTier } from "@/lib/paid-tier";
import { extractUnicornStudioProjectId } from "@/lib/background-presets";
import {
  coerceComponentCodeObjectPath,
  coerceComponentThumbnailObjectPath,
  normalizeComponentStorageSlug,
} from "@/lib/storage-path-guards";
import { encodeCardThumbWebp } from "@/lib/image-derivatives";

const COMPONENTS_BUCKET = "components";
const COMPONENTS_PREFIX = "components";

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asStringArray(value: unknown) {
  return Array.isArray(value) ? value.map((v) => asString(v)).filter(Boolean) : [];
}

function asNullableString(value: unknown) {
  const s = asString(value).trim();
  return s ? s : null;
}

function asNullableNumber(value: unknown) {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toSummary(row: Record<string, unknown>): ComponentSummary {
  const slug = normalizeComponentStorageSlug(asString(row["slug"]));
  const thumbnailPath = coerceComponentThumbnailObjectPath(slug, row["thumbnail_path"]);
  const profile = (row["profiles"] || null) as null | Record<string, unknown>;
  const author = asString(profile?.["full_name"]) || undefined;
  const authorAvatarUrl = asString(profile?.["avatar_url"]) || undefined;
  const authorTier = resolvePaidTier(profile?.["subscription_tier"], profile?.["subscription_status"]) || undefined;
  return {
    id: asString(row["id"]),
    createdBy: asNullableString(row["created_by"]) ?? undefined,
    slug,
    title: asString(row["title"]),
    description: asString(row["description"]),
    tags: asStringArray(row["tags"]),
    category: (asString(row["category"]).trim() || undefined) as ComponentCategory | undefined,
    author,
    authorAvatarUrl,
    authorTier,
    premium: Boolean(row["premium"]),
    priceCents: asNullableNumber(row["price_cents"]),
    purchaseUrl: asNullableString(row["purchase_url"]),
    viewsCount: asNullableNumber(row["views_count"]) ?? undefined,
    remixesCount: asNullableNumber(row["remixes_count"]) ?? undefined,
    downloadsCount: asNullableNumber(row["downloads_count"]) ?? undefined,
    backgroundKind: (asNullableString(row["background_kind"]) as "unicornstudio" | "video" | null) ?? undefined,
    background: asString(row["background"]) || undefined,
    thumbnailFile: thumbnailPath ? path.posix.basename(thumbnailPath) : undefined,
    createdAt: asString(row["created_at"]),
    updatedAt: asString(row["updated_at"]),
  };
}

async function createUniqueComponentSlug(base: string) {
  const admin = getSupabaseAdminClient();
  const slugBase = slugify(base) || "component";
  let slug = slugBase;
  let counter = 2;
  while (true) {
    const { data } = await admin
      .from("components_library")
      .select("slug")
      .eq("slug", slug)
      .maybeSingle();
    if (!data) return slug;
    slug = `${slugBase}-${counter}`;
    counter += 1;
  }
}

function getComponentStoragePaths(slug: string) {
  const base = `${COMPONENTS_PREFIX}/${slug}`;
  return {
    base,
    codePath: `${base}/code.html`,
    thumbPrefix: `${base}`,
  };
}

export async function listComponentsSupabase(args?: {
  page?: number;
  limit?: number;
  q?: string;
  category?: ComponentCategory;
  sort?: ListingSort;
  time?: ListingTimeframe;
}): Promise<{ items: ComponentSummary[]; hasMore: boolean }> {
  const admin = getSupabaseAdminClient();
  const limit = Math.min(Math.max(Number(args?.limit || 30), 1), 100);
  const page = Math.max(Number(args?.page || 1), 1);
  const from = (page - 1) * limit;
  const to = from + limit; // fetch 1 extra for hasMore

  const q = String(args?.q || "").trim();
  const category = args?.category;
  const sort = args?.sort ?? "latest";
  const time = args?.time ?? "all";
  const timeCutoffIso = getTimeCutoffIso(time);

  let query = admin
    .from("components_library")
    .select("id,created_by,slug,title,description,tags,category,premium,price_cents,purchase_url,views_count,remixes_count,downloads_count,background,thumbnail_path,created_at,updated_at,profiles:created_by(full_name,avatar_url)")
    .eq("is_public", true)
    .range(from, to);

  if (sort === "views") {
    query = query.order("views_count", { ascending: false }).order("updated_at", { ascending: false });
  } else if (sort === "downloads") {
    query = query.order("downloads_count", { ascending: false }).order("updated_at", { ascending: false });
  } else {
    query = query.order("updated_at", { ascending: false });
  }

  if (timeCutoffIso) {
    query = query.gte("created_at", timeCutoffIso);
  }

  if (q) {
    const safeQ = q.replace(/[^a-z0-9\s_-]/gi, " ").trim();
    if (safeQ) {
      const pattern = `%${safeQ}%`;
      query = query.or(`title.ilike.${pattern},description.ilike.${pattern}`);
    }
  }

  if (category) {
    query = query.eq("category", category);
  }

  let data: unknown = null;
  let error: unknown = null;
  ({ data, error } = await query);
  if (error) {
    const msg = String((error as { message?: unknown }).message || "").toLowerCase();
    if (
      msg.includes("premium") ||
      msg.includes("price_cents") ||
      msg.includes("purchase_url") ||
      msg.includes("views_count") ||
      msg.includes("remixes_count") ||
      msg.includes("downloads_count")
    ) {
      let fallbackQuery = admin
        .from("components_library")
        .select("id,created_by,slug,title,description,tags,category,background,thumbnail_path,created_at,updated_at,profiles:created_by(full_name,avatar_url)")
        .eq("is_public", true)
        .order("updated_at", { ascending: false })
        .range(from, to);
      if (timeCutoffIso) {
        fallbackQuery = fallbackQuery.gte("created_at", timeCutoffIso);
      }
      const { data: fallback, error: fallbackError } = await fallbackQuery;
      if (fallbackError) throw fallbackError;
      data = fallback;
    } else {
      throw error;
    }
  }

  const rows = (data || []) as Record<string, unknown>[];
  const hasMore = rows.length > limit;
  const items = rows.slice(0, limit).map(toSummary);
  return { items, hasMore };
}

export async function getComponentBySlugSupabase(slug: string): Promise<ComponentDetail | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("components_library")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const row = data as Record<string, unknown>;
  const componentSlug = normalizeComponentStorageSlug(asString(row["slug"]) || slug);
  const codePath = coerceComponentCodeObjectPath(componentSlug, row["code_path"]);
  if (!codePath) return null;

  const { data: file, error: dlError } = await admin.storage.from(COMPONENTS_BUCKET).download(codePath);
  if (dlError || !file) return null;
  const buf = Buffer.from(await file.arrayBuffer());
  const code = buf.toString("utf-8");

  return { ...toSummary(data), code };
}

export async function getComponentSummaryBySlugSupabase(slug: string): Promise<ComponentSummary | null> {
  const admin = getSupabaseAdminClient();
  let data: Record<string, unknown> | null = null;

  const withProfile = await admin
    .from("components_library")
    .select("id,created_by,slug,title,description,tags,category,premium,price_cents,purchase_url,background_kind,background,thumbnail_path,views_count,remixes_count,downloads_count,created_at,updated_at,profiles:created_by(full_name,avatar_url,subscription_tier,subscription_status)")
    .eq("slug", slug)
    .eq("is_public", true)
    .maybeSingle();

  if (withProfile.error) {
    const msg = String((withProfile.error as { message?: unknown }).message || "").toLowerCase();
    if (
      msg.includes("profiles")
      || msg.includes("created_by")
      || msg.includes("subscription_tier")
      || msg.includes("subscription_status")
      || msg.includes("background_kind")
    ) {
      const fallback = await admin
        .from("components_library")
        .select("id,created_by,slug,title,description,tags,category,premium,price_cents,purchase_url,background_kind,background,thumbnail_path,views_count,remixes_count,downloads_count,created_at,updated_at")
        .eq("slug", slug)
        .eq("is_public", true)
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
  return toSummary(data);
}

export async function listMoreComponentsByCreatorSupabase(args: {
  creatorId: string;
  excludeSlug: string;
  limit?: number;
}): Promise<ComponentSummary[]> {
  const admin = getSupabaseAdminClient();
  const creatorId = String(args.creatorId || "").trim();
  const excludeSlug = String(args.excludeSlug || "").trim();
  if (!creatorId || !excludeSlug) return [];

  const limit = Math.min(Math.max(Number(args.limit || 5), 1), 12);
  const { data, error } = await admin
    .from("components_library")
    .select("id,created_by,slug,title,description,tags,category,premium,price_cents,purchase_url,views_count,remixes_count,downloads_count,background,thumbnail_path,created_at,updated_at,profiles:created_by(full_name,avatar_url)")
    .eq("is_public", true)
    .eq("created_by", creatorId)
    .neq("slug", excludeSlug)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return ((data || []) as Record<string, unknown>[]).map(toSummary);
}

export async function listComponentsByCreatorSupabase(args: {
  creatorId: string;
  limit?: number;
}): Promise<ComponentSummary[]> {
  const admin = getSupabaseAdminClient();
  const creatorId = String(args.creatorId || "").trim();
  if (!creatorId) return [];

  const limit = Math.min(Math.max(Number(args.limit || 24), 1), 100);
  const { data, error } = await admin
    .from("components_library")
    .select("id,created_by,slug,title,description,tags,category,premium,price_cents,purchase_url,views_count,remixes_count,downloads_count,background,thumbnail_path,created_at,updated_at,profiles:created_by(full_name,avatar_url)")
    .eq("is_public", true)
    .eq("created_by", creatorId)
    .order("updated_at", { ascending: false })
    .limit(limit);
  if (error) return [];
  return ((data || []) as Record<string, unknown>[]).map(toSummary);
}

export async function listRelatedComponentsSupabase(args: {
  tags?: string[];
  excludeSlug: string;
  excludeCreatorId?: string | null;
  limit?: number;
}): Promise<ComponentSummary[]> {
  const admin = getSupabaseAdminClient();
  const excludeSlug = String(args.excludeSlug || "").trim();
  if (!excludeSlug) return [];

  const limit = Math.min(Math.max(Number(args.limit || 5), 1), 12);
  let query = admin
    .from("components_library")
    .select("id,created_by,slug,title,description,tags,category,premium,price_cents,purchase_url,views_count,remixes_count,downloads_count,background,thumbnail_path,created_at,updated_at,profiles:created_by(full_name,avatar_url)")
    .eq("is_public", true)
    .neq("slug", excludeSlug)
    .order("views_count", { ascending: false })
    .order("updated_at", { ascending: false })
    .limit(limit);

  const normalizedTags = Array.isArray(args.tags)
    ? args.tags.map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean)
    : [];
  if (normalizedTags.length) {
    query = query.overlaps("tags", normalizedTags.slice(0, 12));
  }

  const excludeCreatorId = String(args.excludeCreatorId || "").trim();
  if (excludeCreatorId) {
    query = query.neq("created_by", excludeCreatorId);
  }

  const { data, error } = await query;
  if (error) return [];
  return ((data || []) as Record<string, unknown>[]).map(toSummary);
}

export async function createComponentSupabase(args: {
  userId: string;
  title: string;
  description?: string;
  tags?: string[];
  category?: ComponentCategory;
  code: string;
  backgroundMode?: "code" | "video";
  backgroundVideo?: { fileName: string; bytes: Buffer; contentType?: string };
  premium?: boolean;
  background?: string;
  thumbnail: { fileName: string; bytes: Buffer };
}): Promise<ComponentDetail> {
  const admin = getSupabaseAdminClient();

  const title = String(args.title || "").trim();
  if (!title) throw new Error("Title is required.");
  const category = (args.category || "other") as ComponentCategory;
  const backgroundMode = args.backgroundMode === "video" ? "video" : "code";
  const isBackgroundVideoComponent = category === "background" && backgroundMode === "video";
  let code = String(args.code || "");
  if (!code.trim() && !isBackgroundVideoComponent) throw new Error("Code is required.");

  const slug = await createUniqueComponentSlug(title);
  const now = new Date().toISOString();

  const paths = getComponentStoragePaths(slug);
  const fallbackThumbName = sanitizeThumbName(args.thumbnail.fileName);
  let thumbnailFileName = "thumb_600w.webp";
  let thumbPath = `${paths.thumbPrefix}/${thumbnailFileName}`;

  const uploadBytes = async (storagePath: string, bytes: Buffer, contentType?: string) => {
    const { error } = await admin.storage.from(COMPONENTS_BUCKET).upload(storagePath, bytes, {
      upsert: false,
      contentType,
      cacheControl: "3600",
    });
    if (error) throw error;
  };

  let thumbBytes: Buffer = args.thumbnail.bytes;
  try {
    // Components thumbs are intentionally cropped for a consistent preview grid.
    thumbBytes = await encodeCardThumbWebp(args.thumbnail.bytes, { fit: "cover" });
  } catch {
    thumbnailFileName = fallbackThumbName;
    thumbPath = `${paths.thumbPrefix}/${thumbnailFileName}`;
    thumbBytes = args.thumbnail.bytes;
  }
  await uploadBytes(thumbPath, thumbBytes, guessImageContentType(thumbnailFileName));

  const tags = Array.isArray(args.tags)
    ? args.tags.map((t) => String(t).toLowerCase().trim()).filter(Boolean).slice(0, 20)
    : [];

  let backgroundKind: "unicornstudio" | "video" | null = null;
  let backgroundVideoPath: string | null = null;
  let backgroundPosterPath: string | null = null;
  let backgroundVideoMimeType: string | null = null;
  let backgroundVideoFileName: string | null = null;

  if (isBackgroundVideoComponent) {
    const videoFile = args.backgroundVideo;
    if (!videoFile?.bytes?.length) {
      throw new Error("Background video file is required.");
    }
    backgroundVideoFileName = sanitizeBackgroundVideoName(videoFile.fileName);
    backgroundVideoPath = `${paths.base}/${backgroundVideoFileName}`;
    backgroundVideoMimeType = String(videoFile.contentType || "").trim() || guessVideoContentType(backgroundVideoFileName);
    await uploadBytes(backgroundVideoPath, videoFile.bytes, backgroundVideoMimeType);
    backgroundPosterPath = thumbPath;
    backgroundKind = "video";

    if (!code.trim()) {
      code = buildBackgroundVideoComponentHtml(`/api/components/${encodeURIComponent(slug)}/video`);
    }
  }

  const unicornstudioProjectId =
    category === "background" && !isBackgroundVideoComponent
      ? extractUnicornStudioProjectId(code)
      : null;
  if (unicornstudioProjectId) {
    backgroundKind = "unicornstudio";
  }

  await uploadBytes(paths.codePath, Buffer.from(code, "utf-8"), "text/html; charset=utf-8");

  const baseInsert = {
    slug,
    title,
    description: String(args.description || "").trim() || null,
    tags,
    category: category as string,
    background: String(args.background || "").replace(/^#/, "").trim().toLowerCase() || null,
    created_by: args.userId,
    is_public: true,
    code_path: paths.codePath,
    thumbnail_path: thumbPath,
    created_at: now,
    updated_at: now,
  };

  let includePremium = true;
  let includeUnicornProject = Boolean(unicornstudioProjectId);
  let includeBackgroundMetadata = Boolean(backgroundKind || backgroundVideoPath || backgroundPosterPath);
  let data: unknown = null;
  let error: unknown = null;

  while (true) {
    const insertPayload: Record<string, unknown> = { ...baseInsert };
    if (includeUnicornProject) {
      insertPayload["unicornstudio_project_id"] = unicornstudioProjectId;
    }
    if (includePremium) {
      insertPayload["premium"] = Boolean(args.premium);
    }
    if (includeBackgroundMetadata) {
      insertPayload["background_kind"] = backgroundKind;
      insertPayload["background_video_path"] = backgroundVideoPath;
      insertPayload["background_poster_path"] = backgroundPosterPath;
      insertPayload["background_video_mime_type"] = backgroundVideoMimeType;
      insertPayload["background_video_file_name"] = backgroundVideoFileName;
    }

    ({ data, error } = await admin
      .from("components_library")
      .insert(insertPayload)
      .select("*")
      .single());

    if (!error) break;

    const msg = String((error as { message?: unknown }).message || "").toLowerCase();
    const missingBackgroundVideoMetadata =
      msg.includes("background_kind")
      || msg.includes("background_video_path")
      || msg.includes("background_poster_path")
      || msg.includes("background_video_mime_type")
      || msg.includes("background_video_file_name");
    if (missingBackgroundVideoMetadata && includeBackgroundMetadata) {
      if (isBackgroundVideoComponent) {
        throw new Error("Background video uploads require the latest database migration.");
      }
      includeBackgroundMetadata = false;
      continue;
    }
    if (msg.includes("unicornstudio_project_id") && includeUnicornProject) {
      includeUnicornProject = false;
      continue;
    }
    if (msg.includes("premium") && includePremium) {
      includePremium = false;
      continue;
    }
    break;
  }

  if (error) throw error;
  return { ...toSummary(data as Record<string, unknown>), code };
}

export async function listBackgroundComponentsForPresets(): Promise<
  Array<
    | {
        slug: string;
        title: string;
        premium: boolean;
        thumbnailFile?: string;
        kind: "unicornstudio";
        unicornstudioProjectId: string;
      }
    | {
        slug: string;
        title: string;
        premium: boolean;
        thumbnailFile?: string;
        kind: "video";
      }
  >
> {
  const admin = getSupabaseAdminClient();
  let includePremium = true;
  let includeBackgroundMetadata = true;

  while (true) {
    const selectFields = [
      "slug",
      "title",
      "thumbnail_path",
      "unicornstudio_project_id",
      includeBackgroundMetadata
        ? "background_kind,background_video_path"
        : null,
      includePremium ? "premium" : null,
    ].filter(Boolean).join(",");

    let query = admin
      .from("components_library")
      .select(selectFields)
      .eq("is_public", true)
      .eq("category", "background")
      .order("updated_at", { ascending: false })
      .limit(50);

    if (includeBackgroundMetadata) {
      query = query.or("unicornstudio_project_id.not.is.null,background_video_path.not.is.null");
    } else {
      query = query.not("unicornstudio_project_id", "is", null);
    }

    const { data, error } = await query;
    if (error) {
      const msg = String((error as { message?: unknown }).message || "").toLowerCase();
      const missingBackgroundVideoMetadata =
        msg.includes("background_kind") || msg.includes("background_video_path");
      if (missingBackgroundVideoMetadata && includeBackgroundMetadata) {
        includeBackgroundMetadata = false;
        continue;
      }
      if (msg.includes("premium") && includePremium) {
        includePremium = false;
        continue;
      }
      if (msg.includes("unicornstudio_project_id")) {
        return [];
      }
      throw error;
    }

    const rows = ((data || []) as unknown) as Record<string, unknown>[];
    return rows
      .map((row) => {
        const slug = normalizeComponentStorageSlug(asString(row["slug"]));
        const title = asString(row["title"]);
        const thumbnailPath = coerceComponentThumbnailObjectPath(slug, row["thumbnail_path"]);
        const backgroundKind = asNullableString(row["background_kind"]);
        const backgroundVideoPath = asNullableString(row["background_video_path"]);
        const unicornstudioProjectId = asNullableString(row["unicornstudio_project_id"]);
        if (!slug) return null;

        const base = {
          slug,
          title: title || slug,
          premium: Boolean(row["premium"]),
          thumbnailFile: thumbnailPath ? path.posix.basename(thumbnailPath) : undefined,
        };

        if (
          (backgroundKind === "video" && backgroundVideoPath)
          || (!backgroundKind && backgroundVideoPath && !unicornstudioProjectId)
        ) {
          return {
            ...base,
            kind: "video" as const,
          };
        }

        if (!unicornstudioProjectId) return null;
        return {
          ...base,
          kind: "unicornstudio" as const,
          unicornstudioProjectId,
        };
      })
      .filter((v): v is NonNullable<typeof v> => Boolean(v));
  }
}

function sanitizeThumbName(name: string) {
  const base = String(name || "thumb.png").trim() || "thumb.png";
  const ext = path.extname(base).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) {
    return `thumb${ext === ".jpeg" ? ".jpg" : ext}`;
  }
  return "thumb.png";
}

function sanitizeBackgroundVideoName(name: string) {
  const base = String(name || "background.mp4").trim() || "background.mp4";
  const ext = path.extname(base).toLowerCase();
  if ([".mp4", ".webm", ".ogg", ".mov", ".m4v"].includes(ext)) {
    return `background${ext}`;
  }
  return "background.mp4";
}

function guessImageContentType(fileName: string) {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    default:
      return "application/octet-stream";
  }
}

function guessVideoContentType(fileName: string) {
  const ext = path.extname(fileName).toLowerCase();
  switch (ext) {
    case ".mp4":
    case ".m4v":
      return "video/mp4";
    case ".webm":
      return "video/webm";
    case ".ogg":
      return "video/ogg";
    case ".mov":
      return "video/quicktime";
    default:
      return "application/octet-stream";
  }
}

function escapeHtmlAttribute(value: string) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

function buildBackgroundVideoComponentHtml(videoUrl: string) {
  const safeVideoUrl = escapeHtmlAttribute(videoUrl);
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Background Video</title>
  </head>
  <body style="margin:0;background:#05070b;color:#f8fafc;font-family:Inter,ui-sans-serif,system-ui,sans-serif;">
    <section style="position:relative;min-height:100vh;overflow:hidden;background:#05070b;">
      <video
        autoplay
        muted
        loop
        playsinline
        preload="metadata"
        src="${safeVideoUrl}"
        style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover"
      ></video>
      <div style="position:absolute;inset:0;background:linear-gradient(180deg,rgba(5,7,11,0.1),rgba(5,7,11,0.72) 78%,rgba(5,7,11,0.95));"></div>
      <div style="position:relative;z-index:1;display:flex;min-height:100vh;align-items:flex-end;padding:48px;">
        <div style="max-width:720px;">
          <div style="margin-bottom:14px;font-size:12px;font-weight:700;letter-spacing:0.24em;text-transform:uppercase;opacity:0.76;">
            Video Background
          </div>
          <h1 style="margin:0;font-size:clamp(2.6rem,7vw,5.6rem);line-height:0.98;">
            Uploaded motion backdrop
          </h1>
          <p style="margin:18px 0 0;max-width:560px;font-size:16px;line-height:1.6;color:rgba(226,232,240,0.82);">
            This background asset was published from the Components library and can be applied directly from the editor background picker.
          </p>
        </div>
      </div>
    </section>
  </body>
</html>`;
}
