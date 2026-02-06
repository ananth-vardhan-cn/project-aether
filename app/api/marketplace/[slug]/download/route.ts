import { NextResponse } from "next/server";

import { getMarketplacePublicUrl, getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;

  // Best-effort analytics; never block the download.
  try {
    const admin = getSupabaseAdminClient();
    await (admin as any).rpc("increment_marketplace_template_downloads", {
      p_slug: slug,
    });
  } catch {
    // ignore
  }

  const storagePath = getMarketplaceStoragePaths(slug).zipPath;
  const url = await getMarketplacePublicUrl(storagePath);
  const res = NextResponse.redirect(url);
  // Force fetch fresh redirect (storage object is immutable per slug/version)
  res.headers.set("Cache-Control", "no-store");
  return res;
}
