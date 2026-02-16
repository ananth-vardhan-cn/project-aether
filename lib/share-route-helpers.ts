import { normalizePageSlug } from "@/lib/page-path";

export function normalizeRequestedPath(input: string) {
  const value = String(input || "")
    .trim()
    .toLowerCase()
    .replace(/\\/g, "/")
    .replace(/[#?].*$/, "")
    .replace(/^\/+|\/+$/g, "");
  return value;
}

export function requestedPathSegments(input: string) {
  return normalizeRequestedPath(input)
    .split("/")
    .map((part) => normalizePageSlug(part).replace(/\//g, "-"))
    .filter(Boolean);
}

export function normalizeItemSlug(input: string) {
  return String(input || "")
    .toLowerCase()
    .trim()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function buildShareCanonicalUrl(request: Request, shareId: string, pathSegments: string[]) {
  const envSite = String(process.env.NEXT_PUBLIC_SITE_URL || "").trim();
  if (envSite) {
    const base = envSite.replace(/\/+$/, "");
    const tail = pathSegments.length > 0 ? `/${pathSegments.join("/")}` : "";
    return `${base}/share/${encodeURIComponent(shareId)}${tail}`;
  }

  try {
    const requestUrl = new URL(request.url);
    const origin = `${requestUrl.protocol}//${requestUrl.host}`;
    const tail = pathSegments.length > 0 ? `/${pathSegments.join("/")}` : "";
    return `${origin}/share/${encodeURIComponent(shareId)}${tail}`;
  } catch {
    return "";
  }
}
