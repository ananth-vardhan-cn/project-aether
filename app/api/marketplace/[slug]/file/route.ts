import { NextResponse } from "next/server";

import { downloadMarketplaceTextFile } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const url = new URL(request.url);
  const filePath = url.searchParams.get("path");
  if (!filePath) {
    return NextResponse.json({ error: "Missing file path." }, { status: 400 });
  }

  try {
    const res = await downloadMarketplaceTextFile({ slug, filePath });
    if (res.kind === "missing") {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    if (res.kind === "binary") {
      return NextResponse.json({ binary: true }, { status: 200 });
    }
    return NextResponse.json({ content: res.content }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }
}
