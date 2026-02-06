import 'server-only';

import path from "path";

import type { ComponentCategory, ComponentDetail, ComponentSummary } from "@/lib/components-types";
import { slugify } from "@/lib/slugify";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { extractUnicornStudioProjectId } from "@/lib/background-presets";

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
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function toSummary(row: Record<string, unknown>): ComponentSummary {
  const thumbnailPath = asString(row["thumbnail_path"]);
  return {
    id: asString(row["id"]),
    slug: asString(row["slug"]),
    title: asString(row["title"]),
    description: asString(row["description"]),
    tags: asStringArray(row["tags"]),
    category: (asString(row["category"]) || "other") as ComponentCategory,
    premium: Boolean(row["premium"]),
    background: asString(row["background"]) || undefined,
    thumbnailFile: thumbnailPath ? path.posix.basename(thumbnailPath) : undefined,
    viewsCount: asNullableNumber(row["views_count"]) ?? undefined,
    downloadsCount: asNullableNumber(row["downloads_count"]) ?? undefined,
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

type ComponentsSortKey = "latest" | "views" | "downloads";
type TimeframeKey = "all" | "3days" | "week" | "month" | "year";

function getCutoffIso(timeframe: TimeframeKey) {
  if (timeframe === "all") return null;
  const now = new Date();
  const cutoff = new Date(now);
  switch (timeframe) {
    case "3days":
      cutoff.setDate(cutoff.getDate() - 3);
      break;
    case "week":
      cutoff.setDate(cutoff.getDate() - 7);
      break;
    case "month":
      cutoff.setMonth(cutoff.getMonth() - 1);
      break;
    case "year":
      cutoff.setFullYear(cutoff.getFullYear() - 1);
      break;
  }
  return cutoff.toISOString();
}

export async function listComponentsSupabase(args?: {
  page?: number;
  limit?: number;
  q?: string;
  category?: ComponentCategory | "all";
  sort?: ComponentsSortKey;
  timeframe?: TimeframeKey;
}): Promise<{ items: ComponentSummary[]; hasMore: boolean }> {
  const admin = getSupabaseAdminClient();
  const limit = Math.min(Math.max(Number(args?.limit || 30), 1), 100);
  const page = Math.max(Number(args?.page || 1), 1);
  const from = (page - 1) * limit;
  const to = from + limit; // fetch 1 extra for hasMore

  const q = String(args?.q || "").trim();
  const category = (args?.category || "all") as ComponentCategory | "all";
  const sort = (args?.sort || "latest") as ComponentsSortKey;
  const timeframe = (args?.timeframe || "all") as TimeframeKey;
  const cutoffIso = sort === "latest" ? null : getCutoffIso(timeframe);

  let query = admin
    .from("components_library")
    .select("id,slug,title,description,tags,category,premium,background,thumbnail_path,views_count,downloads_count,created_at,updated_at")
    .eq("is_public", true)
    .range(from, to);

  if (cutoffIso) {
    query = query.gte("created_at", cutoffIso);
  }

  if (sort === "views") {
    query = query.order("views_count", { ascending: false }).order("updated_at", { ascending: false });
  } else if (sort === "downloads") {
    query = query.order("downloads_count", { ascending: false }).order("updated_at", { ascending: false });
  } else {
    query = query.order("updated_at", { ascending: false });
  }

  if (category !== "all") {
    query = query.eq("category", category);
  }

  if (q) {
    const safeQ = q.replace(/[^a-z0-9\s_-]/gi, " ").trim();
    if (safeQ) {
      const pattern = `%${safeQ}%`;
      query = query.or(`title.ilike.${pattern},description.ilike.${pattern}`);
    }
  }

  const { data, error } = await query;
  if (error) throw error;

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

  const codePath = asString((data as Record<string, unknown>)["code_path"]);
  if (!codePath) return null;

  const { data: file, error: dlError } = await admin.storage.from(COMPONENTS_BUCKET).download(codePath);
  if (dlError || !file) return null;
  const buf = Buffer.from(await file.arrayBuffer());
  const code = buf.toString("utf-8");

  return { ...toSummary(data), code };
}

export async function getComponentThumbnailUrlSupabase(slug: string): Promise<string | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("components_library")
    .select("thumbnail_path")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  const thumbnailPath = asString((data as Record<string, unknown> | null)?.["thumbnail_path"]);
  if (!thumbnailPath) return null;
  const { data: url } = admin.storage.from(COMPONENTS_BUCKET).getPublicUrl(thumbnailPath);
  return url.publicUrl;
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

  const thumbnailFileName = sanitizeThumbName(args.thumbnail.fileName);
  const paths = getComponentStoragePaths(slug);
  const thumbPath = `${paths.thumbPrefix}/${thumbnailFileName}`;

  const uploadBytes = async (storagePath: string, bytes: Buffer, contentType?: string) => {
    const { error } = await admin.storage.from(COMPONENTS_BUCKET).upload(storagePath, bytes, {
      upsert: false,
      contentType,
      cacheControl: "3600",
    });
    if (error) throw error;
  };

  await uploadBytes(paths.codePath, Buffer.from(code, "utf-8"), "text/html; charset=utf-8");
  await uploadBytes(thumbPath, args.thumbnail.bytes, guessImageContentType(thumbnailFileName));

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
    // `premium` column was removed; keep this query compatible.
    .select("slug,title,thumbnail_path,unicornstudio_project_id")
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
    throw error;
  }

  const rows = (data || []) as Record<string, unknown>[];
  return rows
    .map((row) => {
      const slug = asString(row["slug"]);
      const title = asString(row["title"]);
      const unicornstudioProjectId = asNullableString(row["unicornstudio_project_id"]);
      const thumbnailPath = asString(row["thumbnail_path"]);
      if (!slug || !unicornstudioProjectId) return null;
      return {
        slug,
        title: title || slug,
        premium: false,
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
