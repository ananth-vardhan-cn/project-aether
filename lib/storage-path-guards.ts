import { normalizeProjectFilePath } from "@/lib/page-path";

const COMPONENTS_PREFIX = "components";

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function normalizeObjectPath(value: unknown) {
  const raw = asString(value).replace(/\\/g, "/").trim();
  if (!raw) return "";
  return raw.replace(/^\/+/, "").replace(/\/{2,}/g, "/");
}

function hasUnsafeSegments(pathValue: string) {
  const parts = pathValue.split("/");
  return parts.some((part) => !part || part === "." || part === "..");
}

export function normalizeComponentStorageSlug(value: string) {
  return asString(value).trim().toLowerCase();
}

function getExpectedComponentCodePath(slug: string) {
  return `${COMPONENTS_PREFIX}/${slug}/code.html`;
}

export function coerceComponentCodeObjectPath(slug: string, pathValue: unknown) {
  const normalizedSlug = normalizeComponentStorageSlug(slug);
  if (!normalizedSlug) return null;
  const normalizedPath = normalizeObjectPath(pathValue);
  if (!normalizedPath || hasUnsafeSegments(normalizedPath)) return null;
  return normalizedPath === getExpectedComponentCodePath(normalizedSlug) ? normalizedPath : null;
}

export function coerceComponentAssetObjectPath(slug: string, pathValue: unknown) {
  const normalizedSlug = normalizeComponentStorageSlug(slug);
  if (!normalizedSlug) return null;
  const normalizedPath = normalizeObjectPath(pathValue);
  if (!normalizedPath || hasUnsafeSegments(normalizedPath)) return null;
  const expectedPrefix = `${COMPONENTS_PREFIX}/${normalizedSlug}/`;
  return normalizedPath.startsWith(expectedPrefix) ? normalizedPath : null;
}

export function coerceComponentThumbnailObjectPath(slug: string, pathValue: unknown) {
  return coerceComponentAssetObjectPath(slug, pathValue);
}

export function coerceTemplateFilePath(pathValue: unknown) {
  const normalized = normalizeProjectFilePath(asString(pathValue));
  if (!normalized || normalized.startsWith("/") || normalized.includes("\\")) return null;
  if (hasUnsafeSegments(normalized)) return null;
  return normalized;
}
