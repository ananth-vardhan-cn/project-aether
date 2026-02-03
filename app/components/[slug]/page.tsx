import { notFound } from "next/navigation";
import { ComponentDetailView } from "@/components/component-detail-view";
import { getComponentBySlug } from "@/lib/components-storage";

export const dynamic = "force-dynamic";

type ComponentDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function ComponentDetailPage({ params }: ComponentDetailPageProps) {
  const { slug } = await params;
  const item = await getComponentBySlug(slug);

  if (!item) notFound();

  return <ComponentDetailView item={item} />;
}

