import { NextResponse } from "next/server";

import {
  contentTypeFromPath,
  getFromMemoryBlobCache,
  setInMemoryBlobCache,
  type MemoryBlobCacheEntry,
} from "@/app/api/_shared/blob-cache";
import { getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MEMORY_CACHE_TTL_MS = 5 * 60 * 1000;
const MEMORY_CACHE_MAX_ENTRIES = 200;
const memoryCache = new Map<string, MemoryBlobCacheEntry>();

const MEDIA_CONTENT_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
} as const;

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
    const cached = getFromMemoryBlobCache(memoryCache, cacheKey);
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

    const contentType = contentTypeFromPath(relPath, MEDIA_CONTENT_TYPES);
    const body = new Blob([await data.arrayBuffer()], { type: contentType });
    setInMemoryBlobCache(
      memoryCache,
      cacheKey,
      { body, contentType },
      MEMORY_CACHE_TTL_MS,
      MEMORY_CACHE_MAX_ENTRIES
    );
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
