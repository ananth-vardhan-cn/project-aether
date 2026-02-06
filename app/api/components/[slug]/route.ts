import { NextResponse } from "next/server";

import { getComponentBySlugSupabase } from "@/lib/components-supabase";
import { AccessError, enforceGate, getComponentGate } from "@/lib/access-gating";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function GET(request: Request, { params }: RouteProps) {
  const { slug } = await params;
  try {
    const gate = await getComponentGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const item = await getComponentBySlugSupabase(slug);
    if (!item) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    return NextResponse.json({ item }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}

