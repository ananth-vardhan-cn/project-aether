import { NextResponse } from "next/server";

import { AccessError, enforceGate, getMarketplaceTemplateGate } from "@/lib/access-gating";
import { getMarketplacePublicUrl, getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";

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
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    // `download` doesn't support auth headers from plain <a href>. Keep it public for free items only.
    // Premium/paid templates should use `/download-url` with Authorization from the client.
    if (gate.premium || gate.purchaseUrl || gate.priceCents != null) {
      return NextResponse.json(
        { error: "Use /download-url for gated templates." },
        { status: gate.purchaseUrl || gate.priceCents != null ? 402 : 401 }
      );
    }
    await enforceGate(request, gate);

    const storagePath = getMarketplaceStoragePaths(slug).zipPath;
    const url = await getMarketplacePublicUrl(storagePath);
    const res = NextResponse.redirect(url);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
