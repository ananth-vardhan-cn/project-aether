import { NextResponse } from "next/server";

import { getComponentThumbnailUrlSupabase } from "@/lib/components-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function GET(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  try {
    const url = await getComponentThumbnailUrlSupabase(slug);
    if (!url) {
      return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
    }
    const res = NextResponse.redirect(url);
    res.headers.set("Cache-Control", "no-store");
    return res;
  } catch {
    return NextResponse.json({ error: "No thumbnail." }, { status: 404 });
  }
}
