import { NextResponse } from "next/server";

import { getMarketplacePublicUrl, getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; path: string[] }> }
) {
  const { slug, path: mediaPath } = await params;
  const relPath = (mediaPath || []).join("/");
  if (!relPath || relPath.includes("..") || relPath.startsWith("/")) {
    return NextResponse.json({ error: "Invalid media path." }, { status: 400 });
  }

  try {
    const storagePath = `${getMarketplaceStoragePaths(slug).mediaPrefix}/${relPath}`;
    const url = await getMarketplacePublicUrl(storagePath);
    const res = NextResponse.redirect(url);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
