"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { ComponentCategory, ComponentDetail, ComponentSummary } from "@/lib/components-types";
import { useAuth } from "@/aether/hooks/useAuth";
import { Icons } from "@/aether/components/ui/Icons";
import { Button } from "@/components/ui/button";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Textarea } from "@/components/ui/textarea";

type ComponentsBrowserProps = {
  initialItems: ComponentSummary[];
  initialHasMore?: boolean;
};

const CATEGORIES: Array<{ key: ComponentCategory | "all"; label: string }> = [
  { key: "all", label: "All" },
  { key: "hero", label: "Hero" },
  { key: "section", label: "Section" },
  { key: "button", label: "Button" },
  { key: "card", label: "Card" },
  { key: "background", label: "Background" },
  { key: "header", label: "Header" },
  { key: "footer", label: "Footer" },
  { key: "form", label: "Form" },
  { key: "pricing", label: "Pricing" },
  { key: "testimonial", label: "Testimonial" },
  { key: "other", label: "Other" },
];

const PAGE_SIZE = 30;
type SortKey = "latest" | "views" | "downloads";
type TimeKey = "all" | "trending" | "week" | "month" | "year";
const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "latest", label: "Latest" },
  { value: "views", label: "Most viewed" },
  { value: "downloads", label: "Most downloaded" },
];
const TIME_OPTIONS: Array<{ value: TimeKey; label: string }> = [
  { value: "all", label: "All time" },
  { value: "trending", label: "24 hours" },
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
];
const TEMPLATE_ACCENTS = [
  "bg-gradient-to-br from-[#2f20ff] via-[#3d27e8] to-[#1a1338]",
  "bg-gradient-to-br from-[#2a1792] via-[#3421ab] to-[#17153d]",
  "bg-gradient-to-br from-[#dce78f] via-[#cce46f] to-[#9eb94a]",
  "bg-gradient-to-br from-[#1d2e57] via-[#24417a] to-[#19273f]",
];

