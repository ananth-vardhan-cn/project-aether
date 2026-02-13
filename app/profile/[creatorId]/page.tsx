import Link from "next/link";
import { notFound } from "next/navigation";
import { Icons } from "@/aether/components/ui/Icons";
import type { ComponentSummary } from "@/lib/components-types";
import { listComponentsByCreatorSupabase } from "@/lib/components-supabase";
import type { MarketplaceTemplate } from "@/lib/marketplace-types";
import { listTemplatesByCreatorSupabase } from "@/lib/marketplace-supabase";
import { getPublicCreatorProfileById } from "@/lib/profiles-supabase";

export const dynamic = "force-dynamic";

type CreatorProfilePageProps = {
  params: Promise<{ creatorId: string }>;
  searchParams: Promise<{ tab?: string }>;
};

export default async function CreatorProfilePage({
  params,
  searchParams,
}: CreatorProfilePageProps) {
  const [{ creatorId: rawCreatorId }, { tab }] = await Promise.all([
    params,
    searchParams,
  ]);
  const creatorId = decodeURIComponent(String(rawCreatorId || "")).trim();
  if (!creatorId) {
    notFound();
  }

  const activeTab = tab === "components" ? "components" : "templates";
  const [profile, templates, components] = await Promise.all([
    getPublicCreatorProfileById(creatorId),
    listTemplatesByCreatorSupabase({ creatorId, limit: 60 }),
    listComponentsByCreatorSupabase({ creatorId, limit: 60 }),
  ]);

  if (!profile && templates.length === 0 && components.length === 0) {
    notFound();
  }

  const creatorName =
    profile?.fullName?.trim() ||
    templates[0]?.author?.trim() ||
    components[0]?.author?.trim() ||
    "Creator";
  const creatorBio = profile?.bio?.trim() || "";
  const creatorWebsite = normalizeWebsite(profile?.website);
  const creatorLocation = profile?.location?.trim() || "";
  const creatorInitial = creatorName.slice(0, 1).toUpperCase();
  const creatorAvatarUrl =
    profile?.avatarUrl ||
    templates[0]?.authorAvatarUrl ||
    components[0]?.authorAvatarUrl;

  const templateCount = templates.length;
  const componentCount = components.length;
  const totalViews = [...templates, ...components].reduce(
    (sum, entry) => sum + safeMetric(entry.viewsCount),
    0
  );
  const joinedAt =
    profile?.createdAt ||
    findOldestDate([
      ...templates.map((entry) => entry.createdAt),
      ...components.map((entry) => entry.createdAt),
    ]);

  return (
    <div className="space-y-6">
      <section className="rounded-[22px] border border-border/60 bg-card/45 p-4 md:p-6">
        <div className="rounded-3xl border border-white/10 bg-black/25 p-5 md:p-7">
          <div className="flex flex-wrap items-center gap-4 md:gap-6">
            {creatorAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={creatorAvatarUrl}
                alt={creatorName}
                className="h-20 w-20 rounded-full object-cover md:h-24 md:w-24"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            ) : (
              <span className="flex h-20 w-20 items-center justify-center rounded-full bg-slate-600 text-5xl font-semibold text-slate-100 md:h-24 md:w-24 md:text-6xl">
                {creatorInitial}
              </span>
            )}

            <div className="min-w-0">
              <h1 className="truncate text-3xl font-semibold leading-tight text-foreground md:text-5xl">
                {creatorName}
              </h1>
              {creatorBio ? (
                <p className="mt-1 truncate text-base text-muted-foreground md:text-[1.35rem]">
                  {creatorBio}
                </p>
              ) : null}
              {creatorWebsite || creatorLocation ? (
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground md:text-sm">
                  {creatorWebsite ? (
                    <a
                      href={creatorWebsite.href}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex max-w-full items-center gap-1.5 hover:text-foreground"
                    >
                      <Icons.Link size={14} />
                      <span className="truncate">{creatorWebsite.label}</span>
                    </a>
                  ) : null}
                  {creatorLocation ? (
                    <span className="inline-flex items-center gap-1.5">
                      <Icons.MapPin size={14} />
                      {creatorLocation}
                    </span>
                  ) : null}
                </div>
              ) : null}
              <div className="mt-2 flex flex-wrap items-center gap-3 text-xs font-medium uppercase tracking-wide text-muted-foreground md:text-sm">
                <span className="inline-flex items-center gap-1.5">
                  <Icons.FileText size={14} />
                  {formatJoinedText(joinedAt)}
                </span>
                <span className="opacity-45">•</span>
                <span className="inline-flex items-center gap-1.5">
                  <Icons.Layout size={14} />
                  {formatMetricNumber(templateCount)} Templates
                </span>
                <span className="opacity-45">•</span>
                <span className="inline-flex items-center gap-1.5">
                  <Icons.Eye size={14} />
                  {formatCompactMetric(totalViews)} Views
                </span>
              </div>
            </div>
          </div>
        </div>

        <div className="mt-8 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-3xl font-semibold tracking-tight text-foreground">
            {activeTab === "templates" ? "Templates" : "Components"}
          </h2>
          <div className="inline-flex items-center rounded-2xl border border-border/70 bg-background/70 p-1">
            <Link
              href={`/profile/${encodeURIComponent(creatorId)}`}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                activeTab === "templates"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icons.FileText size={14} />
              Templates
            </Link>
            <Link
              href={`/profile/${encodeURIComponent(creatorId)}?tab=components`}
              className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold transition ${
                activeTab === "components"
                  ? "bg-muted text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icons.Box size={14} />
              Components
            </Link>
          </div>
        </div>

        {activeTab === "templates" ? (
          <div className="mt-5 space-y-4">
            {templates.length ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {templates.map((entry) => (
                  <TemplateProfileCard key={entry.id} entry={entry} />
                ))}
              </div>
            ) : (
              <EmptyState text="No public templates yet." />
            )}
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {components.length ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                {components.map((entry) => (
                  <ComponentProfileCard key={entry.id} entry={entry} />
                ))}
              </div>
            ) : (
              <EmptyState text="No public components yet." />
            )}
          </div>
        )}
      </section>

      <section className="text-sm text-muted-foreground">
        {activeTab === "templates"
          ? `${formatMetricNumber(componentCount)} components also published.`
          : `${formatMetricNumber(templateCount)} templates also published.`}
      </section>
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-border bg-muted/30 p-8 text-center text-sm text-muted-foreground">
      {text}
    </div>
  );
}

