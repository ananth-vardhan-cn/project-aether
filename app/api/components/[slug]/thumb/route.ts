import { NextResponse } from "next/server";

import {
  contentTypeFromPath,
  getFromMemoryBlobCache,
  setInMemoryBlobCache,
  type MemoryBlobCacheEntry,
} from "@/app/api/_shared/blob-cache";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { coerceComponentThumbnailObjectPath, normalizeComponentStorageSlug } from "@/lib/storage-path-guards";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

const MEMORY_CACHE_TTL_MS = 5 * 60 * 1000;
const MEMORY_CACHE_MAX_ENTRIES = 200;
const memoryCache = new Map<string, MemoryBlobCacheEntry>();

const THUMB_CONTENT_TYPES = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
} as const;

export async function GET(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  try {
    const normalizedSlug = normalizeComponentStorageSlug(slug);
    if (!normalizedSlug) {
      return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
    }

    const cacheKey = normalizedSlug;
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
    const { data: row, error } = await admin
      .from("components_library")
      .select("slug,thumbnail_path")
      .eq("slug", normalizedSlug)
      .maybeSingle();
    if (error || !row) {
      return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
    }

    const thumbnailPath = coerceComponentThumbnailObjectPath(
      normalizeComponentStorageSlug(String((row as { slug?: string }).slug || normalizedSlug)),
      (row as { thumbnail_path?: unknown }).thumbnail_path
    );
    if (!thumbnailPath) {
      return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
    }

    const { data, error: dlError } = await admin.storage.from("components").download(thumbnailPath);
    if (dlError || !data) {
      return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
    }

    const contentType = contentTypeFromPath(thumbnailPath, THUMB_CONTENT_TYPES);
    const body = new Blob([await data.arrayBuffer()], { type: contentType });
    setInMemoryBlobCache(
      memoryCache,
      cacheKey,
      { body, contentType },
      MEMORY_CACHE_TTL_MS,
      MEMORY_CACHE_MAX_ENTRIES
    );
    return new NextResponse(body, {
      headers: {
        "Content-Type": contentType,
        "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
      },
    });
  } catch {
    return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
  }
}
