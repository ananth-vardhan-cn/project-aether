import { NextResponse } from "next/server";

import { getSupabaseAdminClient } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function POST(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  const admin = getSupabaseAdminClient();

  const { error } = await (admin as any).rpc("increment_marketplace_template_views", {
    p_slug: slug,
  });

  if (error) {
    // Best-effort analytics: never block UI flows.
    return NextResponse.json(
      { ok: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  }

  return NextResponse.json({ ok: true }, { headers: { "Cache-Control": "no-store" } });
}