function TemplateProfileCard({ entry }: { entry: MarketplaceTemplate }) {
  const imagePath = entry.coverImage || entry.screenshots?.[0] || "";
  const imageSrc = imagePath
    ? `/api/marketplace/${encodeURIComponent(entry.slug)}/media/${encodeURIComponent(imagePath)}`
    : null;
  const author = entry.author?.trim() || "Unknown";
  const authorInitial = author.slice(0, 1).toUpperCase();

  return (
    <Link
      href={`/marketplace/${encodeURIComponent(entry.slug)}`}
      className="group block overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="relative aspect-[16/10] bg-muted">
        {imageSrc ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={imageSrc}
            alt={`${entry.name} preview`}
            loading="lazy"
            className="h-full w-full object-cover object-top"
          />
        ) : (
          <div className="grid h-full w-full place-items-center text-sm text-muted-foreground">
            No cover image
          </div>
        )}
      </div>

      <div className="space-y-2 px-3 py-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-lg font-semibold leading-tight text-foreground">
            {entry.name}
          </h3>
          {entry.premium ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
              PRO
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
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
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <Icons.Refresh size={12} />
              Remix
            </span>
            <span className="opacity-50">·</span>
            <span className="inline-flex items-center gap-1">
              <Icons.Eye size={12} />
              {formatCompactMetric(entry.viewsCount)}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

function ComponentProfileCard({ entry }: { entry: ComponentSummary }) {
  const thumbSrc = `/api/components/${encodeURIComponent(entry.slug)}/thumb`;
  const author = entry.author?.trim() || "Unknown";
  const authorInitial = author.slice(0, 1).toUpperCase();

  return (
    <Link
      href={`/components/${encodeURIComponent(entry.slug)}`}
      className="group block overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="relative aspect-[16/10] bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbSrc}
          alt={`${entry.title} thumbnail`}
          loading="lazy"
          className="h-full w-full object-cover object-top"
        />
      </div>

      <div className="space-y-2 px-3 py-3">
        <div className="flex items-start justify-between gap-2">
          <h3 className="line-clamp-1 text-lg font-semibold leading-tight text-foreground">
            {entry.title}
          </h3>
          {entry.premium ? (
            <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-foreground">
              PRO
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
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
          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1">
              <Icons.Refresh size={12} />
              Remix
            </span>
            <span className="opacity-50">·</span>
            <span className="inline-flex items-center gap-1">
              <Icons.Eye size={12} />
              {formatCompactMetric(entry.viewsCount)}
            </span>
          </div>
        </div>
      </div>
    </Link>
  );
}

function safeMetric(value?: number) {
  if (typeof value !== "number" || Number.isNaN(value) || value < 0) return 0;
  return value;
}

function formatMetricNumber(value: number) {
  return safeMetric(value).toLocaleString();
}

function formatCompactMetric(value?: number) {
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(safeMetric(value));
}

function formatJoinedText(value?: string) {
  const parsed = new Date(String(value || ""));
  if (Number.isNaN(parsed.getTime())) return "Joined recently";

  const diffMs = Date.now() - parsed.getTime();
  if (diffMs <= 0) return "Joined today";
  const diffDays = Math.floor(diffMs / (24 * 60 * 60 * 1000));

  if (diffDays < 1) return "Joined today";
  if (diffDays === 1) return "Joined 1 day ago";
  if (diffDays < 30) return `Joined ${diffDays} days ago`;

  const diffMonths = Math.floor(diffDays / 30);
  if (diffMonths === 1) return "Joined 1 month ago";
  if (diffMonths < 12) return `Joined ${diffMonths} months ago`;

  const diffYears = Math.floor(diffMonths / 12);
  return diffYears === 1 ? "Joined 1 year ago" : `Joined ${diffYears} years ago`;
}

function findOldestDate(values: string[]) {
  let oldest: Date | null = null;
  for (const value of values) {
    const next = new Date(String(value || ""));
    if (Number.isNaN(next.getTime())) continue;
    if (!oldest || next.getTime() < oldest.getTime()) oldest = next;
  }
  return oldest ? oldest.toISOString() : undefined;
}

function normalizeWebsite(value?: string) {
  const raw = String(value || "").trim();
  if (!raw) return null;

  const withProtocol = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const parsed = new URL(withProtocol);
    return {
      href: parsed.toString(),
      label: raw.replace(/^https?:\/\//i, ""),
    };
  } catch {
    return null;
  }
}
