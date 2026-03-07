import Link from "next/link";
import { notFound } from "next/navigation";
import { Eye, Files, Repeat2 } from "lucide-react";
import type { ReactNode } from "react";
import { MarketplaceTemplateHero } from "@/components/marketplace-template-hero";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { CoverMedia } from "@/components/ui/cover-media";
import type { MarketplaceTemplate } from "@/lib/marketplace-types";
import {
  getMarketplaceTemplateBySlug,
  listMoreTemplatesByCreatorSupabase,
  listRelatedTemplatesSupabase,
} from "@/lib/marketplace-supabase";
import {
  resolveTemplateDetailSnapshot,
  TEMPLATE_DETAIL_FAQS,
} from "@/lib/template-detail";

export const dynamic = "force-dynamic";

type MarketplaceDetailPageProps = {
  params: Promise<{ slug: string }>;
};

export default async function MarketplaceDetailPage({
  params,
}: MarketplaceDetailPageProps) {
  const { slug } = await params;
  const template = await getMarketplaceTemplateBySlug(slug);

  if (!template) {
    notFound();
  }

  const detail = resolveTemplateDetailSnapshot(template);
  const authorName = template.author?.trim() || "Aether Creator";
  const authorInitial = authorName.slice(0, 1).toUpperCase();
  const tags = detail.tags;
  const pages = detail.pages;
  const category = inferTemplateCategory(detail.summary, detail.keyFeatures, tags);
  const moreFromCreator = template.createdBy
    ? await listMoreTemplatesByCreatorSupabase({
        creatorId: template.createdBy,
        excludeSlug: template.slug,
        limit: 5,
      })
    : [];
  const relatedKeyword = tags[0] || category;
  const relatedTemplates = await listRelatedTemplatesSupabase({
    excludeSlug: template.slug,
    excludeCreatorId: template.createdBy,
    keyword: relatedKeyword,
    limit: 5,
  });

  return (
    <div className="marketplace-detail-page space-y-8">
      <MarketplaceTemplateHero
        slug={template.slug}
        entryPath={template.entryPath}
        title={template.name}
        category={category}
        authorName={authorName}
        authorInitial={authorInitial}
        authorAvatarUrl={template.authorAvatarUrl}
        premium={template.premium}
        remixable={isTemplateRemixable(template)}
        viewsCount={template.viewsCount}
        remixesCount={template.remixesCount}
        pagesCount={pages.length}
      />

      <section className="marketplace-detail-layout grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_340px]">
        <article className="marketplace-detail-panel rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-semibold text-foreground">About</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            {detail.summary}
          </p>
          <h3 className="mt-5 text-sm font-semibold text-foreground">Key Features</h3>
          <ul className="mt-2 space-y-2">
            {detail.keyFeatures.map((feature) => (
              <li key={feature} className="text-sm text-muted-foreground">
                - {feature}
              </li>
            ))}
          </ul>
          <h3 className="mt-5 text-sm font-semibold text-foreground">Use Case</h3>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            {detail.useCase}
          </p>
          <div className="mt-5 border-t border-border pt-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
              <InfoStat
                label="Created"
                value={formatCreatedDate(template.createdAt)}
              />
              <InfoStat
                label="Category"
                value={category}
              />
              {hasPositiveMetric(template.viewsCount) ? (
                <InfoStat
                  label="Views"
                  value={formatMetricNumber(template.viewsCount)}
                  icon={<Eye size={12} />}
                />
              ) : null}
              {hasPositiveMetric(template.remixesCount) ? (
                <InfoStat
                  label="Remixes"
                  value={formatMetricNumber(template.remixesCount)}
                  icon={<Repeat2 size={12} />}
                />
              ) : null}
              <InfoStat
                label="Pages"
                value={String(pages.length)}
                icon={<Files size={12} />}
              />
            </div>
          </div>
        </article>

        <aside className="marketplace-detail-aside space-y-4">
          <div className="marketplace-detail-panel marketplace-detail-aside-card rounded-2xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Creator</h3>
            <div className="mt-3 flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-6">
              {template.authorAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={template.authorAvatarUrl}
                  alt={authorName}
                  className="h-10 w-10 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-sm font-semibold text-foreground">
                  {authorInitial}
                </span>
              )}
              <div>
                <p className="text-sm font-medium text-foreground">{authorName}</p>
                {template.createdBy ? (
                  <Link
                    href={`/profile/${encodeURIComponent(template.createdBy)}`}
                    className="text-sm text-primary/90"
                  >
                    View profile
                  </Link>
                ) : (
                  <p className="text-sm text-primary/90">View profile</p>
                )}
              </div>
            </div>
          </div>

          {tags.length ? (
            <div className="marketplace-detail-panel marketplace-detail-aside-card rounded-2xl border border-border bg-card p-4">
              <h3 className="text-sm font-semibold text-foreground">Tags</h3>
              <div className="mt-3 flex flex-wrap gap-2">
                {tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground"
                  >
                    {tag}
                  </span>
                ))}
              </div>
            </div>
          ) : null}

          <div className="marketplace-detail-panel marketplace-detail-aside-card rounded-2xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Pages</h3>
            <div className="mt-3 space-y-2">
              {pages.map((page) => (
                <div
                  key={page.slug}
                  className="flex items-center justify-between rounded-lg border border-border bg-background px-3 py-2"
                >
                  <span className="text-sm text-foreground">{page.name}</span>
                  <span className="text-xs text-muted-foreground">/{page.slug}</span>
                </div>
              ))}
            </div>
          </div>
        </aside>
      </section>

      <section className="marketplace-detail-panel marketplace-detail-faq rounded-2xl border border-border bg-card p-5">
        <h2 className="text-lg font-semibold text-foreground">FAQs</h2>
        <div className="marketplace-detail-faq-list mt-4 divide-y divide-border rounded-xl border border-border bg-background">
          {TEMPLATE_DETAIL_FAQS.map((faq) => (
            <details key={faq.question} className="marketplace-detail-faq-item group px-4 py-3">
              <summary className="cursor-pointer list-none text-sm font-medium text-foreground">
                {faq.question}
              </summary>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {faq.answer}
              </p>
            </details>
          ))}
        </div>
      </section>

      {moreFromCreator.length ? (
        <section className="marketplace-detail-related space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="marketplace-detail-section-title text-2xl font-semibold tracking-tight text-foreground">
              More from {authorName}
            </h2>
            <a
              href={`/marketplace?q=${encodeURIComponent(authorName)}`}
              className="marketplace-detail-section-link text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
              View all from {authorName} →
            </a>
          </div>
          <div className="marketplace-detail-related-grid grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {moreFromCreator.map((entry) => (
              <TemplateRelatedCard key={`more-${entry.slug}`} entry={entry} />
            ))}
          </div>
        </section>
      ) : null}

      {relatedTemplates.length ? (
        <section className="marketplace-detail-related space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="marketplace-detail-section-title text-2xl font-semibold tracking-tight text-foreground">
              Related Templates
            </h2>
            <a
              href={`/marketplace?q=${encodeURIComponent(category)}`}
              className="marketplace-detail-section-link text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
              Browse all {category.toLowerCase()} templates →
            </a>
          </div>
          <div className="marketplace-detail-related-grid grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {relatedTemplates.map((entry) => (
              <TemplateRelatedCard key={`related-${entry.slug}`} entry={entry} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function TemplateRelatedCard({
  entry,
}: {
  entry: MarketplaceTemplate;
}) {
  const author = entry.author?.trim() || "Unknown";
  const initial = author.slice(0, 1).toUpperCase();
  const remixable = isTemplateRemixable(entry);
  const creatorHref = entry.createdBy
    ? `/profile/${encodeURIComponent(entry.createdBy)}`
    : null;
  const imagePath = entry.coverImage || entry.screenshots?.[0];
  const imageSrc = imagePath
    ? `/api/marketplace/${encodeURIComponent(entry.slug)}/media/${encodeURIComponent(imagePath)}`
    : null;

  return (
    <article className="marketplace-detail-related-card group relative block overflow-hidden rounded-2xl border border-border bg-card transition hover:-translate-y-0.5 hover:shadow-md">
      <Link
        href={`/marketplace/${encodeURIComponent(entry.slug)}`}
        className="absolute inset-0 z-0"
        aria-label={`Open ${entry.name}`}
      />
      <div className="marketplace-detail-related-card__media relative z-10 aspect-[16/10] bg-muted pointer-events-none">
        {imageSrc ? (
          <CoverMedia
            src={imageSrc}
            alt={`${entry.name} preview`}
            loading="lazy"
          />
        ) : null}
      </div>
      <div className="marketplace-detail-related-card__body relative z-10 space-y-1 px-3 py-2 pointer-events-none">
        <div className="line-clamp-1 text-xs font-semibold text-foreground">{entry.name}</div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <div className="flex min-w-0 items-center gap-1.5">
            {creatorHref ? (
              <Link href={creatorHref} className="pointer-events-auto inline-flex items-center gap-1.5 hover:text-foreground">
                {entry.authorAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={entry.authorAvatarUrl}
                    alt={author}
                    className="h-4 w-4 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-muted text-[9px] font-semibold text-foreground">
                    {initial}
                  </span>
                )}
                <span className="truncate">{author}</span>
              </Link>
            ) : (
              <>
                {entry.authorAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={entry.authorAvatarUrl}
                    alt={author}
                    className="h-4 w-4 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="flex h-4 w-4 items-center justify-center rounded-full bg-muted text-[9px] font-semibold text-foreground">
                    {initial}
                  </span>
                )}
                <span className="truncate">{author}</span>
              </>
            )}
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
    </article>
  );
}

