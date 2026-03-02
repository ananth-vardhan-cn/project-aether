import { handleComponentMetricAction } from "../_shared";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type RouteProps = {
  params: Promise<{ slug: string }>;
};

export async function POST(request: Request, { params }: RouteProps) {
  const { slug } = await params;
  return handleComponentMetricAction(request, slug, "increment_component_downloads");
}
