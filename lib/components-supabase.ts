import 'server-only';

import path from "path";

import type { ComponentCategory, ComponentDetail, ComponentSummary } from "@/lib/components-types";
import { slugify } from "@/lib/slugify";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const COMPONENTS_BUCKET = "components";
const COMPONENTS_PREFIX = "components";

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asStringArray(value: unknown) {
  return Array.isArray(value) ? value.map((v) => asString(v)).filter(Boolean) : [];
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

export async function listComponentsSupabase(): Promise<ComponentSummary[]> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("components_library")
    .select("*")
    .eq("is_public", true)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(toSummary);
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

  const { data, error } = await admin
    .from("components_library")
    .insert({
      slug,
      title,
      description: String(args.description || "").trim() || null,
      tags,
      category: (args.category || "other") as string,
      premium: Boolean(args.premium),
      background: String(args.background || "").replace(/^#/, "").trim().toLowerCase() || null,
      created_by: args.userId,
      is_public: true,
      code_path: paths.codePath,
      thumbnail_path: thumbPath,
      created_at: now,
      updated_at: now,
    })
    .select("*")
    .single();

  if (error) throw error;
  return { ...toSummary(data), code };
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
