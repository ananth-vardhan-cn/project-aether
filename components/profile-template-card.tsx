import Link from "next/link";
import { Repeat2 } from "lucide-react";

import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { CoverMedia } from "@/components/ui/cover-media";
import type { MarketplaceTemplate } from "@/lib/marketplace-types";

type ProfileTemplateCardProps = {
  entry: MarketplaceTemplate;
  variant?: "public" | "private";
};

function isTemplateRemixable(template: MarketplaceTemplate) {
  return !Boolean(template.isPrivate) && template.shareSourceCode !== false;
}

export function ProfileTemplateCard({
  entry,
  variant = "public",
}: ProfileTemplateCardProps) {
  const imagePath = entry.coverImage || entry.screenshots?.[0] || "";
  const imageSrc = imagePath
    ? `/api/marketplace/${encodeURIComponent(entry.slug)}/media/${encodeURIComponent(imagePath)}`
    : null;
  const author = entry.author?.trim() || "Unknown";
  const authorInitial = author.slice(0, 1).toUpperCase();
  const remixable = variant === "public" && isTemplateRemixable(entry);

  return (
    <Link
      href={`/marketplace/${encodeURIComponent(entry.slug)}`}
      className="group block cursor-pointer focus-visible:outline-none"
    >
      <div className="micro overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-md">
        <div className="relative aspect-[16/10] bg-muted">
          {imageSrc ? (
            <CoverMedia
              src={imageSrc}
              alt={`${entry.name} preview`}
              loading="lazy"
            />
          ) : (
            <div className="grid h-full w-full place-items-center px-4 text-center text-sm font-medium text-muted-foreground">
              Add cover image
            </div>
          )}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-black/0 to-black/0 opacity-0 transition duration-300 group-hover:opacity-100"
          />
        </div>

        <div className="space-y-2 p-4">
          <div className="flex items-start justify-between gap-3">
            <h3 className="min-w-0 line-clamp-1 text-lg font-semibold leading-tight tracking-tight text-foreground">
              {entry.name}
            </h3>
            <div className="flex items-center gap-2">
              {variant === "private" ? (
                <span className="inline-flex shrink-0 rounded-full border border-border bg-muted px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                  Private
                </span>
              ) : null}
              {entry.premium ? (
                <span className="inline-flex shrink-0 rounded-full border border-border bg-primary/10 px-2.5 py-0.5 text-xs font-semibold text-primary">
                  Pro
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="flex min-w-0 items-center gap-2 text-xs">
              <span className="text-muted-foreground">by</span>
              {entry.authorAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={entry.authorAvatarUrl}
                  alt={author}
                  className="h-5 w-5 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                  loading="lazy"
                />
              ) : (
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                  {authorInitial}
                </span>
              )}
              <span className="truncate text-sm font-normal text-muted-foreground">
                {author}
              </span>
            </div>

            <div className="inline-flex items-center gap-2">
              {remixable ? (
                <span className="inline-flex items-center gap-1">
                  <Repeat2 className="size-3 opacity-70" />
                  Remix
                </span>
              ) : null}
              <EngagementMetrics
                views={entry.viewsCount}
                remixes={entry.remixesCount}
                tone="default"
              />
            </div>
          </div>
        </div>
      </div>
    </Link>
  );
}
