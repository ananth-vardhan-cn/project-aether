import { NextResponse } from "next/server";

import { AccessError, enforceGate, getMarketplaceTemplateGate } from "@/lib/access-gating";
import { getMarketplacePublicUrl, getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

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
    await enforceGate(request, gate);

    try {
      const admin = getSupabaseAdminClient();
      await (admin as any).rpc("increment_marketplace_template_downloads", { p_slug: slug });
    } catch {
      // ignore
    }

    const storagePath = getMarketplaceStoragePaths(slug).zipPath;
    const url = await getMarketplacePublicUrl(storagePath);
    return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
