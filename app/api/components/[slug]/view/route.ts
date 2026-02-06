import { NextResponse } from "next/server";

import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function POST(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  try {
    const admin = getSupabaseAdminClient();
    await (admin as any).rpc("increment_component_views", { p_slug: slug });
  } catch {
    // ignore (analytics should never break the app)
  }
  return new NextResponse(null, { status: 204 });
}
