import { NextResponse } from "next/server";

import { enforceGate, getMarketplaceTemplateGate, AccessError } from "@/lib/access-gating";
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
    const gate = await getMarketplaceTemplateGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const res = await downloadMarketplaceTextFile({ slug, filePath });
    if (res.kind === "missing") {
      return NextResponse.json({ error: "File not found." }, { status: 404 });
    }
    if (res.kind === "binary") {
      return NextResponse.json({ binary: true }, { status: 200 });
    }
    return NextResponse.json({ content: res.content }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "File not found." }, { status: 404 });
  }
}
