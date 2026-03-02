import { NextResponse } from "next/server";

import { handleMarketplaceDownloadAccess, incrementMarketplaceDownloadsSafely } from "../_download-shared";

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
    onAuthorized: async (_gate, url) => {
      await incrementMarketplaceDownloadsSafely(slug);
      return NextResponse.json({ url }, { headers: { "Cache-Control": "no-store" } });
    },
  });
}
