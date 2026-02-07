import { NextResponse } from "next/server";

import type { ComponentCategory } from "@/lib/components-types";
import { createComponentSupabase, listComponentsSupabase } from "@/lib/components-supabase";
import { requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const ALLOWED_CATEGORIES: Array<ComponentCategory | "all"> = [
  "all",
  "hero",
  "section",
  "button",
  "card",
  "background",
  "header",
  "footer",
  "form",
  "pricing",
  "testimonial",
  "other",
];
const ALLOWED_TIMEFRAMES = ["all", "trending", "week", "month", "year"] as const;

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? "";
  const rawCategory = (url.searchParams.get("category") ?? "all") as ComponentCategory | "all";
  const category = ALLOWED_CATEGORIES.includes(rawCategory) ? rawCategory : "all";
  const sortRaw = String(url.searchParams.get("sort") ?? "latest").toLowerCase();
  const sort = (["latest", "views", "downloads"].includes(sortRaw) ? sortRaw : "latest") as
    | "latest"
    | "views"
    | "downloads";
  const timeRaw = String(url.searchParams.get("time") ?? "all").toLowerCase();
  const time = (ALLOWED_TIMEFRAMES.includes(timeRaw as (typeof ALLOWED_TIMEFRAMES)[number]) ? timeRaw : "all") as
    | "all"
    | "trending"
    | "week"
    | "month"
    | "year";
  const pageRaw = Number(url.searchParams.get("page") ?? "1");
  const limitRaw = Number(url.searchParams.get("limit") ?? "30");
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 30;

  const { items, hasMore } = await listComponentsSupabase({
    q,
    category,
    page,
    limit,
    sort,
    time,
  });

  return NextResponse.json(
    { items, page, limit: Math.min(Math.max(limit, 1), 100), hasMore },
    { headers: { "Cache-Control": "no-store" } }
  );
}

function normalizeTagsFromString(value: string) {
  return value
    .split(",")
    .map((t) => t.toLowerCase().trim())
    .filter(Boolean)
    .slice(0, 20);
}

export async function POST(request: Request) {
  const contentType = request.headers.get("content-type") || "";
  const isMultipart = contentType.includes("multipart/form-data");

  try {
    const user = await requireSupabaseUser(request);

    if (!isMultipart) {
      return NextResponse.json(
        { error: "Use multipart/form-data and include a thumbnail image." },
        { status: 415 }
      );
    }

    const form = await request.formData();
    const title = String(form.get("title") || "").trim();
    const description = String(form.get("description") || "").trim();
    const code = String(form.get("code") || "");
    const background = String(form.get("background") || "").trim() || undefined;
    const premium = String(form.get("premium") || "") === "true";
    const category =
      (String(form.get("category") || "other") as ComponentCategory) || "other";

    const tagsRaw = form.get("tags");
    const tags = typeof tagsRaw === "string" ? normalizeTagsFromString(tagsRaw) : [];

    const file = form.get("thumbnail");
    if (!file || typeof file === "string" || !("arrayBuffer" in file)) {
      return NextResponse.json(
        { error: "Thumbnail image is required." },
        { status: 400 }
      );
    }

    const f = file as File;
    const bytes = Buffer.from(await f.arrayBuffer());
    if (!bytes.length) {
      return NextResponse.json(
        { error: "Thumbnail image is required." },
        { status: 400 }
      );
    }

    const created = await createComponentSupabase({
      userId: user.id,
      title,
      description,
      tags,
      category,
      code,
      premium,
      background,
      thumbnail: { fileName: f.name || "thumb.png", bytes },
    });
    return NextResponse.json({ item: created }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Failed to create component.";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

