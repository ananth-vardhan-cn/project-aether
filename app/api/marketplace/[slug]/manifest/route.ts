import { NextResponse } from "next/server";

import { enforceGate, getMarketplaceTemplateGate, AccessError } from "@/lib/access-gating";
import { getMarketplaceTemplateManifest } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  try {
    const gate = await getMarketplaceTemplateGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Manifest not found." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const manifest = await getMarketplaceTemplateManifest(slug);
    if (!manifest) {
      return NextResponse.json({ error: "Manifest not found." }, { status: 404 });
    }
    return NextResponse.json(manifest, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    const message = err instanceof Error ? err.message : "Manifest not found.";
    return NextResponse.json({ error: message }, { status: 404 });
  }
}

