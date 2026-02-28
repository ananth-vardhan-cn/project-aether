import { NextResponse } from "next/server";

import path from "path";

import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { coerceComponentThumbnailObjectPath, normalizeComponentStorageSlug } from "@/lib/storage-path-guards";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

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

export async function GET(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  try {
    const normalizedSlug = normalizeComponentStorageSlug(slug);
    if (!normalizedSlug) {
      return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
    }

    const cacheKey = normalizedSlug;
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

    const contentType = contentTypeForPath(thumbnailPath);
    const body = new Blob([await data.arrayBuffer()], { type: contentType });
    setMemoryCache(cacheKey, { body, contentType });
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
