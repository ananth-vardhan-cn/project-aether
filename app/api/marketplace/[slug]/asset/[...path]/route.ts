import { NextResponse } from "next/server";

import { getMarketplacePublicUrl, getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug: string; path: string[] }> }
) {
  const { slug, path: filePathParts } = await params;
  const relPath = (filePathParts || []).join("/");
  if (!relPath || relPath.includes("..") || relPath.startsWith("/")) {
    return NextResponse.json({ error: "Invalid path." }, { status: 400 });
  }

  const storagePath = `${getMarketplaceStoragePaths(slug).filesPrefix}/${relPath}`;
  const url = await getMarketplacePublicUrl(storagePath);
  const res = NextResponse.redirect(url);
  res.headers.set("Cache-Control", "no-store");
  return res;
}
