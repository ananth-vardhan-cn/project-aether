import { NextResponse } from "next/server";

import { getMarketplacePublicUrl, getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const storagePath = getMarketplaceStoragePaths(slug).zipPath;
  const url = await getMarketplacePublicUrl(storagePath);
  const res = NextResponse.redirect(url);
  // Force fetch fresh redirect (storage object is immutable per slug/version)
  res.headers.set("Cache-Control", "no-store");
  return res;
}
