import { NextResponse } from "next/server";

import { handleMarketplaceDownloadAccess } from "../_download-shared";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  return handleMarketplaceDownloadAccess({
    request,
    slug,
    // `download` doesn't support auth headers from plain <a href>.
    // Premium/paid templates should use `/download-url` with Authorization from the client.
    requireDownloadUrlForPaid: true,
    onAuthorized: (_gate, url) => {
      const res = NextResponse.redirect(url);
      res.headers.set("Cache-Control", "no-store");
      return res;
    },
  });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  return handleMarketplaceDownloadAccess({
    request,
    slug,
    onAuthorized: async () => {
      const admin = getSupabaseAdminClient();
      await admin.rpc("increment_marketplace_template_downloads", { p_slug: slug });
      return new NextResponse(null, { status: 204 });
    },
  });
}
