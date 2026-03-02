import { handleViewAnalyticsPost } from "@/app/api/_shared/view-analytics";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function POST(_request: Request, { params }: RouteProps) {
  const { slug } = await params;
  return handleViewAnalyticsPost(slug, "increment_marketplace_template_views");
}
