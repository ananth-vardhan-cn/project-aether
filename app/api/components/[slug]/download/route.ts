import { NextResponse } from "next/server";

import { AccessError, enforceGate, getComponentGate } from "@/lib/access-gating";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function POST(request: Request, { params }: RouteProps) {
  const { slug } = await params;
  try {
    const gate = await getComponentGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const admin = getSupabaseAdminClient();
    await (admin as any).rpc("increment_component_downloads", { p_slug: slug });
    return new NextResponse(null, { status: 204 });
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
