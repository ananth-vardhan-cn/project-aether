import ShareClient from "./share-client";

export const dynamic = "force-dynamic";

type SharePageProps = {
  params: Promise<{ shareId: string }>;
};

export default async function SharePage({ params }: SharePageProps) {
  const { shareId } = await params;
  return <ShareClient shareId={shareId} />;
}

