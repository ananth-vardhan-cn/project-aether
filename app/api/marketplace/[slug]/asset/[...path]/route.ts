import { NextResponse } from "next/server";
import path from "path";

import { getMarketplaceTemplateGate } from "@/lib/access-gating";
import { getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type MemoryCacheEntry = {
  body: Blob;
  contentType: string;
  expiresAt: number;
};

const MEMORY_CACHE_TTL_MS = 2 * 60 * 1000;
const MEMORY_CACHE_MAX_ENTRIES = 200;
const memoryCache = new Map<string, MemoryCacheEntry>();

function getFromMemoryCache(key: string) {
  const hit = memoryCache.get(key);
  if (!hit) return null;
  if (Date.now() > hit.expiresAt) {
    memoryCache.delete(key);
    return null;
  }
  return hit;
}

function setMemoryCache(key: string, entry: Omit<MemoryCacheEntry, "expiresAt">) {
  if (memoryCache.size >= MEMORY_CACHE_MAX_ENTRIES) {
    const firstKey = memoryCache.keys().next().value as string | undefined;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { ...entry, expiresAt: Date.now() + MEMORY_CACHE_TTL_MS });
}

function contentTypeForPath(filePath: string) {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case ".css":
      return "text/css; charset=utf-8";
    case ".js":
      return "text/javascript; charset=utf-8";
    case ".mjs":
      return "text/javascript; charset=utf-8";
    case ".json":
      return "application/json; charset=utf-8";
    case ".html":
      return "text/html; charset=utf-8";
    case ".svg":
      return "image/svg+xml";
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".woff":
      return "font/woff";
    case ".woff2":
      return "font/woff2";
    case ".ttf":
      return "font/ttf";
    default:
      return "application/octet-stream";
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; path: string[] }> }
) {
  const { slug, path: filePathParts } = await params;
  const relPath = (filePathParts || []).join("/");
  if (!relPath || relPath.includes("..") || relPath.startsWith("/")) {
    return NextResponse.json({ error: "Invalid path." }, { status: 400 });
  }

  try {
    const gate = await getMarketplaceTemplateGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    // Keep asset files publicly reachable for iframe previews/remixes.
    // Source-code endpoints (`/manifest`, `/file`) remain gated.

    const admin = getSupabaseAdminClient();
    const storagePath = `${getMarketplaceStoragePaths(slug).filesPrefix}/${relPath}`;
    const cacheKey = `${slug}:${relPath}`;
    const cached = getFromMemoryCache(cacheKey);
    if (cached) {
      return new NextResponse(cached.body, {
        headers: {
          "Content-Type": cached.contentType,
          "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
        },
      });
    }
    const { data, error } = await admin.storage.from("marketplace").download(storagePath);
    if (error || !data) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    const contentType = contentTypeForPath(relPath);
    const body = new Blob([await data.arrayBuffer()], { type: contentType });
    setMemoryCache(cacheKey, { body, contentType });
    const res = new NextResponse(body, {
      headers: {
        "Content-Type": contentType,
        // Cache template assets briefly; they rarely change, but avoid long-lived stale previews.
        "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
