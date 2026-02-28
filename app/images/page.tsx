import { ImagesBrowser } from "@/components/images-browser";
import { Suspense } from "react";

export default function ImagesPage() {
  return (
    <Suspense fallback={null}>
      <ImagesBrowser />
    </Suspense>
  );
}
