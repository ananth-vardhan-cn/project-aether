import { NextResponse } from "next/server";

import {
  contentTypeFromPath,
  getFromMemoryBlobCache,
  setInMemoryBlobCache,
  type MemoryBlobCacheEntry,
} from "@/app/api/_shared/blob-cache";
import { AccessError, enforceGate, getMarketplaceTemplateGate } from "@/lib/access-gating";
import { getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MEMORY_CACHE_TTL_MS = 2 * 60 * 1000;
const MEMORY_CACHE_MAX_ENTRIES = 200;
const memoryCache = new Map<string, MemoryBlobCacheEntry>();

const ASSET_CONTENT_TYPES = {
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
} as const;

export async function GET(
  request: Request,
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
    await enforceGate(request, gate);

    const admin = getSupabaseAdminClient();
    const storagePath = `${getMarketplaceStoragePaths(slug).filesPrefix}/${relPath}`;
    const cacheKey = `${slug}:${relPath}`;
    const cached = getFromMemoryBlobCache(memoryCache, cacheKey);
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

    const contentType = contentTypeFromPath(relPath, ASSET_CONTENT_TYPES);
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
        // Cache template assets briefly; they rarely change, but avoid long-lived stale previews.
        "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
    return res;
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
