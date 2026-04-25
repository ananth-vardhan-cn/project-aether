"use client";

import { BrowseCardSkeleton } from "@/components/ui/browse-card-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

const DETAIL_PANEL_HEIGHT = "min(78vh, 760px)";

export function ComponentsRouteSkeleton() {
  return (
    <section className="components-page relative isolate">
      <div
        aria-hidden="true"
        className="components-page__ambient pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="components-page__orb components-page__orb--1" />
        <div className="components-page__orb components-page__orb--2" />
      </div>

      <div className="components-page__content space-y-6">
        <div className="rounded-3xl border border-border bg-card p-4">
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-11 min-w-[240px] flex-[1_1_320px] rounded-full" />
            <Skeleton className="h-10 w-32 rounded-full" />
            <Skeleton className="h-10 w-40 rounded-full" />
            <Skeleton className="h-10 w-28 rounded-full" />
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {Array.from({ length: 5 }).map((_, idx) => (
              <Skeleton key={`components-chip-${idx}`} className="h-9 w-24 rounded-full" />
            ))}
          </div>
        </div>

        <BrowseGridSkeleton columns={12} dense />
      </div>
    </section>
  );
}

export function MarketplaceRouteSkeleton() {
  return (
    <section className="marketplace-page relative isolate">
      <div
        aria-hidden="true"
        className="marketplace-page__ambient pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="marketplace-page__orb marketplace-page__orb--1" />
        <div className="marketplace-page__orb marketplace-page__orb--2" />
      </div>

      <div className="marketplace-page__container">
        <div className="marketplace-page__content space-y-6">
          <div className="rounded-3xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center gap-3">
              <Skeleton className="h-11 min-w-[240px] flex-[1_1_320px] rounded-full" />
              <Skeleton className="h-10 w-32 rounded-full" />
              <Skeleton className="h-10 w-40 rounded-full" />
              <Skeleton className="h-10 w-28 rounded-full" />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              {Array.from({ length: 5 }).map((_, idx) => (
                <Skeleton key={`marketplace-chip-${idx}`} className="h-9 w-24 rounded-full" />
              ))}
            </div>
          </div>

          <BrowseGridSkeleton columns={12} />
        </div>
      </div>
    </section>
  );
}

