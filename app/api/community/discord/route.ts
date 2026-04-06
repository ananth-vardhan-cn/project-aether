import { NextResponse } from "next/server";

import { getDiscordInviteUrl } from "@/lib/discord-server";
import { requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  try {
    await requireSupabaseUser(request);
    const url = getDiscordInviteUrl();
    if (!url) {
      return NextResponse.json(
        { error: "Discord invite is not configured." },
        { status: 404 }
      );
    }

    return NextResponse.json(
      { url },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Unauthorized.";
    const status = message.toLowerCase().includes("unauthorized") ? 401 : 500;
    return NextResponse.json({ error: message }, { status });
  }
}
