import ShareClient from "../share-client";

type SharePageProps = {
  params: Promise<{ shareId: string; pageSlug: string }>;
};

export default async function SharePage({ params }: SharePageProps) {
  const { shareId, pageSlug } = await params;
  return <ShareClient shareId={shareId} initialPath={`/${pageSlug}`} />;
}
