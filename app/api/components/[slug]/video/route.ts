import { NextResponse } from "next/server";

import {
  contentTypeFromPath,
  getFromMemoryBlobCache,
  setInMemoryBlobCache,
  type MemoryBlobCacheEntry,
} from "@/app/api/_shared/blob-cache";
import { AccessError, enforceGate, getComponentGate } from "@/lib/access-gating";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { coerceComponentAssetObjectPath, normalizeComponentStorageSlug } from "@/lib/storage-path-guards";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

const MEMORY_CACHE_TTL_MS = 5 * 60 * 1000;
const MEMORY_CACHE_MAX_ENTRIES = 80;
const memoryCache = new Map<string, MemoryBlobCacheEntry>();

const VIDEO_CONTENT_TYPES = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".webm": "video/webm",
  ".ogg": "video/ogg",
  ".mov": "video/quicktime",
} as const;

function buildVideoHeaders(contentType: string, length: number) {
  return {
    "Content-Type": contentType,
    "Content-Length": String(length),
    "Accept-Ranges": "bytes",
    "Cache-Control": "public, max-age=86400, s-maxage=86400, stale-while-revalidate=604800",
  };
}

async function respondWithVideoBlob(blob: Blob, contentType: string, request: Request) {
  const range = request.headers.get("range");
  if (!range) {
    return new NextResponse(blob, {
      headers: buildVideoHeaders(contentType, blob.size),
    });
  }

  const match = /^bytes=(\d*)-(\d*)$/i.exec(range.trim());
  if (!match) {
    return new NextResponse(null, {
      status: 416,
      headers: {
        "Content-Range": `bytes */${blob.size}`,
        "Accept-Ranges": "bytes",
      },
    });
  }

  const start = match[1] ? Number.parseInt(match[1], 10) : 0;
  const end = match[2] ? Number.parseInt(match[2], 10) : blob.size - 1;
  if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end < start || start >= blob.size) {
    return new NextResponse(null, {
      status: 416,
      headers: {
        "Content-Range": `bytes */${blob.size}`,
        "Accept-Ranges": "bytes",
      },
    });
  }

  const boundedEnd = Math.min(end, blob.size - 1);
  const sliced = blob.slice(start, boundedEnd + 1, contentType);
  return new NextResponse(sliced, {
    status: 206,
    headers: {
      ...buildVideoHeaders(contentType, boundedEnd - start + 1),
      "Content-Range": `bytes ${start}-${boundedEnd}/${blob.size}`,
    },
  });
}

export async function GET(request: Request, { params }: RouteProps) {
  const { slug } = await params;
  try {
    const gate = await getComponentGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "No video." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const normalizedSlug = normalizeComponentStorageSlug(slug);
    if (!normalizedSlug) {
      return NextResponse.json({ error: "No video." }, { status: 404 });
    }

    const cacheKey = normalizedSlug;
    const cached = getFromMemoryBlobCache(memoryCache, cacheKey);
    if (cached) {
      return respondWithVideoBlob(cached.body, cached.contentType, request);
    }

    const admin = getSupabaseAdminClient();
    const { data: row, error } = await admin
      .from("components_library")
      .select("slug,background_video_path,background_video_mime_type")
      .eq("slug", normalizedSlug)
      .maybeSingle();
    if (error || !row) {
      return NextResponse.json({ error: "No video." }, { status: 404 });
    }

    const videoPath = coerceComponentAssetObjectPath(
      normalizeComponentStorageSlug(String((row as { slug?: string }).slug || normalizedSlug)),
      (row as { background_video_path?: unknown }).background_video_path
    );
    if (!videoPath) {
      return NextResponse.json({ error: "No video." }, { status: 404 });
    }

    const { data, error: dlError } = await admin.storage.from("components").download(videoPath);
    if (dlError || !data) {
      return NextResponse.json({ error: "No video." }, { status: 404 });
    }

    const databaseContentType = String((row as { background_video_mime_type?: unknown }).background_video_mime_type || "").trim();
    const contentType = databaseContentType || contentTypeFromPath(videoPath, VIDEO_CONTENT_TYPES, "video/mp4");
    const body = new Blob([await data.arrayBuffer()], { type: contentType });
    setInMemoryBlobCache(
      memoryCache,
      cacheKey,
      { body, contentType },
      MEMORY_CACHE_TTL_MS,
      MEMORY_CACHE_MAX_ENTRIES
    );
    return respondWithVideoBlob(body, contentType, request);
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "No video." }, { status: 404 });
  }
}