function InfoStat({ label, value, icon }: { label: string; value: string; icon?: ReactNode }) {
  return (
    <div className="marketplace-detail-stat rounded-xl border border-border bg-background px-3 py-2">
      <p className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function formatCreatedDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return date.toLocaleDateString(undefined, {
    month: "long",
    day: "numeric",
    year: "numeric",
  });
}

function formatMetricNumber(value?: number) {
  if (typeof value !== "number" || Number.isNaN(value) || value < 0) return "0";
  return value.toLocaleString();
}

function hasPositiveMetric(value?: number) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

function isTemplateRemixable(template: MarketplaceTemplate) {
  return !Boolean(template.isPrivate) && template.shareSourceCode !== false;
}

function inferTemplateCategory(summary: string, keyFeatures: string[], tags: string[]) {
  const context = `${summary} ${keyFeatures.join(" ")} ${tags.join(" ")}`.toLowerCase();
  const has = (pattern: RegExp) => pattern.test(context);

  if (has(/ecommerce|shop|store|checkout|product catalog|cart/)) return "Ecommerce";
  if (has(/dashboard|analytics|admin panel|metrics|reporting/)) return "Dashboard";
  if (has(/agency|marketing|social media|brand|campaign/)) return "Agency";
  if (has(/portfolio|creative|designer|studio|showcase/)) return "Portfolio";
  if (has(/saas|subscription|onboarding|pricing|product-led/)) return "SaaS";
  if (has(/finance|fintech|payments|banking|revenue/)) return "Finance";
  if (has(/devtools|developer|api|infrastructure|ci\/cd|technology/)) return "Technology";
  if (has(/blog|documentation|knowledge base|content/)) return "Content";

  return "Web";
}
