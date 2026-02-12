import ShareClient from "../../share-client";

type ShareItemPageProps = {
  params: Promise<{ shareId: string; pageSlug: string; itemSlug: string }>;
};

export default async function ShareItemPage({ params }: ShareItemPageProps) {
  const { shareId, pageSlug, itemSlug } = await params;
  return <ShareClient shareId={shareId} initialPath={`/${pageSlug}/${itemSlug}`} />;
}
