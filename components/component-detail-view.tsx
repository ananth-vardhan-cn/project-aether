"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import type { ComponentDetail, ComponentSummary } from "@/lib/components-types";
import { useAuth } from "@/aether/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";

type ComponentDetailViewProps = {
  item: ComponentDetail;
  moreFromCreator?: ComponentSummary[];
  relatedComponents?: ComponentSummary[];
};

export function ComponentDetailView({
  item,
  moreFromCreator = [],
  relatedComponents = [],
}: ComponentDetailViewProps) {
  const { session } = useAuth();
  const [activePane, setActivePane] = useState<"code" | "preview">("preview");
  const [code, setCode] = useState<string>(item.code || "");
  const [codeLoading, setCodeLoading] = useState(false);
  const [codeLocked, setCodeLocked] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);
  const [actionLoading, setActionLoading] = useState(false);
  const selectedFile = `${item.slug}.html`;

  const fetchCode = async (signal?: AbortSignal): Promise<string | null> => {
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
  };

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
  }, [activePane, code, codeLocked, item.slug, session?.access_token]);

  const previewSrc = useMemo(
    () => `/api/components/${encodeURIComponent(item.slug)}/preview?stage=dark`,
    [item.slug]
  );

  const creatorName = item.author?.trim() || "Component creator";
  const creatorInitial = creatorName.slice(0, 1).toUpperCase();
  const aboutText =
    item.description?.trim() ||
    `${item.title} component built for ${item.category} layouts with reusable, production-ready structure.`;
  const tags = item.tags?.length ? item.tags : [item.category];

  const created = formatCreatedDate(item.createdAt);
  const updated = formatCreatedDate(item.updatedAt);
  const creatorQueryHref = `/components?q=${encodeURIComponent(creatorName)}`;
  const categoryBrowseHref = `/components?category=${encodeURIComponent(item.category)}`;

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

  return (
    <div className="space-y-8">
      <section className="rounded-2xl border border-white/5 bg-card/60 p-5 md:p-6">
        <p className="text-xs font-medium text-muted-foreground">
          <Link href="/components" className="hover:text-foreground">
            Components
          </Link>
          <span className="mx-1 opacity-60">&gt;</span> {toLabel(item.category)}
        </p>
        <div className="mt-3">
          <h1 className="max-w-4xl text-3xl font-semibold leading-tight text-foreground md:text-5xl">
            {item.title}
          </h1>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-2.5 py-1">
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
                <span className="font-medium text-foreground">{creatorName}</span>
              </div>
              <span className="opacity-50">•</span>
              <span>{formatCompactMetric(item.viewsCount)} views</span>
              {item.premium ? (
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
                value={activePane}
                onValueChange={setActivePane}
                options={[
                  { value: "preview", label: "Preview" },
                  { value: "code", label: "Code" },
                ]}
              />
              <button
                type="button"
                onClick={() => void handlePrimaryAction()}
                disabled={actionLoading}
                className="inline-flex h-10 items-center justify-center rounded-full bg-foreground px-4 text-sm font-medium text-background transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {item.premium ? "Upgrade to Pro" : actionLoading ? "Copying..." : "Copy Code"}
              </button>
            </div>
          </div>
        </div>
      </section>

      <div className="space-y-4">
        <div className="rounded-2xl border border-border bg-card p-4">
        {activePane === "preview" ? (
          <div className="overflow-hidden rounded-xl border border-border bg-[#0c1216]">
            <iframe
              title={`${item.title} preview`}
              src={previewSrc}
              sandbox="allow-scripts allow-forms allow-modals"
              className="h-[520px] w-full border-0"
            />
          </div>
        ) : codeLocked ? (
          <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-6 text-center">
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
          <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-sm text-muted-foreground">
            Loading code...
          </div>
        ) : codeError ? (
          <div className="flex min-h-[520px] items-center justify-center rounded-xl border border-dashed border-border bg-muted p-4 text-center text-sm text-muted-foreground">
            {codeError}
          </div>
        ) : (
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="grid min-h-[520px] grid-cols-1 md:grid-cols-[260px_minmax(0,1fr)]">
              <div className="border-b border-border bg-card p-3 md:border-b-0 md:border-r">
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
              <div className="min-h-[520px] overflow-auto bg-[#0c1216] p-4">
                <p className="text-xs font-medium text-white/60">{selectedFile}</p>
                <pre className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-white/80">
                  {code}
                </pre>
              </div>
            </div>
          </div>
        )}
        </div>
      </div>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1.6fr)_340px]">
        <article className="rounded-2xl border border-border bg-card p-5">
          <h2 className="text-lg font-semibold text-foreground">About</h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{aboutText}</p>
          {item.premium ? (
            <div className="mt-4 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-200">
              This is a Pro component. Upgrade to unlock the source code and remix tools.
            </div>
          ) : null}
          <div className="mt-5 border-t border-border pt-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <InfoStat label="Created" value={created} />
              <InfoStat label="Updated" value={updated} />
              <InfoStat label="Views" value={formatMetricNumber(item.viewsCount)} />
            </div>
          </div>
        </article>

        <aside className="space-y-4">
          <div className="rounded-2xl border border-border bg-card p-4">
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
                <p className="text-sm font-medium text-foreground">{creatorName}</p>
                {item.createdBy ? (
                  <Link
                    href={`/profile/${encodeURIComponent(item.createdBy)}`}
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

          <div className="rounded-2xl border border-border bg-card p-4">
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
        </aside>
      </section>

      {moreFromCreator.length ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">
              More from {creatorName}
            </h2>
            <Link
              href={creatorQueryHref}
              className="text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
              View all from {creatorName} →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
            {moreFromCreator.map((entry) => (
              <ComponentRelatedCard key={`more-${entry.slug}`} entry={entry} />
            ))}
          </div>
        </section>
      ) : null}

      {relatedComponents.length ? (
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-2xl font-semibold tracking-tight text-foreground">
              Related Components
            </h2>
            <Link
              href={categoryBrowseHref}
              className="text-sm font-medium text-muted-foreground transition hover:text-foreground"
            >
              Browse all {toLabel(item.category).toLowerCase()} components →
            </Link>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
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
  const thumbSrc = `/api/components/${encodeURIComponent(entry.slug)}/thumb`;

  return (
    <Link
      href={`/components/${encodeURIComponent(entry.slug)}`}
      className="group block overflow-hidden rounded-2xl border border-border bg-card transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="relative aspect-[16/10] bg-muted">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={thumbSrc}
          alt={`${entry.title} thumbnail`}
          loading="lazy"
          className="h-full w-full object-cover"
        />
      </div>
      <div className="space-y-1 px-3 py-2">
        <div className="line-clamp-1 text-xs font-semibold text-foreground">{entry.title}</div>
        <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <div className="flex min-w-0 items-center gap-1.5">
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
          </div>
          <span>{formatCompactMetric(entry.viewsCount)} views</span>
        </div>
      </div>
    </Link>
  );
}

function InfoStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border bg-background px-3 py-2">
      <p className="text-[11px] text-muted-foreground">{label}</p>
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

function toLabel(value: string) {
  const normalized = String(value || "").trim();
  if (!normalized) return "Other";
  return normalized.charAt(0).toUpperCase() + normalized.slice(1);
}

