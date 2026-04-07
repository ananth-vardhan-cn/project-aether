"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Eye, Repeat2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import type { ComponentDetail, ComponentSummary } from "@/lib/components-types";
import { useAuth } from "@/aether/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CodeBlock } from "@/components/ui/code-block";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { formatPaidTierLabel, resolvePaidTier } from "@/lib/paid-tier";
import { ISOLATED_PREVIEW_IFRAME_SANDBOX } from "@/lib/isolated-preview";

type ComponentDetailViewProps = {
  item: ComponentDetail;
  moreFromCreator?: ComponentSummary[];
  relatedComponents?: ComponentSummary[];
  previewRestricted?: boolean;
};

const COMPONENTS_RETURN_CONTEXT_KEY = "components:return-context";
const COMPONENTS_RESTORE_SCROLL_KEY = "components:restore-scroll";
const DETAIL_PANEL_HEIGHT = "min(78vh, 760px)";
const DETAIL_CODE_BLOCK_HEIGHT = "calc(min(78vh, 760px) - 5rem)";

export function ComponentDetailView({
  item,
  moreFromCreator = [],
  relatedComponents = [],
  previewRestricted = false,
}: ComponentDetailViewProps) {
  const router = useRouter();
  const { session } = useAuth();
  const [returnHref, setReturnHref] = useState("/components");
  const [activePane, setActivePane] = useState<"code" | "preview" | "video">(
    item.backgroundKind === "video" ? "video" : "preview"
  );
  const [code, setCode] = useState<string>(item.code || "");
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeLocked, setCodeLocked] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [inlineCopyStatus, setInlineCopyStatus] = useState<"idle" | "copied" | "error">("idle");
  const selectedFile = `${item.slug}.html`;

  const fetchCode = useCallback(async (signal?: AbortSignal): Promise<string | null> => {
    const res = await fetch(`/api/components/${encodeURIComponent(item.slug)}`, {
      headers: session?.access_token
        ? { Authorization: `Bearer ${session.access_token}` }
        : undefined,
      cache: "no-store",
      signal,
    });
    const body = (await res.json().catch(() => null)) as null | { item?: ComponentDetail; error?: string };
    if (!res.ok) {
      if ([401, 402, 403].includes(res.status)) {
        setCodeLocked(true);
        return null;
      }
      throw new Error(body?.error || "Unable to load code.");
    }
    const nextCode = body?.item?.code || "";
    setCode(nextCode);
    return nextCode;
  }, [item.slug, session?.access_token]);

  useEffect(() => {
    const handle = window.setTimeout(() => {
      void fetch(`/api/components/${encodeURIComponent(item.slug)}/view`, {
        method: "POST",
        cache: "no-store",
        keepalive: true,
      }).catch(() => {});
    }, 0);
    return () => window.clearTimeout(handle);
  }, [item.slug]);

  useEffect(() => {
    if (activePane !== "code") return;
    if (codeLocked) return;
    if (code.trim()) return;

    const controller = new AbortController();
    const run = async () => {
      setCodeLoading(true);
      setCodeError(null);
      try {
        await fetchCode(controller.signal);
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setCodeError(err instanceof Error ? err.message : "Unable to load code.");
      } finally {
        if (!controller.signal.aborted) setCodeLoading(false);
      }
    };

    void run();
    return () => controller.abort();
  }, [activePane, code, codeLocked, fetchCode]);

  useEffect(() => {
    if (activePane !== "code") return;
    setInlineCopyStatus("idle");
  }, [activePane, code]);

  useEffect(() => {
    if (inlineCopyStatus === "idle") return;
    const timeout = window.setTimeout(() => setInlineCopyStatus("idle"), 1600);
    return () => window.clearTimeout(timeout);
  }, [inlineCopyStatus]);

  const previewSrc = useMemo(
    () => `/api/components/${encodeURIComponent(item.slug)}/preview`,
    [item.slug]
  );
  const videoSrc = useMemo(
    () => `/api/components/${encodeURIComponent(item.slug)}/video`,
    [item.slug]
  );
  const videoPosterSrc = useMemo(
    () => (item.thumbnailFile ? `/api/components/${encodeURIComponent(item.slug)}/thumb` : undefined),
    [item.slug, item.thumbnailFile]
  );

  const creatorName = item.author?.trim() || "Component creator";
  const creatorInitial = creatorName.slice(0, 1).toUpperCase();
  const creatorTier = resolvePaidTier(item.authorTier);
  const creatorTierLabel = creatorTier ? formatPaidTierLabel(creatorTier) : "";
  const aboutText =
    item.description?.trim() ||
    `${item.title} component with reusable, production-ready structure.`;
  const tags = item.tags?.length ? item.tags : [];

  const created = formatCreatedDate(item.createdAt);
  const updated = formatCreatedDate(item.updatedAt);
  const creatorQueryHref = `/components?q=${encodeURIComponent(creatorName)}`;

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(COMPONENTS_RETURN_CONTEXT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { href?: string };
        setReturnHref(
          typeof parsed.href === "string" && parsed.href.trim()
            ? parsed.href
            : "/components"
        );
      }
    } catch {}
  }, []);

  const handleReturnToComponents = (event: ReactMouseEvent<HTMLAnchorElement>) => {
    if (typeof window === "undefined") return;
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    ) {
      return;
    }

    window.sessionStorage.setItem(COMPONENTS_RESTORE_SCROLL_KEY, "1");
    if (returnHref !== "/components") {
      event.preventDefault();
      router.push(returnHref, { scroll: false });
    }
  };

  const handlePrimaryAction = async () => {
    if (item.premium || codeLocked) {
      window.location.href = "/pricing";
      return;
    }

    try {
      setActionLoading(true);
      setCodeError(null);
      let nextCode = code;
      if (!nextCode.trim()) {
        const loadedCode = await fetchCode();
        if (!loadedCode) return;
        nextCode = loadedCode;
      }
      if (!nextCode.trim()) {
        setCodeError("No code available to copy.");
        return;
      }
      await navigator.clipboard.writeText(nextCode);
    } catch (err: unknown) {
      setCodeError(err instanceof Error ? err.message : "Unable to copy code.");
    } finally {
      setActionLoading(false);
    }
  };

  const handleInlineCodeCopy = async () => {
    if (!code.trim()) {
      setInlineCopyStatus("error");
      return;
    }
    try {
      await navigator.clipboard.writeText(code);
      setInlineCopyStatus("copied");
    } catch {
      setInlineCopyStatus("error");
    }
  };

  return (
    <div className="components-detail-page space-y-8">
      <section className="components-detail-hero rounded-2xl border border-white/5 bg-card/60 p-5 md:p-6">
        <p className="components-detail-hero__crumb text-xs font-medium text-muted-foreground">
          <Link
            href={returnHref}
            scroll={false}
            onClick={handleReturnToComponents}
            className="components-detail-hero__crumb-link hover:text-foreground"
          >
            Components
          </Link>
        </p>
        <div className="mt-3">
          <h1 className="components-detail-hero__title max-w-4xl text-3xl font-semibold leading-tight text-foreground md:text-5xl">
            {item.title}
          </h1>
          <div className="components-detail-hero__meta mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <div className="components-detail-hero__author-chip inline-flex items-center gap-2 rounded-full border border-border bg-background px-2.5 py-1">
                {item.authorAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={item.authorAvatarUrl}
                    alt={creatorName}
                    className="h-5 w-5 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                    {creatorInitial}
                  </span>
                )}
                <span className="inline-flex items-center gap-1.5">
                  <span className="components-detail-hero__author-name font-medium text-foreground">{creatorName}</span>
                  {creatorTierLabel ? (
                    <Badge
                      variant="secondary"
                      className="components-detail-tier-badge rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0 text-[10px] font-semibold text-primary"
                    >
                      {creatorTierLabel}
                    </Badge>
                  ) : null}
                </span>
              </div>
              {hasPositiveMetric(item.viewsCount) ? (
                <>
                  <span className="opacity-50">&middot;</span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="size-3.5 opacity-70" />
                    {formatCompactMetric(item.viewsCount)} views
                  </span>
                </>
              ) : null}
              {hasPositiveMetric(item.remixesCount) ? (
                <>
                  <span className="opacity-50">&middot;</span>
                  <span className="inline-flex items-center gap-1">
                    <Repeat2 className="size-3.5 opacity-70" />
                    {formatCompactMetric(item.remixesCount)} remixes
                  </span>
                </>
              ) : null}
              {item.premium ? (
                <>
                  <span className="opacity-50">&middot;</span>
                  <span className="rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    PRO
                  </span>
                </>
              ) : null}
            </div>
            <div className="flex items-center gap-2">
              <SegmentedControl
                value={activePane}
                onValueChange={(value) => setActivePane(value as "code" | "preview" | "video")}
                className="components-detail-hero__segmented"
                buttonClassName="components-detail-hero__segmented-btn"
                options={
                  item.backgroundKind === "video"
                    ? [
                        { value: "video", label: "Video" },
                        { value: "preview", label: "Preview" },
                        { value: "code", label: "Code" },
                      ]
                    : [
                        { value: "preview", label: "Preview" },
                        { value: "code", label: "Code" },
                      ]
                }
              />
              <button
                type="button"
                onClick={() => void handlePrimaryAction()}
                disabled={actionLoading}
                className="components-detail-hero__action inline-flex h-10 items-center justify-center rounded-full bg-foreground px-4 text-sm font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {item.premium ? "Upgrade to Pro" : actionLoading ? "Copying..." : "Copy Code"}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="components-detail-preview space-y-4">
        <div className="components-detail-panel rounded-2xl border border-border bg-card p-4">
        {activePane === "video" ? (
          previewRestricted ? (
            <div
              className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted p-6 text-center"
              style={{ minHeight: DETAIL_PANEL_HEIGHT }}
            >
              <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
                <div className="text-xs font-semibold tracking-wide text-muted-foreground">
                  GATED COMPONENT
                </div>
                <div className="mt-2 text-sm text-muted-foreground">
                  Video preview is disabled for gated components to avoid exposing protected assets.
                </div>
                <Button
                  type="button"
                  className="mt-4 w-full rounded-full"
                  onClick={() => (window.location.href = "/pricing")}
                >
                  Upgrade to Pro
                </Button>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-border bg-[#05070b]" style={{ height: DETAIL_PANEL_HEIGHT }}>
              <video
                controls
                autoPlay
                muted
                loop
                playsInline
                preload="metadata"
                poster={videoPosterSrc}
                src={videoSrc}
                className="h-full w-full bg-[#05070b] object-contain"
              />
            </div>
          )
        ) : activePane === "preview" ? (
          previewRestricted ? (
            <div
              className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted p-6 text-center"
              style={{ minHeight: DETAIL_PANEL_HEIGHT }}
            >
              <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
                <div className="text-xs font-semibold tracking-wide text-muted-foreground">
                  GATED COMPONENT
                </div>
                <div className="mt-2 text-sm text-muted-foreground">
                  Preview is disabled for gated components to avoid exposing protected source.
                </div>
                <Button
                  type="button"
                  className="mt-4 w-full rounded-full"
                  onClick={() => (window.location.href = "/pricing")}
                >
                  Upgrade to Pro
                </Button>
              </div>
            </div>
          ) : (
            <div className="overflow-hidden bg-[#0c1216]">
              <iframe
                title={`${item.title} preview`}
                src={previewSrc}
                sandbox={ISOLATED_PREVIEW_IFRAME_SANDBOX}
                className="w-full border-0"
                style={{ height: DETAIL_PANEL_HEIGHT }}
              />
            </div>
          )
        ) : codeLocked ? (
          <div
            className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted p-6 text-center"
            style={{ minHeight: DETAIL_PANEL_HEIGHT }}
          >
            <div className="w-full max-w-md rounded-2xl border border-border bg-card p-6 shadow-sm">
              <div className="text-xs font-semibold tracking-wide text-muted-foreground">
                PRO COMPONENT
              </div>
              <div className="mt-2 text-sm text-muted-foreground">
                This is a premium component. Upgrade to Pro to view and edit the source code.
              </div>
              <Button
                type="button"
                className="mt-4 w-full rounded-full"
                onClick={() => (window.location.href = "/pricing")}
              >
                Upgrade to Pro
              </Button>
            </div>
          </div>
        ) : codeLoading ? (
          <div
            className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-sm text-muted-foreground"
            style={{ minHeight: DETAIL_PANEL_HEIGHT }}
          >
            Loading code...
          </div>
        ) : codeError ? (
          <div
            className="flex items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-center text-sm text-muted-foreground"
            style={{ minHeight: DETAIL_PANEL_HEIGHT }}
          >
            {codeError}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div
              className="grid grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)]"
              style={{ height: DETAIL_PANEL_HEIGHT }}
            >
              <div className="border-b border-border bg-card p-3 md:overflow-y-auto md:border-b-0 md:border-r">
                <p className="text-xs font-medium text-muted-foreground">Files</p>
                <div className="mt-3">
                  <button
                    type="button"
                    className="w-full truncate rounded-xl bg-muted px-3 py-2 text-left text-xs font-medium text-foreground"
                  >
                    {selectedFile}
                  </button>
                </div>
              </div>
              <div className="overflow-auto bg-[#0c1216] p-4 md:h-full">
                <div className="flex items-center justify-between gap-3">
                  <p className="min-w-0 truncate text-xs font-medium text-white/60">{selectedFile}</p>
                  <button
                    type="button"
                    onClick={() => void handleInlineCodeCopy()}
                    disabled={!code.trim()}
                    className="inline-flex h-7 items-center justify-center rounded-md border border-white/15 px-2.5 text-[11px] font-medium text-white/80 transition hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {inlineCopyStatus === "copied"
                      ? "Copied"
                      : inlineCopyStatus === "error"
                        ? "Failed"
                      : "Copy"}
                  </button>
                </div>
                <div className="mt-3" style={{ minHeight: DETAIL_CODE_BLOCK_HEIGHT }}>
                  <CodeBlock code={code} language="html" wrapLongLines />
                </div>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      <section className="components-detail-layout grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_340px]">
        <article className="components-detail-panel rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-semibold text-foreground">About</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{aboutText}</p>
          {item.premium ? (
            <div className="components-detail-pro-note mt-4 rounded-xl border px-4 py-3 text-sm font-medium">
              This is a Pro component. Upgrade to unlock the source code and remix tools.
            </div>
          ) : null}
          <div className="mt-5 border-t border-border pt-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <InfoStat label="Created" value={created} />
              <InfoStat label="Updated" value={updated} />
              {hasPositiveMetric(item.viewsCount) ? (
                <InfoStat
                  label="Views"
                  value={formatMetricNumber(item.viewsCount)}
                  icon={<Eye size={12} />}
                />
              ) : null}
              {hasPositiveMetric(item.remixesCount) ? (
                <InfoStat
                  label="Remixes"
                  value={formatMetricNumber(item.remixesCount)}
                  icon={<Repeat2 size={12} />}
                />
              ) : null}
            </div>
          </div>
        </article>

        <aside className="components-detail-aside space-y-4">
          <div className="components-detail-panel components-detail-aside-card rounded-2xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Creator</h3>
            <div className="mt-3 flex items-center gap-3 rounded-2xl border border-border bg-card px-4 py-6">
              {item.authorAvatarUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.authorAvatarUrl}
                  alt={creatorName}
                  className="h-10 w-10 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                  loading="lazy"
                />
              ) : (
                <span className="flex h-10 w-10 items-center justify-center rounded-full bg-muted text-sm font-semibold text-foreground">
                  {creatorInitial}
                </span>
              )}
              <div>
                <p className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground">
                  <span>{creatorName}</span>
                  {creatorTierLabel ? (
                    <Badge
                      variant="secondary"
                      className="components-detail-tier-badge rounded-full border border-primary/30 bg-primary/10 px-1.5 py-0 text-[10px] font-semibold text-primary"
                    >
                      {creatorTierLabel}
                    </Badge>
                  ) : null}
                </p>
                {item.createdBy ? (
                  <Link
                    href={`/profile/${encodeURIComponent(item.createdBy)}`}
                    className="components-detail-profile-link mt-1 block text-sm text-blue-400 transition hover:text-blue-300"
                  >
                    View profile
                  </Link>
                ) : (
                  <p className="components-detail-profile-link mt-1 block text-sm text-blue-400">View profile</p>
                )}
              </div>
            </div>
          </div>

          <div className="components-detail-panel components-detail-aside-card rounded-2xl border border-border bg-card p-4">
            <h3 className="text-sm font-semibold text-foreground">Tags</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              {tags.length ? (
                tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full border border-border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground"
                  >
                    {tag}
                  </span>
                ))
              ) : (
                <span className="text-xs text-muted-foreground">No tags</span>
              )}
            </div>
          </div>
        </aside>
      </section>

      {moreFromCreator.length ? (
        <section className="components-detail-related space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="components-detail-section-title text-2xl font-semibold tracking-tight text-foreground">
              More from {creatorName}
            </h2>
            <Link
              href={creatorQueryHref}
              className="components-detail-section-link text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
              View all from {creatorName} {"->"}
            </Link>
          </div>
          <div className="components-detail-related-grid grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {moreFromCreator.map((entry) => (
              <ComponentRelatedCard key={`more-${entry.slug}`} entry={entry} />
            ))}
          </div>
        </section>
      ) : null}

      {relatedComponents.length ? (
        <section className="components-detail-related space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="components-detail-section-title text-2xl font-semibold tracking-tight text-foreground">
              Related Components
            </h2>
            <Link
              href="/components"
              className="components-detail-section-link text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
              Browse all components →
            </Link>
          </div>
          <div className="components-detail-related-grid grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {relatedComponents.map((entry) => (
              <ComponentRelatedCard key={`related-${entry.slug}`} entry={entry} />
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}

function ComponentRelatedCard({ entry }: { entry: ComponentSummary }) {
  const author = entry.author?.trim() || "Unknown";
  const initial = author.slice(0, 1).toUpperCase();
  const creatorHref = entry.createdBy
    ? `/profile/${encodeURIComponent(entry.createdBy)}`
    : null;
  const thumbSrc = `/api/components/${encodeURIComponent(entry.slug)}/thumb`;

  return (
    <article className="components-detail-related-card micro group relative block overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition duration-300 hover:-translate-y-0.5 hover:shadow-md">
      <Link
        href={`/components/${encodeURIComponent(entry.slug)}`}
        className="absolute inset-0 z-0"
        aria-label={`Open ${entry.title}`}
      />
      <div className="components-detail-related-card__media relative z-10 aspect-[16/10] bg-muted pointer-events-none">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbSrc}
          alt={`${entry.title} thumbnail`}
          loading="lazy"
          className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.03]"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/35 via-black/0 to-black/0 opacity-0 transition duration-300 group-hover:opacity-100"
        />
      </div>
      <div className="components-detail-related-card__body relative z-10 space-y-1 p-4 pointer-events-none">
        <div className="line-clamp-1 text-sm font-semibold tracking-tight text-foreground">{entry.title}</div>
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
          <EngagementMetrics
            views={entry.viewsCount}
            remixes={entry.remixesCount}
            tone="default"
          />
        </div>
      </div>
    </article>
  );
}

function InfoStat({ label, value, icon }: { label: string; value: string; icon?: ReactNode }) {
  return (
    <div className="components-detail-stat rounded-xl border border-border bg-background px-3 py-2">
      <p className="inline-flex items-center gap-1.5 text-[11px] text-muted-foreground">
        {icon}
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

const formatCreatedDate = (value: string) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
};

function formatMetricNumber(value?: number) {
  if (typeof value !== "number" || Number.isNaN(value) || value < 0) return "0";
  return value.toLocaleString();
}

function formatCompactMetric(value?: number) {
  if (typeof value !== "number" || Number.isNaN(value) || value < 0) return "0";
  return new Intl.NumberFormat("en-US", {
    notation: "compact",
    maximumFractionDigits: 1,
  }).format(value);
}

function hasPositiveMetric(value?: number) {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}


