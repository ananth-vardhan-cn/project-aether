import Link from "next/link";
import { Repeat2 } from "lucide-react";

import { EngagementMetrics } from "@/components/ui/engagement-metrics";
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
  const label = variant === "private" ? "Private" : "Template";
  const labelClass =
    variant === "private"
      ? "bg-black/55 font-semibold text-white"
      : "bg-black/40 font-medium text-white/90";

  return (
    <Link
      href={`/marketplace/${encodeURIComponent(entry.slug)}`}
      className="group block overflow-hidden rounded-2xl border border-border bg-card transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="relative aspect-[16/10] overflow-hidden bg-muted">
        {imageSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageSrc}
            alt={`${entry.name} preview`}
            loading="lazy"
            className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-sm text-muted-foreground">
            No cover image
          </div>
        )}

        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/45 to-transparent" />
        <span
          className={`absolute left-2 top-2 rounded-full border border-white/20 px-2 py-0.5 text-[11px] ${labelClass}`}
        >
          {label}
        </span>
        {entry.premium ? (
          <span className="absolute right-2 top-2 rounded-full border border-white/20 bg-black/55 px-2 py-0.5 text-[11px] font-semibold text-white">
            PRO
          </span>
        ) : null}
      </div>

      <div className="space-y-2.5 px-3 py-3">
        <h3 className="line-clamp-1 text-sm font-semibold text-foreground md:text-base">
          {entry.name}
        </h3>

        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2">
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
            <span className="truncate">{author}</span>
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
              className="gap-2 text-[11px]"
            />
          </div>
        </div>
      </div>
    </Link>
  );
}