export function ComponentsBrowser({ initialItems, initialHasMore }: ComponentsBrowserProps) {
  const { user, session } = useAuth();
  const [items, setItems] = useState<ComponentSummary[]>(initialItems);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<ComponentCategory | "all">("all");
  const [sort, setSort] = useState<SortKey>("latest");
  const [time, setTime] = useState<TimeKey>("all");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(Boolean(initialHasMore));
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [useFramerStyleCards, setUseFramerStyleCards] = useState(true);
  const [useAccentFrame, setUseAccentFrame] = useState(false);

  const [publishOpen, setPublishOpen] = useState(false);
  const [publishTitle, setPublishTitle] = useState("");
  const [publishDescription, setPublishDescription] = useState("");
  const [publishCategory, setPublishCategory] = useState<ComponentCategory>("section");
  const [publishTags, setPublishTags] = useState("");
  const [publishCode, setPublishCode] = useState("");
  const [publishThumbnail, setPublishThumbnail] = useState<File | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  const fetchPage = useCallback(async (nextPage: number, append: boolean) => {
    const params = new URLSearchParams();
    params.set("page", String(nextPage));
    params.set("limit", String(PAGE_SIZE));
    params.set("sort", sort);
    params.set("time", time);
    if (category !== "all") params.set("category", category);
    if (query.trim()) params.set("q", query.trim());

    if (append) setIsLoadingMore(true);
    else setIsLoading(true);

    try {
      const res = await fetch(`/api/components?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json().catch(() => null)) as null | {
        items?: ComponentSummary[];
        hasMore?: boolean;
      };
      const nextItems = body?.items || [];
      setItems((prev) => (append ? [...prev, ...nextItems] : nextItems));
      setHasMore(Boolean(body?.hasMore));
      setPage(nextPage);
    } finally {
      if (append) setIsLoadingMore(false);
      else setIsLoading(false);
    }
  }, [category, query, sort, time]);

  useEffect(() => {
    const handle = setTimeout(() => {
      fetchPage(1, false).catch(() => {});
    }, 250);
    return () => clearTimeout(handle);
  }, [fetchPage]);

  const openPublish = () => {
    setPublishError(null);
    setPublishOpen(true);
  };

  const handlePublish = async () => {
    setPublishError(null);
    if (!user) {
      setPublishError("Sign in to publish components.");
      return;
    }
    if (!publishTitle.trim()) {
      setPublishError("Title is required.");
      return;
    }
    if (!publishCode.trim()) {
      setPublishError("Code is required.");
      return;
    }
    if (!publishThumbnail) {
      setPublishError("Thumbnail image is required.");
      return;
    }

    setPublishing(true);
    try {
      const form = new FormData();
      form.set("title", publishTitle.trim());
      form.set("description", publishDescription.trim());
      form.set("category", publishCategory);
      form.set("tags", publishTags);
      form.set("code", publishCode);
      form.set("thumbnail", publishThumbnail);

      const res = await fetch("/api/components", {
        method: "POST",
        body: form,
        headers: session?.access_token
          ? { Authorization: `Bearer ${session.access_token}` }
          : undefined,
      });

      const body = (await res.json().catch(() => null)) as null | { error?: string; item?: ComponentDetail };
      if (!res.ok) throw new Error(body?.error || "Publish failed.");

      setPublishOpen(false);
      setPublishTitle("");
      setPublishDescription("");
      setPublishTags("");
      setPublishCode("");
      setPublishThumbnail(null);
      setPublishing(false);
      await fetchPage(1, false);
    } catch (err: unknown) {
      setPublishError(err instanceof Error ? err.message : "Publish failed.");
      setPublishing(false);
    }
  };

  return (
    <div className="space-y-6">
      <header className="space-y-3">
        <div className="space-y-2">
          <p className="text-muted-foreground text-sm font-medium">Components</p>
          <h1 className="text-foreground text-3xl font-semibold">Browse UI components.</h1>
          <p className="text-muted-foreground max-w-2xl text-sm">
            Copy/paste ready snippets. Previews run inside a sandboxed iframe.
          </p>
        </div>
      </header>

      <div className="space-y-3">
        <div className="bg-card rounded-xl border p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search components..."
              containerClassName="min-w-[200px] flex-[1_1_320px]"
            />
            <DropdownSelect
              value={sort}
              onChange={setSort}
              options={SORT_OPTIONS}
              menuLabel="Sort"
              triggerClassName="h-10 min-w-[170px]"
            />
            <DropdownSelect
              value={time}
              onChange={setTime}
              options={TIME_OPTIONS}
              menuLabel="Timeframe"
              triggerClassName="h-10 min-w-[170px]"
            />
            <Button
              type="button"
              onClick={openPublish}
              disabled={!user}
              variant={user ? "default" : "outline"}
              title={user ? "Publish a component" : "Sign in to publish components"}
            >
              Publish
            </Button>
            <div className="ml-auto flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1 rounded-lg border border-border/80 bg-background p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={useFramerStyleCards ? "default" : "ghost"}
                  onClick={() => setUseFramerStyleCards(true)}
                  aria-pressed={useFramerStyleCards}
                >
                  New style
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={useFramerStyleCards ? "ghost" : "default"}
                  onClick={() => setUseFramerStyleCards(false)}
                  aria-pressed={!useFramerStyleCards}
                >
                  Old style
                </Button>
              </div>
              <div className="flex items-center gap-1 rounded-lg border border-border/80 bg-background p-1">
                <Button
                  type="button"
                  size="sm"
                  variant={!useAccentFrame ? "default" : "ghost"}
                  onClick={() => setUseAccentFrame(false)}
                  disabled={!useFramerStyleCards}
                  aria-pressed={!useAccentFrame}
                >
                  Clean image
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={useAccentFrame ? "default" : "ghost"}
                  onClick={() => setUseAccentFrame(true)}
                  disabled={!useFramerStyleCards}
                  aria-pressed={useAccentFrame}
                >
                  Accent frame
                </Button>
              </div>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {CATEGORIES.map((opt) => (
            <button
              key={opt.key}
              type="button"
              onClick={() => setCategory(opt.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
                category === opt.key
                  ? "border-ring bg-card text-foreground"
                  : "border-border bg-muted text-muted-foreground hover:bg-accent hover:text-accent-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-4">
        {items.map((entry) => (
          <ComponentCard
            key={entry.slug}
            entry={entry}
            useFramerStyleCards={useFramerStyleCards}
            useAccentFrame={useAccentFrame}
          />
        ))}
      </div>

      {!items.length ? (
        <div className="bg-card text-muted-foreground rounded-xl border p-8 text-sm">
          No components found.
        </div>
      ) : null}

      {hasMore ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
            onClick={() => fetchPage(page + 1, true)}
            disabled={isLoading || isLoadingMore}
          >
            {isLoadingMore ? "Loading..." : "Load more"}
          </Button>
        </div>
      ) : null}

      {publishOpen ? (
        <div className="fixed inset-0 z-[200]">
          <button
            type="button"
            className="absolute inset-0 bg-black/55 backdrop-blur-sm"
            onClick={() => (publishing ? null : setPublishOpen(false))}
          />
          <div className="absolute left-1/2 top-20 w-[min(720px,calc(100vw-2rem))] -translate-x-1/2 rounded-3xl border border-border bg-card text-foreground shadow-[0_18px_60px_rgba(0,0,0,0.25)] overflow-hidden">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <div className="text-sm font-semibold text-foreground">Publish component</div>
              <button
                type="button"
                onClick={() => (publishing ? null : setPublishOpen(false))}
                className="rounded-full border border-border bg-muted px-3 py-1.5 text-xs font-semibold text-muted-foreground hover:bg-muted/80"
              >
                Close
              </button>
            </div>
            <div className="p-5 space-y-4">
              {publishError ? (
                <div className="rounded-2xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
                  {publishError}
                </div>
              ) : null}
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <div className="text-xs font-semibold text-muted-foreground">Title</div>
                  <Input
                    value={publishTitle}
                    onChange={(e) => setPublishTitle(e.target.value)}
                    className="h-10 rounded-2xl bg-background"
                  />
                </label>
                <label className="space-y-1">
                  <div className="text-xs font-semibold text-muted-foreground">Category</div>
                  <select
                    value={publishCategory}
                    onChange={(e) => setPublishCategory(e.target.value as ComponentCategory)}
                    className="h-10 w-full rounded-2xl border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-ring/50 focus-visible:ring-[3px]"
                  >
                    {CATEGORIES.filter((c) => c.key !== "all").map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="space-y-1">
                <div className="text-xs font-semibold text-muted-foreground">Description (optional)</div>
                <Input
                  value={publishDescription}
                  onChange={(e) => setPublishDescription(e.target.value)}
                  className="h-10 rounded-2xl bg-background"
                />
              </label>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="space-y-1">
                  <div className="text-xs font-semibold text-muted-foreground">Tags (comma-separated, optional)</div>
                  <Input
                    value={publishTags}
                    onChange={(e) => setPublishTags(e.target.value)}
                    className="h-10 rounded-2xl bg-background"
                  />
                </label>
              </div>
              <label className="space-y-1">
                <div className="text-xs font-semibold text-muted-foreground">Component code (HTML snippet)</div>
                <Textarea
                  value={publishCode}
                  onChange={(e) => setPublishCode(e.target.value)}
                  rows={10}
                  className="rounded-2xl bg-background font-mono text-xs"
                />
              </label>
              <label className="space-y-1">
                <div className="text-xs font-semibold text-muted-foreground">Thumbnail image</div>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(e) => setPublishThumbnail(e.target.files?.[0] || null)}
                  className="block w-full rounded-2xl border border-input bg-background px-3 py-2 text-xs text-muted-foreground file:mr-3 file:rounded-full file:border-0 file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-semibold file:text-foreground hover:file:bg-muted/80"
                />
                <div className="text-[11px] text-muted-foreground">
                  Used for cards in Components + Studio Assets (for background components).
                </div>
              </label>
              <div className="flex items-center justify-end gap-2">
                <Button
                  type="button"
                  onClick={() => setPublishOpen(false)}
                  disabled={publishing}
                  variant="outline"
                  className="rounded-full"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={handlePublish}
                  disabled={publishing}
                  className="rounded-full"
                >
                  {publishing ? "Publishing..." : "Publish"}
                </Button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function ComponentCard({
  entry,
  useFramerStyleCards,
  useAccentFrame,
}: {
  entry: ComponentSummary;
  useFramerStyleCards: boolean;
  useAccentFrame: boolean;
}) {
  const [thumbOk, setThumbOk] = useState(true);
  const author = entry.author?.trim() || "Unknown";
  const initial = author.slice(0, 1).toUpperCase();
  const thumbSrc = `/api/components/${encodeURIComponent(entry.slug)}/thumb`;
  const accent =
    TEMPLATE_ACCENTS[
      Array.from(entry.slug).reduce((sum, char) => sum + char.charCodeAt(0), 0) %
        TEMPLATE_ACCENTS.length
    ];

  const formatPrice = (priceCents: number) =>
    new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(priceCents / 100);
  const priceLabel = entry.premium
    ? "PRO"
    : entry.priceCents != null
      ? formatPrice(entry.priceCents)
      : "Free";

  if (!useFramerStyleCards) {
    return (
      <Link
        href={`/components/${encodeURIComponent(entry.slug)}`}
        className="group block cursor-pointer overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60"
      >
        <div className="relative aspect-[16/10] bg-muted">
          {thumbOk ? (
            <img
              src={thumbSrc}
              alt={`${entry.title} thumbnail`}
              loading="lazy"
              className="absolute inset-0 h-full w-full object-cover"
              onError={() => {
                setThumbOk(false);
              }}
            />
          ) : (
            <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
              No thumbnail
            </div>
          )}
        </div>

        <div className="space-y-2 px-4 py-3">
          <div className="flex items-start justify-between gap-3">
            <h2 className="min-w-0 line-clamp-1 text-sm font-semibold leading-5">
              {entry.title}
            </h2>
            <div className="shrink-0">
              {entry.premium ? (
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                  PRO
                </span>
              ) : entry.priceCents != null ? (
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
                  {formatPrice(entry.priceCents)}
                </span>
              ) : null}
            </div>
          </div>

          <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
            <div className="flex min-w-0 items-center gap-2">
              {entry.authorAvatarUrl ? (
                <img
                  src={entry.authorAvatarUrl}
                  alt={author}
                  className="h-6 w-6 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                  loading="lazy"
                />
              ) : (
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-muted text-[11px] font-semibold text-foreground">
                  {initial}
                </span>
              )}
              <span className="truncate">{author}</span>
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
                <Icons.Refresh className="size-3.5 opacity-70" />
                Remix
              </span>
              <span className="opacity-40">&middot;</span>
              <EngagementMetrics
                views={entry.viewsCount}
                downloads={
                  typeof entry.downloadsCount === "number" && entry.downloadsCount > 0
                    ? entry.downloadsCount
                    : undefined
                }
                tone="default"
              />
            </div>
          </div>
        </div>
      </Link>
    );
  }

  return (
    <Link
      href={`/components/${encodeURIComponent(entry.slug)}`}
      className="group block cursor-pointer space-y-3 focus-visible:outline-none"
    >
      {useAccentFrame ? (
        <div
          className={`relative aspect-[16/10] overflow-hidden rounded-2xl p-4 shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg ${accent}`}
        >
          <div className="absolute inset-x-4 bottom-0 top-4 overflow-hidden rounded-t-xl border border-black/20 bg-black/70 shadow-2xl">
            {thumbOk ? (
              <img
                src={thumbSrc}
                alt={`${entry.title} thumbnail`}
                loading="lazy"
                className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
                onError={() => {
                  setThumbOk(false);
                }}
              />
            ) : (
              <div className="grid h-full w-full place-items-center px-4 text-center text-sm font-medium text-white/70">
                No thumbnail
              </div>
            )}
          </div>
        </div>
      ) : (
        <div className="relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
          {thumbOk ? (
            <img
              src={thumbSrc}
              alt={`${entry.title} thumbnail`}
              loading="lazy"
              className="h-full w-full object-cover object-top transition duration-300 group-hover:scale-[1.02]"
              onError={() => {
                setThumbOk(false);
              }}
            />
          ) : (
            <div className="grid h-full w-full place-items-center px-4 text-center text-sm font-medium text-muted-foreground">
              No thumbnail
            </div>
          )}
        </div>
      )}

      <div className="space-y-2 px-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">
            {entry.title}
          </h2>
          <span className="inline-flex shrink-0 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-black shadow-sm">
            {priceLabel}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="text-muted-foreground">by</span>
            {entry.authorAvatarUrl ? (
              <img
                src={entry.authorAvatarUrl}
                alt={author}
                className="h-5 w-5 rounded-full object-cover"
                referrerPolicy="no-referrer"
                loading="lazy"
              />
            ) : (
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                {initial}
              </span>
            )}
            <span className="truncate text-sm font-normal text-muted-foreground">{author}</span>
          </div>

          <div className="flex items-center gap-2">
            <span className="inline-flex items-center gap-1 text-[10px] font-medium text-muted-foreground">
              <Icons.Refresh className="size-3.5 opacity-70" />
              Remix
            </span>
            <span className="opacity-40">·</span>
            <EngagementMetrics
              views={entry.viewsCount}
              downloads={
                typeof entry.downloadsCount === "number" && entry.downloadsCount > 0
                  ? entry.downloadsCount
                  : undefined
              }
              tone="default"
              showZero
            />
          </div>
        </div>
      </div>
    </Link>
  );
}
