"use client";

import { useState } from "react";
import Link from "next/link";
import { MarketplaceTemplateViewer } from "@/components/marketplace-template-viewer";
import { SegmentedControl } from "@/components/ui/segmented-control";

type ViewerTab = "preview" | "code";

type MarketplaceTemplateHeroProps = {
  slug: string;
  entryPath?: string;
  title: string;
  category: string;
  authorName: string;
  authorInitial: string;
  authorAvatarUrl?: string;
  premium?: boolean;
  viewsCount?: number;
  pagesCount: number;
};

export function MarketplaceTemplateHero({
  slug,
  entryPath,
  title,
  category,
  authorName,
  authorInitial,
  authorAvatarUrl,
  premium,
  viewsCount,
  pagesCount,
}: MarketplaceTemplateHeroProps) {
  const [activeTab, setActiveTab] = useState<ViewerTab>("preview");

  return (
    <>
      <section className="rounded-2xl border border-white/5 bg-card/60 p-5 md:p-6">
        <p className="text-xs font-medium text-muted-foreground">
          <Link href="/marketplace" className="hover:text-foreground">
            Templates
          </Link>
          <span className="mx-1 opacity-60">&gt;</span> {category}
        </p>
        <div className="mt-3">
          <h1 className="max-w-4xl text-3xl font-semibold leading-tight text-foreground md:text-5xl">
            {title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-2.5 py-1">
                {authorAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={authorAvatarUrl}
                    alt={authorName}
                    className="h-5 w-5 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                    {authorInitial}
                  </span>
                )}
                <span className="font-medium text-foreground">{authorName}</span>
              </div>
              <span className="opacity-50">•</span>
              <span>{formatCompactMetric(viewsCount)} views</span>
              <span className="opacity-50">•</span>
              <span>{pagesCount} pages</span>
              {premium ? (
                <>
                  <span className="opacity-50">•</span>
                  <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    PRO
                  </span>
                </>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
            <SegmentedControl
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as ViewerTab)}
              options={[
                { value: "preview", label: "Preview" },
                { value: "code", label: "Code" },
              ]}
            />
            <button
              type="button"
              disabled
              className="inline-flex h-10 cursor-not-allowed items-center justify-center rounded-full bg-foreground px-4 text-sm font-medium text-background opacity-60"
              title="Coming soon"
            >
              Use for Free
            </button>
            </div>
          </div>
        </div>
      </section>

      <div id="template-preview">
        <MarketplaceTemplateViewer
          slug={slug}
          entryPath={entryPath}
          activeTab={activeTab}
        />
      </div>
    </>
  );
}

function formatCompactMetric(value?: number) {
  if (typeof value !== "number" || Number.isNaN(value) || value < 0) return "0";
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}
