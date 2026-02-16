import { NextResponse } from "next/server";

import { requireSupabaseUser } from "@/lib/supabase-admin";
import { getUserEntitlements } from "@/lib/pro-access";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const entitlements = await getUserEntitlements(user.id);
    return NextResponse.json({ entitlements }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unauthorized.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : "Unable to load entitlements." },
      { status: unauthorized ? 401 : 400 }
    );
  }
}

