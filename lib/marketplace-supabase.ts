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

const MARKETPLACE_BUCKET = "marketplace";
const TEMPLATE_PREFIX = "templates";

const TEXT_EXTENSIONS = new Set([
  ".html",
  ".htm",
  ".css",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".json",
  ".md",
  ".mdx",
  ".txt",
  ".csv",
  ".yml",
  ".yaml",
  ".svg",
  ".env",
  ".env.example",
]);
const BINARY_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".webp",
  ".avif",
  ".ico",
  ".zip",
  ".mp4",
  ".mov",
  ".mp3",
  ".pdf",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
]);

function isBinaryExtension(extension: string) {
  if (!extension) return false;
  if (TEXT_EXTENSIONS.has(extension)) return false;
  if (BINARY_EXTENSIONS.has(extension)) return true;
  return false;
}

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

function sanitizeZipPath(entryName: string) {
  const normalized = entryName.replace(/\\/g, "/");
  if (!normalized) return null;
  if (normalized.startsWith("/")) return null;
  if (normalized.includes("..")) return null;
  if (normalized.startsWith("__MACOSX")) return null;
  return normalized;
}

function isIgnoredZipPath(normalized: string) {
  if (!normalized) return true;
  if (normalized.startsWith(".git/")) return true;
  if (normalized.includes("/.git/")) return true;
  if (normalized.startsWith("node_modules/")) return true;
  if (normalized.includes("/node_modules/")) return true;
  if (normalized.startsWith(".DS_Store")) return true;
  return false;
}

export async function listMarketplaceTemplates(): Promise<MarketplaceTemplate[]> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("marketplace_templates")
    .select("*")
    .eq("is_public", true)
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data || []).map(toTemplateResponse);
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
  const manifest = data["manifest"];
  return (manifest as TemplateManifest) || null;
}

export async function getMarketplacePublicUrl(storagePath: string) {
  const admin = getSupabaseAdminClient();
  const { data } = admin.storage.from(MARKETPLACE_BUCKET).getPublicUrl(storagePath);
  return data.publicUrl;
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
  const isZip = lowerName.endsWith(".zip");
  const isHtml = lowerName.endsWith(".html") || lowerName.endsWith(".htm");
  if (!isZip && !isHtml) {
    throw new Error("Only .zip packs or single .html files are supported.");
  }

  const baseName =
    args.nameInput.trim() || fileName.replace(/\.(zip|html?|htm)$/i, "").trim();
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

  const maybeStripTopLevel = (names: string[]) => {
    const topLevel = new Set(names.map((n) => n.split("/")[0]).filter(Boolean));
    const hasRootFiles = names.some((n) => !n.includes("/"));
    return topLevel.size === 1 && !hasRootFiles ? `${Array.from(topLevel)[0]}/` : null;
  };

  if (isZip) {
    // Store the original zip for downloads.
    await uploadBytes(paths.zipPath, buffer);

    const zip = new AdmZip(buffer);
    const entries = zip.getEntries();

    const safeNames = entries
      .filter((e) => !e.isDirectory)
      .map((e) => sanitizeZipPath(e.entryName))
      .filter((n): n is string => Boolean(n))
      .filter((n) => !isIgnoredZipPath(n));

    const stripPrefix = maybeStripTopLevel(safeNames);

    for (const entry of entries) {
      if (entry.isDirectory) continue;
      let normalized = sanitizeZipPath(entry.entryName);
      if (!normalized) continue;
      if (stripPrefix && normalized.startsWith(stripPrefix)) {
        normalized = normalized.slice(stripPrefix.length);
      }
      if (isIgnoredZipPath(normalized)) continue;

      const bytes = entry.getData();
      const relPath = normalized;
      const storagePath = `${paths.filesPrefix}/${relPath}`;
      await uploadBytes(storagePath, bytes);

      const extension = path.extname(relPath).toLowerCase();
      fileEntries.push({
        path: relPath,
        size: bytes.length,
        extension,
        type: isBinaryExtension(extension) ? "binary" : "text",
      });
    }
  } else {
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
  }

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
