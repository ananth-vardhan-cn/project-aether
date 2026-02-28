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
  sort?: ListingSort;
  time?: ListingTimeframe;
}): Promise<{ items: ComponentSummary[]; hasMore: boolean }> {
  const admin = getSupabaseAdminClient();
  const limit = Math.min(Math.max(Number(args?.limit || 30), 1), 100);
  const page = Math.max(Number(args?.page || 1), 1);
  const from = (page - 1) * limit;
  const to = from + limit; // fetch 1 extra for hasMore

  const q = String(args?.q || "").trim();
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
    .select("id,created_by,slug,title,description,tags,category,premium,price_cents,purchase_url,background,thumbnail_path,views_count,remixes_count,downloads_count,created_at,updated_at,profiles:created_by(full_name,avatar_url,subscription_tier,subscription_status)")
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
    ) {
      const fallback = await admin
        .from("components_library")
        .select("id,created_by,slug,title,description,tags,category,premium,price_cents,purchase_url,background,thumbnail_path,views_count,remixes_count,downloads_count,created_at,updated_at")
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

export async function getComponentThumbnailUrlSupabase(slug: string): Promise<string | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("components_library")
    .select("slug,thumbnail_path")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  const row = (data as Record<string, unknown> | null) || null;
  if (!row) return null;
  const componentSlug = normalizeComponentStorageSlug(asString(row["slug"]) || slug);
  const thumbnailPath = coerceComponentThumbnailObjectPath(componentSlug, row["thumbnail_path"]);
  if (!thumbnailPath) return null;
  const { data: url, error: signedError } = await admin.storage
    .from(COMPONENTS_BUCKET)
    .createSignedUrl(thumbnailPath, 60);
  if (signedError) throw signedError;
  return url.signedUrl;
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
  premium?: boolean;
  background?: string;
  thumbnail: { fileName: string; bytes: Buffer };
}): Promise<ComponentDetail> {
  const admin = getSupabaseAdminClient();

  const title = String(args.title || "").trim();
  if (!title) throw new Error("Title is required.");
  const code = String(args.code || "");
  if (!code.trim()) throw new Error("Code is required.");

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

  await uploadBytes(paths.codePath, Buffer.from(code, "utf-8"), "text/html; charset=utf-8");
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

  const unicornstudioProjectId =
    (args.category || "other") === "background"
      ? extractUnicornStudioProjectId(code)
      : null;

  const baseInsert = {
    slug,
    title,
    description: String(args.description || "").trim() || null,
    tags,
    category: (args.category || "other") as string,
    background: String(args.background || "").replace(/^#/, "").trim().toLowerCase() || null,
    created_by: args.userId,
    is_public: true,
    code_path: paths.codePath,
    thumbnail_path: thumbPath,
    created_at: now,
    updated_at: now,
  };

  const insertPayload: Record<string, unknown> = {
    ...baseInsert,
    unicornstudio_project_id: unicornstudioProjectId,
    premium: Boolean(args.premium),
  };

  let { data, error } = await admin
    .from("components_library")
    .insert(insertPayload)
    .select("*")
    .single();

  if (error) {
    const msg = String((error as { message?: unknown }).message || "");
    if (msg.toLowerCase().includes("unicornstudio_project_id")) {
      ({ data, error } = await admin
        .from("components_library")
        .insert(baseInsert)
        .select("*")
        .single());
    } else if (msg.toLowerCase().includes("premium")) {
      ({ data, error } = await admin
        .from("components_library")
        .insert({ ...baseInsert, unicornstudio_project_id: unicornstudioProjectId })
        .select("*")
        .single());
    }
  }

  if (error) throw error;
  return { ...toSummary(data as Record<string, unknown>), code };
}

export async function listBackgroundComponentsForPresets(): Promise<
  Array<{
    slug: string;
    title: string;
    premium: boolean;
    thumbnailFile?: string;
    unicornstudioProjectId: string;
  }>
> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("components_library")
    .select("slug,title,thumbnail_path,unicornstudio_project_id,premium")
    .eq("is_public", true)
    .eq("category", "background")
    .not("unicornstudio_project_id", "is", null)
    .order("updated_at", { ascending: false })
    .limit(50);
  if (error) {
    const msg = String((error as { message?: unknown }).message || "");
    if (msg.toLowerCase().includes("unicornstudio_project_id")) {
      return [];
    }
    if (msg.toLowerCase().includes("premium")) {
      return [];
    }
    throw error;
  }

  const rows = (data || []) as Record<string, unknown>[];
  return rows
    .map((row) => {
      const slug = normalizeComponentStorageSlug(asString(row["slug"]));
      const title = asString(row["title"]);
      const unicornstudioProjectId = asNullableString(row["unicornstudio_project_id"]);
      const thumbnailPath = coerceComponentThumbnailObjectPath(slug, row["thumbnail_path"]);
      if (!slug || !unicornstudioProjectId) return null;
      return {
        slug,
        title: title || slug,
        premium: Boolean(row["premium"]),
        thumbnailFile: thumbnailPath ? path.posix.basename(thumbnailPath) : undefined,
        unicornstudioProjectId,
      };
    })
    .filter((v): v is NonNullable<typeof v> => Boolean(v));
}

function sanitizeThumbName(name: string) {
  const base = String(name || "thumb.png").trim() || "thumb.png";
  const ext = path.extname(base).toLowerCase();
  if ([".png", ".jpg", ".jpeg", ".webp", ".gif"].includes(ext)) {
    return `thumb${ext === ".jpeg" ? ".jpg" : ext}`;
  }
  return "thumb.png";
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
