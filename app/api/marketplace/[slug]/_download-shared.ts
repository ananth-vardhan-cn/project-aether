import { NextResponse } from "next/server";

import { AccessError, enforceGate, getMarketplaceTemplateGate } from "@/lib/access-gating";
import { getMarketplacePublicUrl, getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

type MarketplaceGate = NonNullable<Awaited<ReturnType<typeof getMarketplaceTemplateGate>>>;

type HandleMarketplaceDownloadAccessArgs = {
  request: Request;
  slug: string;
  requireDownloadUrlForPaid?: boolean;
  onAuthorized: (gate: MarketplaceGate, url: string) => Promise<NextResponse> | NextResponse;
};

export async function handleMarketplaceDownloadAccess({
  request,
  slug,
  requireDownloadUrlForPaid = false,
  onAuthorized,
}: HandleMarketplaceDownloadAccessArgs) {
  try {
    const gate = await getMarketplaceTemplateGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }

    if (requireDownloadUrlForPaid && (gate.premium || gate.purchaseUrl || gate.priceCents != null)) {
      return NextResponse.json(
        { error: "Use /download-url for gated templates." },
        { status: gate.purchaseUrl || gate.priceCents != null ? 402 : 401 }
      );
    }

    await enforceGate(request, gate);
    const storagePath = getMarketplaceStoragePaths(slug).zipPath;
    const url = await getMarketplacePublicUrl(storagePath);
    return onAuthorized(gate, url);
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}

export async function incrementMarketplaceDownloadsSafely(slug: string) {
  try {
    const admin = getSupabaseAdminClient();
    await admin.rpc("increment_marketplace_template_downloads", { p_slug: slug });
  } catch {
    // ignore
  }
}

