import { NextResponse } from "next/server";

import { getComponentBySlugSupabase } from "@/lib/components-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function GET(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  const item = await getComponentBySlugSupabase(slug);
  if (!item) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
  return NextResponse.json({ item }, { headers: { "Cache-Control": "no-store" } });
}

