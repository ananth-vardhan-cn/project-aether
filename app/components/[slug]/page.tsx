import { notFound } from "next/navigation";
import { ComponentDetailView } from "@/components/component-detail-view";
import { getComponentBySlugSupabase } from "@/lib/components-supabase";

export const dynamic = "force-dynamic";

type ComponentDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function ComponentDetailPage({ params }: ComponentDetailPageProps) {
  const { slug } = await params;
  const item = await getComponentBySlugSupabase(slug);

  if (!item) notFound();

  return <ComponentDetailView item={item} />;
}
