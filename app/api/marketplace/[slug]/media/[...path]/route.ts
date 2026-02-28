import { NextResponse } from "next/server";
import path from "path";

import { getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type MemoryCacheEntry = {
  body: Blob;
  contentType: string;
  expiresAt: number;
};

const MEMORY_CACHE_TTL_MS = 5 * 60 * 1000;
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
    case ".png":
      return "image/png";
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".gif":
      return "image/gif";
    case ".svg":
      return "image/svg+xml";
    default:
      return "application/octet-stream";
  }
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; path: string[] }> }
) {
  const { slug, path: mediaPath } = await params;
  const relPath = (mediaPath || []).join("/");
  if (!relPath || relPath.includes("..") || relPath.startsWith("/")) {
    return NextResponse.json({ error: "Invalid media path." }, { status: 400 });
  }

  try {
    const cacheKey = `${slug}:${relPath}`;
    const cached = getFromMemoryCache(cacheKey);
    if (cached) {
      return new NextResponse(cached.body, {
        headers: {
          "Content-Type": cached.contentType,
          "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
        },
      });
    }

    const admin = getSupabaseAdminClient();
    const storagePath = `${getMarketplaceStoragePaths(slug).mediaPrefix}/${relPath}`;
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
        // Make card thumbnails/screenshots feel instant on repeat visits.
        // Use CDN caching in production (s-maxage) and browser caching (max-age).
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
    return res;
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
