import { ImagesBrowser } from "@/components/images-browser";
import type { ImageRatio, ImageSet } from "@/lib/images-data";
import {
  getImageLibraryAssetById,
  IMAGE_LIBRARY_DEFAULT_LIMIT,
  listImageLibraryAssets,
  type ImageLibraryAsset,
} from "@/lib/images-library";
import { Suspense } from "react";

export const dynamic = "force-dynamic";

type ImageDetailPageProps = {
  params: Promise<{ id: string }>;
};

function toImageSet(item: ImageLibraryAsset): ImageSet | null {
  const id = String(item.id || "").trim();
  const src = String(item.url || "").trim();
  if (!id || !src) return null;
  return {
    id,
    title: String(item.title || "image"),
    description: item.description || undefined,
    tags: Array.isArray(item.tags) && item.tags.length ? item.tags : ["uploaded"],
    createdAt: String(item.createdAt || new Date().toISOString()),
    popularity: 0,
    owner: "me",
    variants: [
      {
        id,
        src,
        ratio: (item.ratio as ImageRatio | null) || "landscape",
        width: typeof item.width === "number" ? item.width : undefined,
        height: typeof item.height === "number" ? item.height : undefined,
      },
    ],
  };
}

export default async function ImageDetailPage({ params }: ImageDetailPageProps) {
  const { id } = await params;
  const decodedId = decodeURIComponent(id);
  const [initialUploadPage, initialDetailAsset] = await Promise.all([
    listImageLibraryAssets({ page: 1, limit: IMAGE_LIBRARY_DEFAULT_LIMIT }),
    getImageLibraryAssetById(decodedId),
  ]);

  const initialUploads = [
    initialDetailAsset ? toImageSet(initialDetailAsset) : null,
    ...initialUploadPage.items.map(toImageSet),
  ].filter(Boolean) as ImageSet[];
  const dedupedUploads = Array.from(
    new Map(initialUploads.map((item) => [item.id, item])).values()
  );

  return (
    <section className="images-page relative isolate">
      <div
        aria-hidden="true"
        className="images-page__ambient pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="images-page__orb images-page__orb--1" />
        <div className="images-page__orb images-page__orb--2" />
      </div>

      <div className="images-page__content">
        <Suspense fallback={null}>
          <ImagesBrowser
            initialAssetId={decodedId}
            initialUploads={dedupedUploads}
            initialUploadsPage={initialUploadPage.page}
            initialUploadsHasMore={initialUploadPage.hasMore}
          />
        </Suspense>
      </div>
    </section>
  );
}
