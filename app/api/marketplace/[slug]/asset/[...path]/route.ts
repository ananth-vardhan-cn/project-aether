import { NextResponse } from "next/server";

import { AccessError, enforceGate, getMarketplaceTemplateGate } from "@/lib/access-gating";
import { getMarketplacePublicUrl, getMarketplaceStoragePaths } from "@/lib/marketplace-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; path: string[] }> }
) {
  const { slug, path: filePathParts } = await params;
  const relPath = (filePathParts || []).join("/");
  if (!relPath || relPath.includes("..") || relPath.startsWith("/")) {
    return NextResponse.json({ error: "Invalid path." }, { status: 400 });
  }

  try {
    const gate = await getMarketplaceTemplateGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const storagePath = `${getMarketplaceStoragePaths(slug).filesPrefix}/${relPath}`;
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
