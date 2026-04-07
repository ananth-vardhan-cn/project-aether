import { notFound } from "next/navigation";
import { ComponentDetailView } from "@/components/component-detail-view";
import {
  getComponentSummaryBySlugSupabase,
  listMoreComponentsByCreatorSupabase,
  listRelatedComponentsSupabase,
} from "@/lib/components-supabase";

type ComponentDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function ComponentDetailPage({ params }: ComponentDetailPageProps) {
  const { slug } = await params;
  const item = await getComponentSummaryBySlugSupabase(slug);

  if (!item) {
    notFound();
  }

  const moreFromCreator = item.createdBy
    ? await listMoreComponentsByCreatorSupabase({
        creatorId: item.createdBy,
        excludeSlug: item.slug,
        limit: 4,
      })
    : [];
  const relatedComponents = await listRelatedComponentsSupabase({
    tags: item.tags,
    excludeSlug: item.slug,
    excludeCreatorId: item.createdBy,
    limit: 4,
  });

  return (
    <ComponentDetailView
      item={{ ...item, code: "" }}
      moreFromCreator={moreFromCreator}
      relatedComponents={relatedComponents}
      previewRestricted={Boolean(item.premium || item.priceCents != null || item.purchaseUrl)}
    />
  );
}
