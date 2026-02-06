import 'server-only';

import AdmZip from "adm-zip";
import path from "path";

import type {
  MarketplaceTemplate,
  TemplateFileEntry,
  TemplateManifest,
} from "@/lib/marketplace-types";
import { slugify } from "@/lib/slugify";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { getCreatedAtCutoffIso, type SortKey, type TimeframeKey } from "@/lib/trending";

const MARKETPLACE_BUCKET = "marketplace";
const TEMPLATE_PREFIX = "templates";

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

function toTemplateResponse(row: Record<string, unknown>): MarketplaceTemplate {
  const coverPath = asString(row["cover_path"]);
  const screenshotPaths = asStringArray(row["screenshot_paths"]);

  const coverImage = coverPath ? path.posix.basename(coverPath) : undefined;
  const screenshots = screenshotPaths.map((p) => path.posix.basename(p));

  return {
    id: asString(row["id"]),
    slug: asString(row["slug"]),
    name: asString(row["name"]),
    description: asString(row["description"]) || undefined,
    author: asString(row["author"]) || undefined,
    premium: Boolean(row["premium"]),
    priceCents: asNullableNumber(row["price_cents"]),
    purchaseUrl: asNullableString(row["purchase_url"]),
    viewsCount: asNullableNumber(row["views_count"]) ?? undefined,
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

export async function listMarketplaceTemplates(args?: {
  page?: number;
  limit?: number;
  q?: string;
  sort?: SortKey;
  timeframe?: TimeframeKey;
}): Promise<{ items: MarketplaceTemplate[]; hasMore: boolean }> {
  const admin = getSupabaseAdminClient();
  const limit = Math.min(Math.max(Number(args?.limit || 24), 1), 100);
  const page = Math.max(Number(args?.page || 1), 1);
  const from = (page - 1) * limit;
  const to = from + limit; // fetch 1 extra for hasMore
  const q = String(args?.q || "").trim();
  const sort: SortKey = args?.sort || "latest";
  const timeframe: TimeframeKey = args?.timeframe || "all";
  const cutoffIso = sort === "latest" ? null : getCreatedAtCutoffIso(timeframe);

  const baseSelect =
    "id,slug,name,description,author,premium,price_cents,purchase_url,views_count,downloads_count,created_at,updated_at,file_count,size_bytes,entry_path,cover_path,screenshot_paths";

  let query = admin
    .from("marketplace_templates")
    .select(baseSelect)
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

  if (q) {
    const safeQ = q.replace(/[^a-z0-9\s_-]/gi, " ").trim();
    if (safeQ) {
      const pattern = `%${safeQ}%`;
      query = query.or(`name.ilike.${pattern},description.ilike.${pattern},author.ilike.${pattern}`);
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
      msg.includes("downloads_count")
    ) {
      // Backwards-compatible fallback if columns haven't been migrated yet.
      let fallbackQuery = admin
        .from("marketplace_templates")
        .select(
          "id,slug,name,description,author,created_at,updated_at,file_count,size_bytes,entry_path,cover_path,screenshot_paths"
        )
        .eq("is_public", true)
        .order("updated_at", { ascending: false })
        .range(from, to);

      if (cutoffIso) {
        fallbackQuery = fallbackQuery.gte("created_at", cutoffIso);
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
  const items = rows.slice(0, limit).map(toTemplateResponse);
  return { items, hasMore };
}

export async function getMarketplaceTemplateBySlug(slug: string): Promise<MarketplaceTemplate | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("marketplace_templates")
    .select("*")
    .eq("slug", slug)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return toTemplateResponse(data);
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
  if ((data as Record<string, unknown>)["is_public"] === false) return null;
  const manifest = data["manifest"];
  return (manifest as TemplateManifest) || null;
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

export async function createMarketplaceTemplateFromUpload(args: {
  userId: string;
  file: File;
  cover: File;
  screenshots: File[];
  nameInput: string;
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
  const maxHtmlBytes = 10 * 1024 * 1024; // 10 MB
  if (typeof args.file.size === "number" && args.file.size > maxHtmlBytes) {
    throw new Error(`HTML file is too large (${Math.ceil(args.file.size / 1024 / 1024)}MB). Max ${Math.round(maxHtmlBytes / 1024 / 1024)}MB.`);
  }

  const baseName =
    args.nameInput.trim() || fileName.replace(/\.(html?|htm)$/i, "").trim();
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
  const coverFileName = `cover${coverExt}`;
  const coverBytes = Buffer.from(await args.cover.arrayBuffer());
  const coverPath = `${paths.mediaPrefix}/${coverFileName}`;
  await uploadBytes(coverPath, coverBytes);

  const screenshotFiles = (args.screenshots || [])
    .filter((f): f is File => f instanceof File)
    .slice(0, 2);
  const screenshotNames: string[] = [];
  const screenshotPaths: string[] = [];
  for (let index = 0; index < screenshotFiles.length; index += 1) {
    const shot = screenshotFiles[index];
    const ext = getImageExtension(shot);
    if (!ext) continue;
    const shotName = `shot-${index + 1}${ext}`;
    const shotPath = `${paths.mediaPrefix}/${shotName}`;
    const shotBytes = Buffer.from(await shot.arrayBuffer());
    await uploadBytes(shotPath, shotBytes);
    screenshotNames.push(shotName);
    screenshotPaths.push(shotPath);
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

  const { data, error } = await admin
    .from("marketplace_templates")
    .insert({
      slug,
      name: baseName,
      description: args.description.trim() || null,
      author: args.author.trim() || null,
      created_by: args.userId,
      is_public: true,
      file_count: manifest.files.length,
      size_bytes: sizeBytes,
      entry_path: entryPath ?? null,
      zip_path: paths.zipPath,
      cover_path: coverPath,
      screenshot_paths: screenshotPaths,
      manifest,
    })
    .select("*")
    .single();

  if (error) throw error;

  return toTemplateResponse(data);
}

export async function downloadMarketplaceTextFile(args: {
  slug: string;
  filePath: string;
}): Promise<{ kind: "text"; content: string } | { kind: "binary" } | { kind: "missing" }> {
  const admin = getSupabaseAdminClient();
  const manifest = await getMarketplaceTemplateManifest(args.slug);
  if (!manifest) return { kind: "missing" };

  const entry = (manifest.files || []).find((f) => f.path === args.filePath);
  if (!entry) return { kind: "missing" };
  if (entry.type === "binary") return { kind: "binary" };

  const storagePath = `${getMarketplaceStoragePaths(args.slug).filesPrefix}/${args.filePath}`;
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