export function ImagesRouteSkeleton() {
  return (
    <section className="images-page relative isolate">
      <div
        aria-hidden="true"
        className="images-page__ambient pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="images-page__orb images-page__orb--1" />
        <div className="images-page__orb images-page__orb--2" />
      </div>

      <div className="images-page__content space-y-6">
        <div className="images-browser__toolbar rounded-3xl border border-border bg-card/70 p-5">
          <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
            <div className="space-y-2">
              <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Image Library
              </p>
              <div className="flex items-center gap-2 text-sm text-foreground/88">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-3 py-1.5">
                  Loading images
                  <span className="inline-flex items-center gap-1" aria-hidden="true">
                    {[0, 1, 2].map((index) => (
                      <span
                        key={index}
                        className="h-1.5 w-1.5 rounded-full bg-current animate-pulse"
                        style={{ animationDelay: `${index * 180}ms` }}
                      />
                    ))}
                  </span>
                </span>
              </div>
            </div>
            <p className="max-w-md text-xs leading-5 text-muted-foreground">
              Pulling your library and preparing the grid.
            </p>
          </div>
        </div>

        <div className="columns-1 gap-1.5 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5">
          {Array.from({ length: 12 }).map((_, idx) => (
            <div
              key={`images-route-skel-${idx}`}
              className="mb-1.5 break-inside-avoid overflow-hidden rounded-xl border border-border bg-card/60 shadow-sm"
            >
              <div className="relative aspect-[4/5] w-full overflow-hidden bg-[#161616]">
                <div className="absolute inset-0 animate-pulse bg-gradient-to-br from-white/[0.04] via-white/[0.08] to-white/[0.03]" />
                <div className="absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t from-black/45 to-transparent" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PricingRouteSkeleton() {
  return (
    <section className="pricing-page relative isolate">
      <div
        aria-hidden="true"
        className="pricing-page__ambient pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="pricing-page__orb pricing-page__orb--1 absolute -top-40 left-1/2 h-[460px] w-[920px] -translate-x-1/2 rounded-full bg-foreground/5 blur-3xl" />
        <div className="pricing-page__orb pricing-page__orb--2 absolute -top-24 left-[6%] h-64 w-64 rounded-full bg-primary/8 blur-3xl" />
        <div className="pricing-page__orb pricing-page__orb--3 absolute top-48 right-[-140px] h-[420px] w-[420px] rounded-full bg-primary/6 blur-3xl" />
      </div>

      <div className="pricing-page__content mx-auto w-full max-w-7xl px-4 pb-14 pt-6 sm:px-6 lg:px-8">
        <header className="pricing-page__header flex flex-col items-center text-center">
          <Skeleton className="h-14 w-56 rounded-xl" />
        </header>

        <div className="pricing-page__view mt-6 space-y-6">
          <div className="mx-auto max-w-3xl rounded-2xl border border-border bg-card p-4">
            <Skeleton className="h-4 w-36 rounded-md" />
            <Skeleton className="mt-3 h-10 w-48 rounded-xl" />
          </div>

          <div className="grid gap-6 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, idx) => (
              <div
                key={`pricing-route-skel-${idx}`}
                className="rounded-3xl border border-border bg-card p-6"
              >
                <Skeleton className="h-6 w-28 rounded-lg" />
                <Skeleton className="mt-4 h-10 w-32 rounded-xl" />
                <div className="mt-6 space-y-3">
                  <Skeleton className="h-4 w-full rounded-md" />
                  <Skeleton className="h-4 w-full rounded-md" />
                  <Skeleton className="h-4 w-5/6 rounded-md" />
                  <Skeleton className="h-4 w-4/5 rounded-md" />
                </div>
                <Skeleton className="mt-8 h-11 w-full rounded-full" />
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export function ComponentDetailRouteSkeleton() {
  return (
    <div className="components-detail-page space-y-8">
      <section className="components-detail-hero rounded-2xl border border-white/5 bg-card/60 p-5 md:p-6">
        <Skeleton className="h-4 w-28 rounded-md" />
        <div className="mt-4 space-y-4">
          <Skeleton className="h-11 w-full max-w-3xl rounded-xl" />
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-9 w-44 rounded-full" />
              <Skeleton className="h-4 w-20 rounded-md" />
              <Skeleton className="h-4 w-24 rounded-md" />
            </div>
            <div className="flex items-center gap-2">
              <Skeleton className="h-10 w-40 rounded-full" />
              <Skeleton className="h-10 w-28 rounded-full" />
            </div>
          </div>
        </div>
      </section>

      <div className="components-detail-panel rounded-2xl border border-border bg-card p-4">
        <Skeleton className="h-full w-full rounded-xl" style={{ minHeight: DETAIL_PANEL_HEIGHT }} />
      </div>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_340px]">
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-5">
            <Skeleton className="h-7 w-36 rounded-lg" />
            <div className="mt-4 space-y-3">
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-full rounded-md" />
              <Skeleton className="h-4 w-4/5 rounded-md" />
            </div>
          </div>
        </div>
        <div className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4">
            <Skeleton className="h-5 w-24 rounded-md" />
            <div className="mt-3 rounded-2xl border border-border bg-card px-4 py-6">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24 rounded-md" />
                  <Skeleton className="h-4 w-20 rounded-md" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}

export function MarketplaceDetailRouteSkeleton() {
  return (
    <div className="marketplace-detail-page space-y-8">
      <section className="marketplace-detail-hero rounded-2xl border border-white/5 bg-card/60 p-5 md:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-3">
            <Skeleton className="h-4 w-28 rounded-md" />
            <Skeleton className="h-11 w-[min(52rem,80vw)] max-w-full rounded-xl" />
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton className="h-9 w-40 rounded-full" />
              <Skeleton className="h-4 w-20 rounded-md" />
              <Skeleton className="h-4 w-24 rounded-md" />
            </div>
          </div>
          <div className="flex items-center gap-2">
            <Skeleton className="h-10 w-40 rounded-full" />
            <Skeleton className="h-10 w-28 rounded-full" />
          </div>
        </div>
      </section>

      <div className="rounded-2xl border border-border bg-card p-4">
        <Skeleton className="h-full w-full rounded-xl" style={{ minHeight: DETAIL_PANEL_HEIGHT }} />
      </div>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_340px]">
        <article className="rounded-2xl border border-border bg-card p-5">
          <Skeleton className="h-7 w-24 rounded-lg" />
          <div className="mt-4 space-y-3">
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-full rounded-md" />
            <Skeleton className="h-4 w-5/6 rounded-md" />
          </div>
        </article>
        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4">
            <Skeleton className="h-5 w-16 rounded-md" />
            <div className="mt-3 rounded-2xl border border-border bg-card px-4 py-6">
              <div className="flex items-center gap-3">
                <Skeleton className="h-10 w-10 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-4 w-24 rounded-md" />
                  <Skeleton className="h-4 w-20 rounded-md" />
                </div>
              </div>
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}

function BrowseGridSkeleton({
  columns,
  dense = false,
}: {
  columns: number;
  dense?: boolean;
}) {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-4">
      {Array.from({ length: columns }).map((_, idx) => (
        <BrowseCardSkeleton key={`browse-route-skel-${idx}`} dense={dense} />
      ))}
    </div>
  );
}
