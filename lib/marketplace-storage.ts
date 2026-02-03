import path from "path";
import { existsSync } from "fs";
import fs from "fs/promises";
import type {
  MarketplaceTemplate,
  TemplateFileEntry,
  TemplateManifest,
} from "@/lib/marketplace-types";

const MARKETPLACE_ROOT = path.join(process.cwd(), ".marketplace");
const TEMPLATES_DIR = path.join(MARKETPLACE_ROOT, "templates");
const ZIPS_DIR = path.join(MARKETPLACE_ROOT, "zips");
const MEDIA_DIR = path.join(MARKETPLACE_ROOT, "media");
const INDEX_PATH = path.join(MARKETPLACE_ROOT, "index.json");

const IGNORED_DIRS = new Set(["__MACOSX", ".git", "node_modules"]);
const IGNORED_FILES = new Set([".DS_Store", "manifest.json"]);
const TEXT_EXTENSIONS = new Set([
  ".html",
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

export async function ensureMarketplaceStorage() {
  await fs.mkdir(TEMPLATES_DIR, { recursive: true });
  await fs.mkdir(ZIPS_DIR, { recursive: true });
  await fs.mkdir(MEDIA_DIR, { recursive: true });
  if (!existsSync(INDEX_PATH)) {
    await fs.writeFile(INDEX_PATH, JSON.stringify([], null, 2));
  }
}

export function getTemplateDir(slug: string) {
  return path.join(TEMPLATES_DIR, slug);
}

export function getManifestPath(slug: string) {
  return path.join(getTemplateDir(slug), "manifest.json");
}

export function getZipPath(slug: string) {
  return path.join(ZIPS_DIR, `${slug}.zip`);
}

export function getMediaDir(slug: string) {
  return path.join(MEDIA_DIR, slug);
}

export async function readMarketplaceIndex(): Promise<MarketplaceTemplate[]> {
  await ensureMarketplaceStorage();
  const raw = await fs.readFile(INDEX_PATH, "utf-8");
  try {
    const parsed = JSON.parse(raw) as MarketplaceTemplate[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function writeMarketplaceIndex(items: MarketplaceTemplate[]) {
  await ensureMarketplaceStorage();
  await fs.writeFile(INDEX_PATH, JSON.stringify(items, null, 2));
}

export async function getMarketplaceTemplateBySlug(slug: string) {
  const items = await readMarketplaceIndex();
  return items.find((item) => item.slug === slug) ?? null;
}

export function slugifyTemplateName(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function createUniqueSlug(base: string) {
  const items = await readMarketplaceIndex();
  const existing = new Set(items.map((item) => item.slug));
  if (!existing.has(base)) return base;
  let counter = 2;
  while (existing.has(`${base}-${counter}`)) {
    counter += 1;
  }
  return `${base}-${counter}`;
}

function isBinaryExtension(extension: string) {
  if (!extension) return false;
  if (TEXT_EXTENSIONS.has(extension)) return false;
  if (BINARY_EXTENSIONS.has(extension)) return true;
  return false;
}

export async function buildManifest(
  slug: string,
  templateDir: string
): Promise<TemplateManifest> {
  const files = await collectFiles(templateDir);
  const entryPath = selectEntryPath(files);
  return { slug, entryPath, files };
}

export function resolveTemplateFile(slug: string, filePath: string) {
  const templateDir = getTemplateDir(slug);
  const sanitized = filePath.replace(/\\/g, "/");
  if (!sanitized || sanitized.includes("..")) return null;
  const resolved = path.resolve(templateDir, sanitized);
  const relative = path.relative(templateDir, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return resolved;
}

export function resolveTemplateMedia(slug: string, mediaPath: string) {
  const dir = getMediaDir(slug);
  const sanitized = mediaPath.replace(/\\/g, "/");
  if (!sanitized || sanitized.includes("..")) return null;
  const resolved = path.resolve(dir, sanitized);
  const relative = path.relative(dir, resolved);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return resolved;
}

async function collectFiles(
  directory: string,
  baseDir: string = directory
): Promise<TemplateFileEntry[]> {
  const entries = await fs.readdir(directory, { withFileTypes: true });
  const files: TemplateFileEntry[] = [];

  for (const entry of entries) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      const nested = await collectFiles(
        path.join(directory, entry.name),
        baseDir
      );
      files.push(...nested);
      continue;
    }

    if (IGNORED_FILES.has(entry.name)) continue;
    if (entry.name.startsWith(".")) continue;

    const absolute = path.join(directory, entry.name);
    const relative = path.relative(baseDir, absolute).replace(/\\/g, "/");
    const stats = await fs.stat(absolute);
    const extension = path.extname(entry.name).toLowerCase();
    const type = isBinaryExtension(extension) ? "binary" : "text";
    files.push({
      path: relative,
      size: stats.size,
      extension,
      type,
    });
  }

  return files.sort((a, b) => a.path.localeCompare(b.path));
}

function selectEntryPath(files: TemplateFileEntry[]) {
  if (!files.length) return undefined;
  const htmlFiles = files.filter((file) => file.path.endsWith(".html"));
  if (!htmlFiles.length) return undefined;
  const exact = htmlFiles.find((file) => file.path === "index.html");
  if (exact) return exact.path;
  return htmlFiles.sort(
    (a, b) => a.path.split("/").length - b.path.split("/").length
  )[0]?.path;
}
