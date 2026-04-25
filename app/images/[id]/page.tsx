import { ImagesBrowser } from "@/components/images-browser";
import type { ImageRatio, ImageSet, ImageVariant } from "@/lib/images-data";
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

function sanitizeTags(tags: unknown) {
  if (!Array.isArray(tags)) return [];
  return tags
    .map((tag) => String(tag || "").trim().toLowerCase())
    .filter((tag) => Boolean(tag) && tag !== "uploaded");
}

function toImageSet(item: ImageLibraryAsset): ImageSet | null {
  const id = String(item.id || "").trim();
  const src = String(item.url || "").trim();
  const variants: ImageVariant[] = Array.isArray(item.variants)
    ? item.variants
        .map((variant): ImageVariant | null => {
          const variantId = String(variant.id || "").trim();
          const variantSrc = String(variant.url || "").trim();
          if (!variantId || !variantSrc) return null;
          const next: ImageVariant = {
            id: variantId,
            src: variantSrc,
            ratio: (variant.ratio as ImageRatio | null) || "landscape",
          };
          if (typeof variant.width === "number") next.width = variant.width;
          if (typeof variant.height === "number") next.height = variant.height;
          return next;
        })
        .filter((variant): variant is ImageVariant => Boolean(variant))
    : [];
  if (!variants.length && src) {
    const fallbackVariant: ImageVariant = {
      id,
      src,
      ratio: (item.ratio as ImageRatio | null) || "landscape",
    };
    if (typeof item.width === "number") fallbackVariant.width = item.width;
    if (typeof item.height === "number") fallbackVariant.height = item.height;
    variants.push(fallbackVariant);
  }
  if (!id || !variants.length) return null;
  return {
    id,
    title: String(item.title || "image"),
    description: item.description || undefined,
    tags: sanitizeTags(item.tags),
    createdAt: String(item.createdAt || new Date().toISOString()),
    popularity: 0,
    owner: "me",
    coverVariantId: item.coverVariantId || variants[0]?.id,
    variants,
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
