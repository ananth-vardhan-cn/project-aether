import { NextResponse } from "next/server";

import { getSupabaseAdminClient } from "@/lib/supabase-admin";

type ViewRpc = "increment_component_views" | "increment_marketplace_template_views";

export async function handleViewAnalyticsPost(slug: string, rpc: ViewRpc) {
  try {
    const admin = getSupabaseAdminClient();
    await admin.rpc(rpc, { p_slug: slug });
  } catch {
    // ignore (analytics should never break user flows)
  }
  return new NextResponse(null, { status: 204 });
}
