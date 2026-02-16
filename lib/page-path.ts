export type ProjectFileType = "html" | "css" | "javascript" | "typescript" | "json";

export function normalizeProjectFilePath(filePath: string) {
  const slash = String(filePath || "").replace(/\\/g, "/").trim();
  if (!slash) return "";
  return slash.replace(/^\.?\/*/, "").replace(/\/{2,}/g, "/");
}

export function inferProjectFileType(filePath: string): ProjectFileType {
  const ext = normalizeProjectFilePath(filePath).split(".").pop()?.toLowerCase();
  switch (ext) {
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
}

export function isHtmlPath(filePath: string) {
  const lower = normalizeProjectFilePath(filePath).toLowerCase();
  return lower.endsWith(".html") || lower.endsWith(".htm");
}

export function normalizePageSlug(input: string) {
  const normalized = String(input || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9/_:-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^[-/]+|[-/]+$/g, "");
  return normalized || "home";
}

export function pageSlugToFileName(slug: string) {
  const normalized = normalizePageSlug(slug);
  return normalized === "home" ? "index.html" : `${normalized}.html`;
}

export function fileNameToPageSlug(fileName: string) {
  const raw = String(fileName || "").trim().toLowerCase();
  if (!raw) return "home";
  if (raw === "index.html" || raw === "index.htm") return "home";
  const withoutExt = raw.replace(/\.(html|htm)$/i, "");
  return normalizePageSlug(withoutExt || "home");
}
