import { NextResponse } from "next/server";

import { isAdminEmailServer } from "@/lib/admin-access";
import { createComponentSupabase, listComponentsSupabase } from "@/lib/components-supabase";
import { isComponentCategory, normalizeComponentCategory } from "@/lib/components-types";
import { parseListingSort, parseListingTimeframe, parsePositiveInt } from "@/lib/listing-params";
import { startApiPerf } from "@/lib/server-perf";
import { loadWithServerQueryCache } from "@/lib/server-query-cache";
import { requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
const COMPONENTS_LIST_CACHE_TTL_MS = 5_000;
const COMPONENTS_LIST_CACHE_CONTROL = "public, max-age=0, s-maxage=10, stale-while-revalidate=60";
export async function GET(request: Request) {
  const perf = startApiPerf("api.components.get", request);
  const done = (response: NextResponse) => perf.finalize(response);
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? "";
  const categoryParam = String(url.searchParams.get("category") || "").trim();
  const category = isComponentCategory(categoryParam)
    ? normalizeComponentCategory(categoryParam)
    : undefined;
  const sort = parseListingSort(url.searchParams.get("sort"));
  const time = parseListingTimeframe(url.searchParams.get("time"));
  const page = parsePositiveInt(url.searchParams.get("page"), 1);
  const limit = parsePositiveInt(url.searchParams.get("limit"), 30);

  const normalizedLimit = Math.min(Math.max(limit, 1), 100);
  const cacheKey = [
    "components:list:v1",
    `q=${encodeURIComponent(q.trim().toLowerCase())}`,
    `category=${category || "all"}`,
    `sort=${sort}`,
    `time=${time}`,
    `page=${page}`,
    `limit=${normalizedLimit}`,
  ].join("|");
  const listResult = await perf.measure("list_components", () =>
    loadWithServerQueryCache({
      key: cacheKey,
      ttlMs: COMPONENTS_LIST_CACHE_TTL_MS,
      loader: () =>
        listComponentsSupabase({
          q,
          category,
          page,
          limit: normalizedLimit,
          sort,
          time,
        }),
    })
  );
  perf.setMeta("listCacheHit", listResult.cacheHit);
  perf.setMeta("listDeduped", listResult.deduped);
  const { items, hasMore } = listResult.value;

  return done(NextResponse.json(
    { items, page, limit: normalizedLimit, hasMore },
    { headers: { "Cache-Control": COMPONENTS_LIST_CACHE_CONTROL } }
  ));
}

function normalizeTagsFromString(value: string) {
  return value
    .split(",")
    .map((t) => t.toLowerCase().trim())
    .filter(Boolean)
    .slice(0, 20);
}

export async function POST(request: Request) {
  const perf = startApiPerf("api.components.post", request);
  const done = (response: NextResponse) => perf.finalize(response);
  const contentType = request.headers.get("content-type") || "";
  const isMultipart = contentType.includes("multipart/form-data");
  perf.setMeta("isMultipart", isMultipart);

  try {
    const user = await perf.measure("auth", () => requireSupabaseUser(request));

    if (!isAdminEmailServer(user.email)) {
      return done(NextResponse.json({ error: "Forbidden." }, { status: 403 }));
    }

    if (!isMultipart) {
      return done(NextResponse.json(
        { error: "Use multipart/form-data and include a thumbnail image." },
        { status: 415 }
      ));
    }

    const form = await perf.measure("read_form_data", () => request.formData());
    const title = String(form.get("title") || "").trim();
    const description = String(form.get("description") || "").trim();
    const category = normalizeComponentCategory(form.get("category"));
    const code = String(form.get("code") || "");
    const backgroundMode = String(form.get("background_mode") || "").trim().toLowerCase() === "video"
      ? "video"
      : "code";
    const background = String(form.get("background") || "").trim() || undefined;
    const premium = String(form.get("premium") || "") === "true";
    const isBackgroundVideoComponent = category === "background" && backgroundMode === "video";

    const tagsRaw = form.get("tags");
    const tags = typeof tagsRaw === "string" ? normalizeTagsFromString(tagsRaw) : [];

    let backgroundVideo:
      | { fileName: string; bytes: Buffer; contentType?: string }
      | undefined;
    if (isBackgroundVideoComponent) {
      const videoFile = form.get("background_video");
      if (!videoFile || typeof videoFile === "string" || !("arrayBuffer" in videoFile)) {
        return done(NextResponse.json(
          { error: "Background video file is required." },
          { status: 400 }
        ));
      }
      const vf = videoFile as File;
      const videoBytes = await perf.measure("read_background_video_bytes", async () =>
        Buffer.from(await vf.arrayBuffer())
      );
      if (!videoBytes.length) {
        return done(NextResponse.json(
          { error: "Background video file is required." },
          { status: 400 }
        ));
      }
      backgroundVideo = {
        fileName: vf.name || "background.mp4",
        bytes: videoBytes,
        contentType: vf.type || undefined,
      };
    }

    const file = form.get("thumbnail");
    if (!file || typeof file === "string" || !("arrayBuffer" in file)) {
      return done(NextResponse.json(
        { error: "Thumbnail image is required." },
        { status: 400 }
      ));
    }

    const f = file as File;
    const bytes = await perf.measure("read_thumbnail_bytes", async () =>
      Buffer.from(await f.arrayBuffer())
    );
    if (!bytes.length) {
      return done(NextResponse.json(
        { error: "Thumbnail image is required." },
        { status: 400 }
      ));
    }

    if (!code.trim() && !isBackgroundVideoComponent) {
      return done(NextResponse.json(
        { error: "Code is required." },
        { status: 400 }
      ));
    }

    const created = await perf.measure("create_component", () =>
      createComponentSupabase({
        userId: user.id,
        title,
        description,
        tags,
        category,
        code,
        backgroundMode,
        backgroundVideo,
        premium,
        background,
        thumbnail: { fileName: f.name || "thumb.png", bytes },
      })
    );
    return done(NextResponse.json({ item: created }, { status: 201 }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create component.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return done(NextResponse.json(
      { error: unauthorized ? "Unauthorized." : (message || "Failed to create component.") },
      { status: unauthorized ? 401 : 400 }
    ));
  }
}

