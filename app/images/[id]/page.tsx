import { ImagesBrowser } from "@/components/images-browser";
import { Suspense } from "react";

type ImageDetailPageProps = {
  params: Promise<{ id: string }>;
};

export default async function ImageDetailPage({ params }: ImageDetailPageProps) {
  const { id } = await params;
  return (
    <Suspense fallback={null}>
      <ImagesBrowser initialAssetId={decodeURIComponent(id)} />
    </Suspense>
  );
}
