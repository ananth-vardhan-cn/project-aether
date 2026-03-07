import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { Repeat2 } from "lucide-react";
import { Icons } from "@/aether/components/ui/Icons";
import { ProfilePrivateTemplatesSection } from "@/components/profile-private-templates-section";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { CoverMedia } from "@/components/ui/cover-media";
import type { ComponentSummary } from "@/lib/components-types";
import { listComponentsByCreatorSupabase } from "@/lib/components-supabase";
import type { MarketplaceTemplate } from "@/lib/marketplace-types";
import { listTemplatesByCreatorSupabase } from "@/lib/marketplace-supabase";
import { formatPaidTierLabel } from "@/lib/paid-tier";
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
  if (!creatorId) notFound();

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
  const creatorTierLabel = profile?.paidTier
    ? formatPaidTierLabel(profile.paidTier)
    : "";
  const creatorAvatarUrl =
    profile?.avatarUrl ||
    templates[0]?.authorAvatarUrl ||
    components[0]?.authorAvatarUrl;

  const templateCount = templates.length;
  const componentCount = components.length;
  const totalPublished = templateCount + componentCount;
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
    <div className="profile-page space-y-8">
      <section className="profile-page__hero relative overflow-hidden rounded-3xl border border-border bg-card/80">
        <div className="profile-page__ambient pointer-events-none absolute inset-0">
          <div className="profile-page__orb profile-page__orb--1 absolute -right-24 -top-24 h-80 w-80 rounded-full bg-primary/12 blur-3xl" />
          <div className="profile-page__orb profile-page__orb--2 absolute -bottom-28 -left-24 h-80 w-80 rounded-full bg-cyan-500/10 blur-3xl" />
        </div>

        <div className="profile-page__hero-content relative p-5 md:p-7">
          <div className="flex flex-wrap items-start gap-5 md:gap-6">
            {creatorAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={creatorAvatarUrl}
                alt={creatorName}
                className="profile-page__avatar h-20 w-20 rounded-full border border-white/15 object-cover shadow-sm md:h-24 md:w-24"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            ) : (
              <span className="profile-page__avatar-fallback flex h-20 w-20 items-center justify-center rounded-full border border-white/15 bg-muted text-4xl font-semibold text-foreground shadow-sm md:h-24 md:w-24 md:text-5xl">
                {creatorInitial}
              </span>
            )}

            <div className="min-w-0 flex-1">
              <p className="profile-page__eyebrow text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Creator Profile
              </p>
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <h1 className="profile-page__title truncate text-3xl font-semibold leading-tight text-foreground md:text-5xl">
                  {creatorName}
                </h1>
                {creatorTierLabel ? (
                  <span className="profile-page__tier inline-flex items-center rounded-full border border-primary/30 bg-primary/10 px-2 py-0.5 text-[11px] font-semibold text-primary">
                    {creatorTierLabel}
                  </span>
                ) : null}
              </div>

              {creatorBio ? (
                <p className="profile-page__bio mt-3 max-w-3xl text-sm leading-6 text-muted-foreground md:text-base">
                  {creatorBio}
                </p>
              ) : null}

              <div className="profile-page__meta mt-4 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                {creatorWebsite ? (
                  <a
                    href={creatorWebsite.href}
                    target="_blank"
                    rel="noreferrer"
                    className="profile-page__meta-chip inline-flex max-w-full items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1.5 transition hover:text-foreground"
                  >
                    <Icons.Link size={13} />
                    <span className="truncate">{creatorWebsite.label}</span>
                  </a>
                ) : null}

                {creatorLocation ? (
                  <span className="profile-page__meta-chip inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1.5">
                    <Icons.MapPin size={13} />
                    {creatorLocation}
                  </span>
                ) : null}

                <span className="profile-page__meta-chip inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-3 py-1.5">
                  <Icons.FileText size={13} />
                  {formatJoinedText(joinedAt)}
                </span>
              </div>
            </div>
          </div>

          <div className="profile-page__stats mt-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <ProfileStatCard
              icon={<Icons.FileText size={14} />}
              label="Templates"
              value={formatMetricNumber(templateCount)}
            />
            <ProfileStatCard
              icon={<Icons.Box size={14} />}
              label="Components"
              value={formatMetricNumber(componentCount)}
            />
            <ProfileStatCard
              icon={<Icons.Layout size={14} />}
              label="Published Items"
              value={formatMetricNumber(totalPublished)}
            />
            <ProfileStatCard
              icon={<Icons.Eye size={14} />}
              label="Total Views"
              value={formatCompactMetric(totalViews)}
            />
          </div>
        </div>
      </section>

      <section className="profile-page__library rounded-2xl border border-border bg-card p-4 md:p-5">
        <div className="profile-page__library-header flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div>
            <h2 className="profile-page__library-title text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
              {activeTab === "templates" ? "Templates" : "Components"}
            </h2>
          </div>

          <div className="profile-page__tabs inline-flex items-center rounded-xl border border-border bg-background/80 p-1">
            <Link
              href={`/profile/${encodeURIComponent(creatorId)}`}
              className={`profile-page__tab inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                activeTab === "templates"
                  ? "profile-page__tab--active bg-muted text-foreground shadow-sm"
                  : "profile-page__tab--idle text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icons.FileText size={14} />
              Templates
              <span className="profile-page__tab-count rounded-full border border-border bg-background px-2 py-0.5 text-[11px] leading-none">
                {formatMetricNumber(templateCount)}
              </span>
            </Link>
            <Link
              href={`/profile/${encodeURIComponent(creatorId)}?tab=components`}
              className={`profile-page__tab inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition ${
                activeTab === "components"
                  ? "profile-page__tab--active bg-muted text-foreground shadow-sm"
                  : "profile-page__tab--idle text-muted-foreground hover:text-foreground"
              }`}
            >
              <Icons.Box size={14} />
              Components
              <span className="profile-page__tab-count rounded-full border border-border bg-background px-2 py-0.5 text-[11px] leading-none">
                {formatMetricNumber(componentCount)}
              </span>
            </Link>
          </div>
        </div>

        <div className="mt-5">
          {activeTab === "templates" ? (
            templates.length ? (
              <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {templates.map((entry) => (
                  <TemplateProfileCard key={entry.id} entry={entry} />
                ))}
              </div>
            ) : (
              <EmptyState
                title="No public templates yet"
                text="Templates published by this creator will appear here."
              />
            )
          ) : components.length ? (
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
              {components.map((entry) => (
                <ComponentProfileCard key={entry.id} entry={entry} />
              ))}
            </div>
          ) : (
            <EmptyState
              title="No public components yet"
              text="Components published by this creator will appear here."
            />
          )}
        </div>

        {activeTab === "templates" ? (
          <ProfilePrivateTemplatesSection creatorId={creatorId} />
        ) : null}
      </section>
    </div>
  );
}

function ProfileStatCard({
  icon,
  label,
  value,
}: {
  icon: ReactNode;
  label: string;
  value: string;
}) {
  return (
    <div className="profile-page__stat-card rounded-xl border border-border bg-background/75 px-3 py-2.5">
      <div className="profile-page__stat-label flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-muted-foreground">
        <span className="profile-page__stat-icon inline-flex h-6 w-6 items-center justify-center rounded-md border border-border bg-card text-foreground">
          {icon}
        </span>
        {label}
      </div>
      <div className="profile-page__stat-value mt-2 text-2xl font-semibold leading-none text-foreground">
        {value}
      </div>
    </div>
  );
}

function EmptyState({ title, text }: { title: string; text: string }) {
  return (
    <div className="profile-page__empty rounded-2xl border border-dashed border-border bg-muted/30 p-8 text-center">
      <div className="profile-page__empty-icon mx-auto mb-3 inline-flex h-10 w-10 items-center justify-center rounded-full border border-border bg-background text-muted-foreground">
        <Icons.AlertCircle size={18} />
      </div>
      <p className="profile-page__empty-title text-sm font-semibold text-foreground">{title}</p>
      <p className="profile-page__empty-text mt-1 text-sm text-muted-foreground">{text}</p>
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
  const remixable = isTemplateRemixable(entry);

  return (
    <Link
      href={`/marketplace/${encodeURIComponent(entry.slug)}`}
      className="profile-page__template-card group block cursor-pointer space-y-3 focus-visible:outline-none"
    >
      <div className="profile-page__entry-media relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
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
      </div>

      <div className="profile-page__entry-body space-y-2 px-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">
            {entry.name}
          </h3>
          {entry.premium ? (
              <span className="profile-page__entry-pro inline-flex shrink-0 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-black shadow-sm">
              PRO
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="text-muted-foreground">by</span>
            {entry.authorAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={entry.authorAvatarUrl}
                alt={author}
                className="profile-page__entry-author-avatar h-5 w-5 rounded-full object-cover"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            ) : (
              <span className="profile-page__entry-author-fallback flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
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
      className="profile-page__component-card group block cursor-pointer space-y-3 focus-visible:outline-none"
    >
      <div className="profile-page__entry-media relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbSrc}
          alt={`${entry.title} thumbnail`}
          loading="lazy"
          className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
        />
      </div>

      <div className="profile-page__entry-body space-y-2 px-4">
        <div className="flex items-start justify-between gap-3">
          <h3 className="min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">
            {entry.title}
          </h3>
          {entry.premium ? (
              <span className="profile-page__entry-pro inline-flex shrink-0 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-black shadow-sm">
              PRO
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="text-muted-foreground">by</span>
            {entry.authorAvatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={entry.authorAvatarUrl}
                alt={author}
                className="profile-page__entry-author-avatar h-5 w-5 rounded-full object-cover"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            ) : (
              <span className="profile-page__entry-author-fallback flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                {authorInitial}
              </span>
            )}
            <span className="truncate text-sm font-normal text-muted-foreground">
              {author}
            </span>
          </div>

          <EngagementMetrics
            views={entry.viewsCount}
            remixes={entry.remixesCount}
            tone="default"
          />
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

function isTemplateRemixable(template: MarketplaceTemplate) {
  return !Boolean(template.isPrivate) && template.shareSourceCode !== false;
}
