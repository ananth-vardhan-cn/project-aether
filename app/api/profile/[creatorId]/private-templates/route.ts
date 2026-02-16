import { NextResponse } from "next/server";
import { isAdminEmailServer } from "@/lib/admin-access";
import { listPrivateTemplatesByCreatorSupabase } from "@/lib/marketplace-supabase";
import { requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteContext = {
  params: Promise<{ creatorId: string }>;
};

export async function GET(request: Request, context: RouteContext) {
  try {
    const user = await requireSupabaseUser(request);
    const params = await context.params;
    const creatorId = decodeURIComponent(String(params.creatorId || "")).trim();
    if (!creatorId) {
      return NextResponse.json({ error: "Missing creator id." }, { status: 400 });
    }

    const isOwner = user.id === creatorId;
    const isAdmin = isAdminEmailServer(user.email);
    if (!isOwner && !isAdmin) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }

    const items = await listPrivateTemplatesByCreatorSupabase({ creatorId, limit: 60 });
    return NextResponse.json({ items }, { headers: { "Cache-Control": "no-store" } });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : "Failed to load private templates.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : "Failed to load private templates." },
      { status: unauthorized ? 401 : 400 }
    );
  }
}
