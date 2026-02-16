import { type CmsFieldType } from "../hooks/useCmsCollectionDetails";
import { fileNameToPageSlug, pageSlugToFileName } from "./projectPagesSync";
import { removeFile } from "./siteFiles";
import type { File, Project } from "../types";

export const createNewProject = (): Partial<Project> => ({
  name: "Untitled Spark",
  files: [],
  previewCode: "",
  messages: [],
});

export const mergeFiles = (currentFiles: File[], newFiles: File[]): File[] => {
  const normalizePath = (path: string) => {
    if (path.startsWith("./")) return path.slice(2);
    if (path.startsWith("/")) return path.slice(1);
    return path;
  };

  const fileMap = new Map(currentFiles.map((f) => [normalizePath(f.name), f]));
  newFiles.forEach((f) => {
    const normalizedName = normalizePath(f.name);
    fileMap.set(normalizedName, { ...f, name: normalizedName });
  });
  return Array.from(fileMap.values());
};

export const computeFilesSignature = (files: File[]) => {
  const parts = files
    .slice()
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((file) => `${file.name}\u0000${file.content}`);
  return parts.join("\u0001");
};

export const isHtmlFileName = (fileName: string) => /\.(html?|HTML?)$/.test(String(fileName || ""));

export const listHtmlPageFiles = (files: File[]) => {
  const names = removeFile(files || [], "snippets.json")
    .map((file) => String(file.name || "").trim())
    .filter(Boolean)
    .filter(isHtmlFileName);
  const deduped = Array.from(new Set(names));
  const indexName = deduped.find((name) => name.toLowerCase() === "index.html");
  const rest = deduped
    .filter((name) => name !== indexName)
    .sort((a, b) => a.localeCompare(b));
  return indexName ? [indexName, ...rest] : rest;
};

export const inferTemplateFileType = (filePath: string): File["type"] => {
  const extension = String(filePath || "").split(".").pop()?.toLowerCase();
  switch (extension) {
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
};

export const truncateReferenceText = (text: string, maxChars: number) => {
  const source = String(text || "");
  if (source.length <= maxChars) return source;
  return `${source.slice(0, maxChars)}\n\n[...truncated ${source.length - maxChars} chars...]`;
};

export const utf8ByteLength = (text: string) => {
  const source = String(text || "");
  try {
    return new TextEncoder().encode(source).length;
  } catch {
    return source.length;
  }
};

export type ProjectPageSnapshot = {
  pageSlug: string;
  code: string;
  sortOrder: number;
  updatedAt: string;
};

export const mergeProjectFilesWithPageRows = (files: File[], pages: ProjectPageSnapshot[]): File[] => {
  const baseFiles = removeFile(files || [], "snippets.json");
  const nonHtmlFiles = baseFiles.filter((file) => !isHtmlFileName(file.name));
  const legacyHtmlFiles = baseFiles.filter((file) => isHtmlFileName(file.name));
  if (!pages.length) return [...legacyHtmlFiles, ...nonHtmlFiles];

  const legacyHtmlBySlug = new Map<string, File>();
  for (const file of legacyHtmlFiles) {
    legacyHtmlBySlug.set(fileNameToPageSlug(file.name), file);
  }

  const sortedPages = pages
    .slice()
    .sort((a, b) => {
      if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
      return String(b.updatedAt || "").localeCompare(String(a.updatedAt || ""));
    });

  const htmlFiles: File[] = [];
  const usedSlugs = new Set<string>();
  for (const page of sortedPages) {
    const slug = fileNameToPageSlug(pageSlugToFileName(page.pageSlug || "home"));
    if (!slug || usedSlugs.has(slug)) continue;
    usedSlugs.add(slug);
    const legacy = legacyHtmlBySlug.get(slug);
    htmlFiles.push({
      name: pageSlugToFileName(slug),
      content: legacy?.content || page.code || "",
      type: "html",
    });
  }

  for (const [slug, legacyFile] of legacyHtmlBySlug.entries()) {
    if (usedSlugs.has(slug)) continue;
    htmlFiles.push({
      ...legacyFile,
      name: pageSlugToFileName(slug),
      type: "html",
    });
  }

  return [...htmlFiles, ...nonHtmlFiles];
};

export const buildNewPageHtml = (pageTitle: string) => `<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${pageTitle}</title>
</head>
<body>
    <main style="padding:40px;font-family:system-ui,sans-serif;">
        <h1>${pageTitle}</h1>
        <p>Start building this page.</p>
    </main>
</body>
</html>`;

export const NEW_PAGE_PLACEHOLDER_TEXT = "Start building this page.";

export const isNewPagePlaceholderHtml = (html: string) => {
  const source = String(html || "");
  if (!source.trim()) return false;
  if (source.includes(`<p>${NEW_PAGE_PLACEHOLDER_TEXT}</p>`)) return true;
  return /start\s+building\s+this\s+page\./i.test(source);
};

export const CMS_FIELD_TYPE_OPTIONS: CmsFieldType[] = [
  "text",
  "richtext",
  "image",
  "number",
  "date",
  "url",
  "boolean",
  "select",
  "icon",
  "link",
];

export const buildDynamicPageHtml = (collectionName: string) => `<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${collectionName} Item</title>
</head>
<body>
    <main style="padding:40px;font-family:system-ui,sans-serif;">
        <h1>{{title}}</h1>
        <p>{{text}}</p>
    </main>
</body>
</html>`;

export function coerceCmsDraftValue(fieldType: CmsFieldType, rawValue: unknown) {
  if (fieldType === "boolean") return Boolean(rawValue);
  if (fieldType === "number") {
    const parsed = Number(rawValue);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  return String(rawValue ?? "");
}
