import { NextResponse } from "next/server";

import { getMarketplaceTemplateManifest } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  try {
    const manifest = await getMarketplaceTemplateManifest(slug);
    if (!manifest) {
      return NextResponse.json({ error: "Manifest not found." }, { status: 404 });
    }
    return NextResponse.json(manifest, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Manifest not found.";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}

