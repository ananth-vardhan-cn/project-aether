import "server-only";

const ISOLATED_PREVIEW_CSP = [
  "sandbox allow-scripts allow-forms allow-modals allow-popups allow-downloads",
  "default-src 'none'",
  "script-src * 'unsafe-inline' 'unsafe-eval' blob: data:",
  "style-src * 'unsafe-inline'",
  "img-src * data: blob:",
  "font-src * data:",
  "connect-src *",
  "media-src * data: blob:",
  "frame-src *",
  "worker-src * blob:",
  "child-src * blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "frame-ancestors 'self'",
].join("; ");

export function withIsolatedHtmlPreviewHeaders(extra?: Record<string, string>) {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Security-Policy": ISOLATED_PREVIEW_CSP,
    ...(extra || {}),
  };
}
