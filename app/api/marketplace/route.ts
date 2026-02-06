import { NextResponse } from "next/server";

import { listMarketplaceTemplates, createMarketplaceTemplateFromUpload } from "@/lib/marketplace-supabase";
import { requireSupabaseUser } from "@/lib/supabase-admin";
import { parseSortKey, parseTimeframeKey, type SortKey, type TimeframeKey } from "@/lib/trending";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q") ?? "";
  const sort: SortKey = parseSortKey(url.searchParams.get("sort"));
  const timeframe: TimeframeKey = parseTimeframeKey(url.searchParams.get("time"));
  const pageRaw = Number(url.searchParams.get("page") ?? "1");
  const limitRaw = Number(url.searchParams.get("limit") ?? "24");
  const page = Number.isFinite(pageRaw) && pageRaw > 0 ? pageRaw : 1;
  const limit = Number.isFinite(limitRaw) && limitRaw > 0 ? limitRaw : 24;

  const { items, hasMore } = await listMarketplaceTemplates({ q, sort, timeframe, page, limit });
  return NextResponse.json(
    { items, page, limit: Math.min(Math.max(limit, 1), 100), hasMore },
    { headers: { "Cache-Control": "no-store" } }
  );
}

export async function POST(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const formData = await request.formData();

    const file = formData.get("file");
    const cover = formData.get("cover");
    const screenshots = formData.getAll("screenshots");
    const nameInput = formData.get("name")?.toString() ?? "";
    const description = formData.get("description")?.toString() ?? "";
    const author = formData.get("author")?.toString().trim() ?? "";

    if (!file || typeof file === "string") {
      return NextResponse.json({ error: "Missing file." }, { status: 400 });
    }
    if (!cover || typeof cover === "string") {
      return NextResponse.json({ error: "Cover image is required." }, { status: 400 });
    }

    const item = await createMarketplaceTemplateFromUpload({
      userId: user.id,
      file,
      cover,
      screenshots: screenshots.filter((v): v is File => v instanceof File),
      nameInput,
      description,
      author,
    });

    return NextResponse.json({ item }, { status: 201 });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Upload failed.";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}

