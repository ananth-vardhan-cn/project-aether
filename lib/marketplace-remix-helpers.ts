import type { TemplateFileEntry, TemplateManifest } from "@/lib/marketplace-types";
import { fileNameToPageSlug, inferProjectFileType, isHtmlPath, normalizeProjectFilePath } from "@/lib/page-path";
import { coerceTemplateFilePath } from "@/lib/storage-path-guards";

export type ProjectFile = {
  name: string;
  content: string;
  type: "html" | "css" | "javascript" | "typescript" | "json";
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNumber(value: unknown, fallback = 0) {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function labelFromSlug(slug: string) {
  if (slug === "home") return "Home";
  const parts = slug
    .split(/[-_/]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1));
  return parts.join(" ") || "Page";
}

export function dedupeProjectFiles(files: ProjectFile[]) {
  const map = new Map<string, ProjectFile>();
  for (const file of files) {
    const normalizedName = normalizeProjectFilePath(file.name);
    if (!normalizedName) continue;
    map.set(normalizedName, {
      name: normalizedName,
      content: asString(file.content),
      type: file.type,
    });
  }
  return Array.from(map.values());
}

export function parseProjectFiles(raw: unknown): ProjectFile[] {
  if (!Array.isArray(raw)) return [];
  return dedupeProjectFiles(
    raw
      .map((entry) => {
        const row = (entry || {}) as Record<string, unknown>;
        const name = normalizeProjectFilePath(asString(row.name || ""));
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

export function injectBaseHref(html: string, baseHref: string) {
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

export function pickPreviewCode(files: ProjectFile[], entryPath: string | null, fallback: string) {
  const normalizedEntry = normalizeProjectFilePath(entryPath || "");
  if (normalizedEntry) {
    const entryFile = files.find((file) => normalizeProjectFilePath(file.name) === normalizedEntry);
    if (entryFile?.content?.trim()) return entryFile.content;
  }
  const indexFile = files.find((file) => normalizeProjectFilePath(file.name).toLowerCase() === "index.html");
  if (indexFile?.content?.trim()) return indexFile.content;
  const firstHtml = files.find((file) => isHtmlPath(file.name));
  if (firstHtml?.content?.trim()) return firstHtml.content;
  return asString(fallback || "");
}

export function coerceManifest(value: unknown): TemplateManifest | null {
  if (!value || typeof value !== "object") return null;
  const row = value as Record<string, unknown>;
  const filesRaw = Array.isArray(row.files) ? row.files : [];
  const byPath = new Map<string, TemplateFileEntry>();
  const files = filesRaw
    .map((entry) => {
      const file = (entry || {}) as Record<string, unknown>;
      const filePath = coerceTemplateFilePath(file.path);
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

  for (const file of files) {
    byPath.set(file.path, file);
  }

  const dedupedFiles = Array.from(byPath.values());
  const entryPath = coerceTemplateFilePath(row.entryPath);
  const normalizedEntryPath = entryPath && dedupedFiles.some((file) => file.path === entryPath)
    ? entryPath
    : undefined;

  return {
    slug: asString(row.slug || ""),
    entryPath: normalizedEntryPath,
    files: dedupedFiles,
  };
}

export function buildPagesFromFiles(files: ProjectFile[], entryPath: string | null, previewCode: string) {
  const htmlBySlug = new Map<string, { slug: string; code: string }>();
  for (const file of files) {
    if (!isHtmlPath(file.name)) continue;
    const slug = fileNameToPageSlug(file.name);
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

  const entrySlug = entryPath && isHtmlPath(entryPath) ? fileNameToPageSlug(entryPath) : null;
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
