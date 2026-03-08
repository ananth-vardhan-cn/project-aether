import "server-only";

import { ISOLATED_PREVIEW_IFRAME_SANDBOX } from "@/lib/isolated-preview";

const ISOLATED_PREVIEW_CSP = [
  `sandbox ${ISOLATED_PREVIEW_IFRAME_SANDBOX}`,
  "default-src 'none'",
  "script-src 'self' https: http: 'unsafe-inline' 'unsafe-eval' blob: data:",
  "style-src 'self' https: http: 'unsafe-inline'",
  "img-src 'self' https: http: data: blob:",
  "font-src 'self' https: http: data:",
  "connect-src 'self' https: http:",
  "media-src 'self' https: http: data: blob:",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self' https: http:",
  "frame-ancestors 'self'",
].join("; ");

const ISOLATED_PREVIEW_PERMISSIONS_POLICY = [
  "accelerometer=()",
  "ambient-light-sensor=()",
  "autoplay=(self)",
  "camera=()",
  "display-capture=()",
  "encrypted-media=()",
  "geolocation=()",
  "gyroscope=()",
  "hid=()",
  "microphone=()",
  "midi=()",
  "payment=()",
  "usb=()",
  "xr-spatial-tracking=()",
].join(", ");

export function withIsolatedHtmlPreviewHeaders(extra?: Record<string, string>) {
  return {
    "Content-Type": "text/html; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "X-Robots-Tag": "noindex, nofollow",
    "Content-Security-Policy": ISOLATED_PREVIEW_CSP,
    "Permissions-Policy": ISOLATED_PREVIEW_PERMISSIONS_POLICY,
    ...(extra || {}),
  };
}
