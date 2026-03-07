import { ImagesBrowser } from "@/components/images-browser";
import { Suspense } from "react";

export default function ImagesPage() {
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
          <ImagesBrowser />
        </Suspense>
      </div>
    </section>
  );
}
