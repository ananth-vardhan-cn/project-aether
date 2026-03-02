import { NextResponse } from "next/server";

import { AccessError, enforceGate, getComponentGate } from "@/lib/access-gating";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

type ComponentMetricRpc = "increment_component_downloads" | "increment_component_remixes";

export async function handleComponentMetricAction(request: Request, slug: string, rpc: ComponentMetricRpc) {
  try {
    const gate = await getComponentGate(slug);
    if (!gate) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    await enforceGate(request, gate);

    const admin = getSupabaseAdminClient();
    await admin.rpc(rpc, { p_slug: slug });
    return new NextResponse(null, { status: 204 });
  } catch (err: unknown) {
    if (err instanceof AccessError) {
      return NextResponse.json(err.payload, { status: err.status });
    }
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}
