import { NextResponse } from "next/server";

import {
  getComponentSummaryBySlugSupabase,
  listMoreComponentsByCreatorSupabase,
  listRelatedComponentsSupabase,
} from "@/lib/components-supabase";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function GET(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  try {
    const item = await getComponentSummaryBySlugSupabase(slug);
    if (!item) {
      return NextResponse.json({ error: "Not found." }, { status: 404 });
    }
    const moreFromCreator = item.createdBy
      ? await listMoreComponentsByCreatorSupabase({
          creatorId: item.createdBy,
          excludeSlug: item.slug,
          limit: 5,
        })
      : [];
    const relatedComponents = await listRelatedComponentsSupabase({
      category: item.category,
      excludeSlug: item.slug,
      excludeCreatorId: item.createdBy,
      limit: 5,
    });

    return NextResponse.json(
      { item, moreFromCreator, relatedComponents },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }
}

