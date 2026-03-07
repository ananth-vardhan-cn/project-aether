"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { Loader2, Monitor, Smartphone, Sparkles, Tablet, Upload, X } from "lucide-react";
import type { ComponentDetail, ComponentSummary } from "@/lib/components-types";
import { buildComponentSrcDoc } from "@/lib/componentPreview";
import { invalidateClientQueryCacheByPrefix, loadWithClientQueryCache } from "@/lib/client-query-cache";
import { timeToNextPaint, withPerfSpan } from "@/aether/lib/perf";
import { useAuth } from "@/aether/hooks/useAuth";
import { BROWSER_SORT_OPTIONS, BROWSER_TIME_OPTIONS } from "@/components/browser-shared";
import { BrowseCardSkeleton } from "@/components/ui/browse-card-skeleton";
import { Button } from "@/components/ui/button";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { ImageWithSkeleton } from "@/components/ui/image-with-skeleton";
import { Skeleton } from "@/components/ui/skeleton";

type ComponentsBrowserProps = {
  initialItems: ComponentSummary[];
  initialHasMore?: boolean;
  initialQuery?: string;
};

const PAGE_SIZE = 30;
const COMPONENTS_QUERY_CACHE_PREFIX = "components:list:";
type SortKey = (typeof BROWSER_SORT_OPTIONS)[number]["value"];
type TimeKey = (typeof BROWSER_TIME_OPTIONS)[number]["value"];
const COMPONENTS_GRID_GAP_PX = 12; // gap-3

export function ComponentsBrowser({
  initialItems,
  initialHasMore,
  initialQuery = "",
}: ComponentsBrowserProps) {
  const { user, session } = useAuth();
  const [items, setItems] = useState<ComponentSummary[]>(initialItems);
  const [query, setQuery] = useState(initialQuery);
  const [sort, setSort] = useState<SortKey>("latest");
  const [time, setTime] = useState<TimeKey>("all");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(Boolean(initialHasMore));
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [columnCount, setColumnCount] = useState(1);
  const gridRootRef = useRef<HTMLDivElement | null>(null);
  const autoLoadSentinelRef = useRef<HTMLDivElement | null>(null);
  const hasUserScrolledRef = useRef(false);
  const autoLoadRequestedPageRef = useRef<number | null>(null);

  const [publishOpen, setPublishOpen] = useState(false);
  const [publishTitle, setPublishTitle] = useState("");
  const [publishDescription, setPublishDescription] = useState("");
  const [publishTagInput, setPublishTagInput] = useState("");
  const [publishTagList, setPublishTagList] = useState<string[]>([]);
  const [publishCode, setPublishCode] = useState("");
  const [publishPreviewViewport, setPublishPreviewViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [publishPreviewTheme, setPublishPreviewTheme] = useState<"white" | "black">("black");
  const [publishRemixName, setPublishRemixName] = useState("");
  const [publishRemixUrl, setPublishRemixUrl] = useState("");
  const [publishThumbnail, setPublishThumbnail] = useState<File | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const publishThumbnailRef = useRef<HTMLInputElement | null>(null);
  const fetchRequestIdRef = useRef(0);
  const mediaReadyCache = useMemo(() => new Set<string>(), []);

  useEffect(() => {
    setMounted(true);
    const onScroll = () => {
      hasUserScrolledRef.current = true;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
    };
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const computeColumns = () => {
      if (window.matchMedia("(min-width: 1280px)").matches) return 4; // xl
      if (window.matchMedia("(min-width: 1024px)").matches) return 3; // lg
      if (window.matchMedia("(min-width: 640px)").matches) return 2; // sm
      return 1;
    };
    const update = () => setColumnCount(computeColumns());
    update();

    const queries = [
      window.matchMedia("(min-width: 640px)"),
      window.matchMedia("(min-width: 1024px)"),
      window.matchMedia("(min-width: 1280px)"),
    ];
    for (const q of queries) {
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      q.addEventListener?.("change", update as any);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      q.addListener?.(update as any);
    }
    return () => {
      for (const q of queries) {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        q.removeEventListener?.("change", update as any);
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        q.removeListener?.(update as any);
      }
    };
  }, [mounted]);

  const buildQueryString = useCallback((nextPage: number) => {
    const params = new URLSearchParams();
    params.set("page", String(nextPage));
    params.set("limit", String(PAGE_SIZE));
    params.set("sort", sort);
    params.set("time", time);
    if (query.trim()) params.set("q", query.trim());
    return params.toString();
  }, [query, sort, time]);

  const fetchPage = useCallback(async (nextPage: number, append: boolean) => {
    const requestId = fetchRequestIdRef.current + 1;
    fetchRequestIdRef.current = requestId;

    if (append) setIsLoadingMore(true);
    else {
      setIsLoading(true);
      setIsLoadingMore(false);
    }

    try {
      const queryString = buildQueryString(nextPage);
      const body = await withPerfSpan(
        "components:list_fetch",
        () =>
          loadWithClientQueryCache<{
            ok: boolean;
            items?: ComponentSummary[];
            hasMore?: boolean;
          }>({
            key: `${COMPONENTS_QUERY_CACHE_PREFIX}${queryString}`,
            ttlMs: append ? 12_000 : 20_000,
            shouldCacheValue: (value) => value.ok,
            loader: async () => {
              const res = await fetch(`/api/components?${queryString}`, { cache: "no-store" });
              if (!res.ok) {
                return { ok: false };
              }
              const payload = (await res.json().catch(() => null)) as null | {
                items?: ComponentSummary[];
                hasMore?: boolean;
              };
              return {
                ok: true,
                items: payload?.items || [],
                hasMore: Boolean(payload?.hasMore),
              };
            },
          }),
        { append, page: nextPage, sort, time, queryLength: query.trim().length }
      );
      if (!body.ok) return;
      if (requestId !== fetchRequestIdRef.current) return;
      const nextItems = body.items || [];
      setItems((prev) => (append ? [...prev, ...nextItems] : nextItems));
      setHasMore(Boolean(body.hasMore));
      setPage(nextPage);
      timeToNextPaint("components:list_paint", {
        append,
        page: nextPage,
        renderedCount: nextItems.length,
      }, 2);

      if (!append && body.hasMore) {
        const prefetchQueryString = buildQueryString(nextPage + 1);
        void loadWithClientQueryCache({
          key: `${COMPONENTS_QUERY_CACHE_PREFIX}${prefetchQueryString}`,
          ttlMs: 12_000,
          loader: async () => {
            const res = await fetch(`/api/components?${prefetchQueryString}`, { cache: "no-store" });
            if (!res.ok) {
              return { ok: false };
            }
            const payload = (await res.json().catch(() => null)) as null | {
              items?: ComponentSummary[];
              hasMore?: boolean;
            };
            return {
              ok: true,
              items: payload?.items || [],
              hasMore: Boolean(payload?.hasMore),
            };
          },
          shouldCacheValue: (value) => value.ok,
        });
      }
    } finally {
      if (requestId !== fetchRequestIdRef.current) return;
      if (append) setIsLoadingMore(false);
      else setIsLoading(false);
    }
  }, [buildQueryString, query, sort, time]);

  useEffect(() => {
    const handle = setTimeout(() => {
      fetchPage(1, false).catch(() => {});
    }, 250);
    return () => clearTimeout(handle);
  }, [fetchPage]);

  const openPublish = () => {
    if (!user) {
      setPublishError("Sign in to publish components.");
      return;
    }
    setPublishError(null);
    setPublishOpen(true);
  };

  const addPublishTag = () => {
    const next = publishTagInput.trim().replace(/\s+/g, "-");
    if (!next) return;
    if (publishTagList.some((tag) => tag.toLowerCase() === next.toLowerCase())) {
      setPublishTagInput("");
      return;
    }
    setPublishTagList((prev) => [...prev, next]);
    setPublishTagInput("");
  };

  const removePublishTag = (tag: string) => {
    setPublishTagList((prev) => prev.filter((entry) => entry !== tag));
  };

  const handleAutoFill = async () => {
    setPublishError(null);
    if (!user) {
      setPublishError("Sign in to auto-fill component metadata.");
      return;
    }
    if (!publishCode.trim()) {
      setPublishError("Paste component code first.");
      return;
    }

    setIsAutoFilling(true);
    try {
      const res = await fetch("/api/components/autofill", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token
            ? { Authorization: `Bearer ${session.access_token}` }
            : {}),
        },
        body: JSON.stringify({ code: publishCode }),
      });

      const body = (await res.json().catch(() => null)) as null | {
        title?: string;
        description?: string;
        tags?: string[];
        error?: string;
      };

      if (!res.ok) throw new Error(body?.error || "Auto-fill failed.");

      setPublishTitle(String(body?.title || "").trim());
      setPublishDescription(String(body?.description || "").trim());
      setPublishTagList(
        Array.isArray(body?.tags)
          ? body.tags
              .map((tag) => String(tag || "").trim())
              .filter(Boolean)
              .slice(0, 10)
          : []
      );
      setPublishTagInput("");
    } catch (err: unknown) {
      setPublishError(err instanceof Error ? err.message : "Auto-fill failed.");
    } finally {
      setIsAutoFilling(false);
    }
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
      form.set("tags", publishTagList.join(","));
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
      setPublishTagInput("");
      setPublishTagList([]);
      setPublishCode("");
      setPublishPreviewViewport("desktop");
      setPublishPreviewTheme("black");
      setPublishRemixName("");
      setPublishRemixUrl("");
      setPublishThumbnail(null);
      setPublishing(false);
      invalidateClientQueryCacheByPrefix(COMPONENTS_QUERY_CACHE_PREFIX);
      await fetchPage(1, false);
    } catch (err: unknown) {
      setPublishError(err instanceof Error ? err.message : "Publish failed.");
      setPublishing(false);
    }
  };

  const publishPreviewDoc = useMemo(
    () =>
      buildComponentSrcDoc({
        code: publishCode,
        stage: publishPreviewTheme === "black" ? "dark" : "light",
      }),
    [publishCode, publishPreviewTheme]
  );
  const renderedComponentCards = useMemo(
    () =>
      items.map((entry, index) => (
        <ComponentCard
          key={entry.slug}
          entry={entry}
          isAboveFold={index < 6}
          mediaReadyCache={mediaReadyCache}
        />
      )),
    [items, mediaReadyCache]
  );

  const scrollMargin =
    mounted && gridRootRef.current && typeof window !== "undefined"
      ? gridRootRef.current.getBoundingClientRect().top + window.scrollY
      : 0;
  const rowCount = Math.ceil(items.length / Math.max(1, columnCount));
  const rowVirtualizer = useWindowVirtualizer<HTMLDivElement>({
    count: mounted ? rowCount : 0,
    estimateSize: () => 390,
    overscan: 4,
    scrollMargin,
    getScrollElement: () => (typeof window === "undefined" ? null : window),
  });
  const virtualRows = mounted ? rowVirtualizer.getVirtualItems() : [];

  useEffect(() => {
    if (!mounted) return;
    autoLoadRequestedPageRef.current = null;
  }, [page, mounted]);

  useEffect(() => {
    if (!mounted) return;
    const sentinel = autoLoadSentinelRef.current;
    if (!sentinel) return;
    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry?.isIntersecting) return;
        if (!hasUserScrolledRef.current) return;
        if (!hasMore || isLoading || isLoadingMore) return;
        const nextPage = page + 1;
        if (autoLoadRequestedPageRef.current === nextPage) return;
        autoLoadRequestedPageRef.current = nextPage;
        fetchPage(nextPage, true).catch(() => {});
      },
      { root: null, rootMargin: "900px 0px", threshold: 0 }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [fetchPage, hasMore, isLoading, isLoadingMore, mounted, page]);

  return (
    <div className="components-browser space-y-6">
      <div className="space-y-3">
        <div className="components-browser__toolbar bg-card rounded-xl border p-4 shadow-sm">
          <div className="flex flex-wrap items-center gap-3">
            <SearchInput
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search components..."
              containerClassName="components-browser__search min-w-[200px] flex-[1_1_320px]"
            />
            <DropdownSelect
              value={sort}
              onChange={setSort}
              options={BROWSER_SORT_OPTIONS}
              menuLabel="Sort"
              triggerClassName="components-browser__select h-10 min-w-[170px]"
            />
            <DropdownSelect
              value={time}
              onChange={setTime}
              options={BROWSER_TIME_OPTIONS}
              menuLabel="Timeframe"
              triggerClassName="components-browser__select h-10 min-w-[170px]"
            />
            {user ? (
              <Button
                type="button"
                onClick={openPublish}
                className="components-browser__publish-btn"
              >
                Publish
              </Button>
            ) : null}
          </div>
        </div>
      </div>

      {isLoading && !items.length ? (
        <div className="components-browser__grid grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-4">
          {Array.from({ length: 12 }).map((_, idx) => (
            <BrowseCardSkeleton key={`components-skel-${idx}`} dense />
          ))}
        </div>
      ) : items.length ? (
        mounted ? (
          <div ref={gridRootRef}>
            <div
              className="relative w-full"
              style={{ height: rowVirtualizer.getTotalSize() }}
            >
              {virtualRows.map((virtualRow) => {
                const rowIndex = virtualRow.index;
                const startIndex = rowIndex * columnCount;
                const rowItems = items.slice(startIndex, startIndex + columnCount);
                return (
                  <div
                    key={virtualRow.key}
                    data-index={virtualRow.index}
                    ref={rowVirtualizer.measureElement}
                    className="absolute left-0 top-0 w-full"
                    style={{
                      transform: `translateY(${virtualRow.start - scrollMargin}px)`,
                      paddingBottom: `${COMPONENTS_GRID_GAP_PX}px`,
                    }}
                  >
                    <div
                      className="grid gap-3"
                      style={{
                        gridTemplateColumns: `repeat(${Math.max(1, columnCount)}, minmax(0, 1fr))`,
                      }}
                    >
                      {rowItems.map((entry, columnIndex) => {
                        const itemIndex = startIndex + columnIndex;
                        return (
                          <ComponentCard
                            key={entry.slug}
                            entry={entry}
                            isAboveFold={itemIndex < 6}
                            mediaReadyCache={mediaReadyCache}
                          />
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
            <div ref={autoLoadSentinelRef} className="h-px w-full" />
          </div>
        ) : (
          <div className="components-browser__grid grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-4">
            {renderedComponentCards}
          </div>
        )
      ) : null}

      {!items.length ? (
        <div className="components-browser__empty bg-card text-muted-foreground rounded-xl border p-8 text-sm">
          No components found.
        </div>
      ) : null}

      {hasMore ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            className="components-browser__load-more rounded-full"
            onClick={() => fetchPage(page + 1, true)}
            disabled={isLoading || isLoadingMore}
          >
            {isLoadingMore ? "Loading..." : "Load more"}
          </Button>
        </div>
      ) : null}

      {publishOpen ? (
        <div className="fixed inset-0 z-[220]">
          <button
            type="button"
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
            onClick={() => (publishing ? null : setPublishOpen(false))}
          />
          <div className="absolute left-1/2 top-1/2 h-[min(92vh,900px)] w-[min(96vw,1540px)] -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-3xl border border-border/80 bg-popover/95 text-foreground shadow-[0_28px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl">
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/80 px-5 py-4">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                  Components
                </p>
                <h3 className="mt-1 text-lg font-semibold text-foreground">Publish New Component</h3>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-full border border-border bg-muted/50 p-1">
                  {[
                    { key: "desktop", icon: Monitor },
                    { key: "tablet", icon: Tablet },
                    { key: "mobile", icon: Smartphone },
                  ].map((option) => {
                    const Icon = option.icon;
                    const active = publishPreviewViewport === option.key;
                    return (
                      <button
                        key={option.key}
                        type="button"
                        onClick={() =>
                          setPublishPreviewViewport(option.key as "desktop" | "tablet" | "mobile")
                        }
                        className={`inline-flex h-7 w-7 items-center justify-center rounded-full transition ${
                          active
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        <Icon size={12} />
                      </button>
                    );
                  })}
                </div>

                <div className="inline-flex items-center rounded-full border border-border bg-muted/50 p-1">
                  {(["white", "black"] as const).map((theme) => {
                    const active = publishPreviewTheme === theme;
                    return (
                      <button
                        key={theme}
                        type="button"
                        onClick={() => setPublishPreviewTheme(theme)}
                        className={`inline-flex h-7 items-center rounded-full px-3 text-xs font-medium transition ${
                          active
                            ? "bg-background text-foreground shadow-sm"
                            : "text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        {theme === "white" ? "White" : "Black"}
                      </button>
                    );
                  })}
                </div>

                <input
                  ref={publishThumbnailRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(event) => setPublishThumbnail(event.target.files?.[0] || null)}
                  className="hidden"
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => publishThumbnailRef.current?.click()}
                  className="h-8 rounded-full px-3 text-xs"
                >
                  <Upload size={12} />
                  {publishThumbnail ? "Change Preview" : "Upload Preview"}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => (publishing ? null : setPublishOpen(false))}
                  className="size-8 rounded-full"
                >
                  <X size={14} />
                </Button>
              </div>
            </div>

            <div className="grid h-[calc(100%-78px)] grid-rows-[minmax(0,1fr)_auto]">
              <div className="grid min-h-0 lg:grid-cols-2">
                <section className="min-h-0 overflow-hidden border-b border-border/70 bg-card lg:border-b-0 lg:border-r">
                  <div className="h-full">
                    <textarea
                      value={publishCode}
                      onChange={(event) => setPublishCode(event.target.value)}
                      placeholder="Paste your component code..."
                      className="h-full w-full resize-none border-0 bg-background px-4 py-3 font-mono text-[13px] leading-6 text-foreground outline-none placeholder:text-muted-foreground"
                    />
                  </div>
                </section>

                <section className="min-h-0 overflow-hidden bg-card">
                  <div className="h-full">
                    <PreviewCanvas
                      code={publishCode}
                      doc={publishPreviewDoc}
                      viewport={publishPreviewViewport}
                    />
                  </div>
                </section>
              </div>

              <div className="border-t border-border/80 bg-card/80 p-4">
                {publishError ? (
                  <div className="mb-3 rounded-xl border border-red-500/30 bg-red-500/10 px-3 py-2 text-xs text-red-200">
                    {publishError}
                  </div>
                ) : null}

                <div className="space-y-4">
                  <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <label className="space-y-1.5 xl:col-span-1">
                      <div className="flex h-6 items-center justify-between gap-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        <span>Title *</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => void handleAutoFill()}
                          disabled={isAutoFilling || publishing || !publishCode.trim()}
                          className="h-6 rounded-full px-2 text-[11px] text-muted-foreground hover:text-foreground whitespace-nowrap"
                        >
                          {isAutoFilling ? (
                            <>
                              <Loader2 className="size-3.5 animate-spin" />
                              Generating info...
                            </>
                          ) : (
                            <>
                              <Sparkles className="size-3.5" />
                              Auto-fill
                            </>
                          )}
                        </Button>
                      </div>
                      <Input
                        value={publishTitle}
                        onChange={(event) => setPublishTitle(event.target.value)}
                        placeholder="Component title..."
                        className="h-9 bg-background text-sm"
                      />
                    </label>
                    <label className="space-y-1.5 md:col-span-1 xl:col-span-2">
                      <div className="flex h-6 items-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Description
                      </div>
                      <Input
                        value={publishDescription}
                        onChange={(event) => setPublishDescription(event.target.value)}
                        placeholder="Component description..."
                        className="h-9 bg-background text-sm"
                      />
                    </label>
                  </div>

                  <div className="grid gap-4 xl:grid-cols-2">
                    <label className="space-y-1.5">
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Tags</div>
                      <div className="flex gap-2">
                        <Input
                          value={publishTagInput}
                          onChange={(event) => setPublishTagInput(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault();
                              addPublishTag();
                            }
                          }}
                          placeholder="Add tag..."
                          className="h-9 bg-background text-sm"
                        />
                        <Button
                          type="button"
                          onClick={addPublishTag}
                          variant="outline"
                          className="h-9 rounded-full px-3 text-xs"
                        >
                          Add
                        </Button>
                      </div>
                      {publishTagList.length ? (
                        <div className="flex flex-wrap gap-2 pt-2">
                          {publishTagList.map((tag) => (
                            <button
                              key={tag}
                              type="button"
                              onClick={() => removePublishTag(tag)}
                              className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2 py-0.5 text-[10px] font-medium text-foreground"
                            >
                              {tag}
                              <X size={10} />
                            </button>
                          ))}
                        </div>
                      ) : null}
                    </label>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="space-y-1.5">
                        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Remix Name (optional)
                        </div>
                        <Input
                          value={publishRemixName}
                          onChange={(event) => setPublishRemixName(event.target.value)}
                          placeholder="Original author..."
                          className="h-9 bg-background text-sm"
                        />
                      </label>
                      <label className="space-y-1.5">
                        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          Remix URL (optional)
                        </div>
                        <Input
                          value={publishRemixUrl}
                          onChange={(event) => setPublishRemixUrl(event.target.value)}
                          placeholder="https://..."
                          className="h-9 bg-background text-sm"
                        />
                      </label>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-border/60 pt-3">
                    <div className="text-xs text-muted-foreground">
                      {publishThumbnail ? (
                        <span>Preview image: {publishThumbnail.name}</span>
                      ) : (
                        <span className="text-amber-300">Upload a preview image before publishing.</span>
                      )}
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setPublishOpen(false)}
                        disabled={publishing}
                        className="h-9 rounded-full px-3.5 text-xs"
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        onClick={handlePublish}
                        disabled={publishing}
                        className="h-9 rounded-full px-3.5 text-xs"
                      >
                        {publishing ? "Creating..." : "Create Component"}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

const PreviewCanvas = memo(function PreviewCanvas({
  code,
  doc,
  viewport,
}: {
  code: string;
  doc: string;
  viewport: "desktop" | "tablet" | "mobile";
}) {
  const isDesktop = viewport === "desktop";
  const frameWidth =
    isDesktop
      ? "w-full"
      : viewport === "tablet"
      ? "w-[min(92%,860px)]"
      : "w-[min(72%,430px)]";

  return (
    <div className="relative h-full w-full min-h-0 bg-[#0c1216]">
      {code.trim() ? (
        <div className={isDesktop ? "h-full w-full" : "flex h-full w-full items-center justify-center p-4"}>
          <div className={`${isDesktop ? "h-full w-full" : `h-full max-h-full ${frameWidth}`} overflow-hidden bg-white`}>
            <iframe
              title="Component preview"
              srcDoc={doc}
              sandbox="allow-scripts allow-forms allow-modals"
              className="h-full w-full bg-white"
            />
          </div>
        </div>
      ) : (
        <div className="grid h-full w-full place-items-center p-4 text-center">
          <div className="space-y-2 text-muted-foreground">
            <Monitor className="mx-auto size-8 opacity-40" />
            <p className="text-sm">Enter component code to see preview</p>
          </div>
        </div>
      )}
    </div>
  );
});

PreviewCanvas.displayName = "PreviewCanvas";

const ComponentCard = memo(function ComponentCard({
  entry,
  isAboveFold,
  mediaReadyCache,
}: {
  entry: ComponentSummary;
  isAboveFold: boolean;
  mediaReadyCache: Set<string>;
}) {
  const router = useRouter();
  const [thumbOk, setThumbOk] = useState(true);
  const [cardReady, setCardReady] = useState(() => mediaReadyCache.has(entry.slug));
  const prefetchComponentTimerRef = useRef<number | null>(null);
  const prefetchCreatorTimerRef = useRef<number | null>(null);
  const author = entry.author?.trim() || "Unknown";
  const initial = author.slice(0, 1).toUpperCase();
  const thumbSrc = `/api/components/${encodeURIComponent(entry.slug)}/thumb`;
  const creatorHref = entry.createdBy ? `/profile/${encodeURIComponent(entry.createdBy)}` : null;

  useEffect(() => {
    return () => {
      if (prefetchComponentTimerRef.current) {
        window.clearTimeout(prefetchComponentTimerRef.current);
        prefetchComponentTimerRef.current = null;
      }
      if (prefetchCreatorTimerRef.current) {
        window.clearTimeout(prefetchCreatorTimerRef.current);
        prefetchCreatorTimerRef.current = null;
      }
    };
  }, []);

  const navigateToCreator = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!creatorHref) return;
    event.preventDefault();
    event.stopPropagation();
    router.push(creatorHref);
  };

  const prefetchComponentRoute = () => {
    router.prefetch(`/components/${encodeURIComponent(entry.slug)}`);
  };
  const schedulePrefetchComponentRoute = () => {
    if (prefetchComponentTimerRef.current) window.clearTimeout(prefetchComponentTimerRef.current);
    prefetchComponentTimerRef.current = window.setTimeout(() => {
      prefetchComponentRoute();
    }, 200);
  };
  const cancelPrefetchComponentRoute = () => {
    if (!prefetchComponentTimerRef.current) return;
    window.clearTimeout(prefetchComponentTimerRef.current);
    prefetchComponentTimerRef.current = null;
  };

  const prefetchCreatorRoute = () => {
    if (!creatorHref) return;
    router.prefetch(creatorHref);
  };
  const schedulePrefetchCreatorRoute = () => {
    if (!creatorHref) return;
    if (prefetchCreatorTimerRef.current) window.clearTimeout(prefetchCreatorTimerRef.current);
    prefetchCreatorTimerRef.current = window.setTimeout(() => {
      prefetchCreatorRoute();
    }, 200);
  };
  const cancelPrefetchCreatorRoute = () => {
    if (!prefetchCreatorTimerRef.current) return;
    window.clearTimeout(prefetchCreatorTimerRef.current);
    prefetchCreatorTimerRef.current = null;
  };

  return (
    <Link
      href={`/components/${encodeURIComponent(entry.slug)}`}
      onMouseEnter={schedulePrefetchComponentRoute}
      onMouseLeave={cancelPrefetchComponentRoute}
      onFocus={prefetchComponentRoute}
      className="components-card group block cursor-pointer space-y-3 focus-visible:outline-none"
    >
      <div className="components-card__media relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
        {thumbOk ? (
          <ImageWithSkeleton
            src={thumbSrc}
            alt={`${entry.title} thumbnail`}
            loading={isAboveFold ? "eager" : "lazy"}
            decoding="async"
            className="object-cover object-top transition duration-300 group-hover:scale-[1.02]"
            wrapperClassName="h-full w-full"
            onLoadStateChange={({ loaded, failed }) => {
              const ready = loaded || failed;
              if (ready) {
                mediaReadyCache.add(entry.slug);
                setCardReady(true);
              }
              if (failed) setThumbOk(false);
            }}
          />
        ) : (
          <div className="grid h-full w-full place-items-center px-4 text-center text-sm font-medium text-muted-foreground">
            No thumbnail
          </div>
        )}
      </div>

      <div className="components-card__body space-y-2 px-4">
        {!cardReady && thumbOk ? (
          <>
            <div className="flex items-start justify-between gap-3">
              <Skeleton className="h-6 w-2/3 rounded-lg" />
              <Skeleton className="h-5 w-12 rounded-full" />
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-2">
                <Skeleton className="h-5 w-5 rounded-full" />
                <Skeleton className="h-4 w-24 rounded-md" />
              </div>
              <Skeleton className="h-4 w-20 rounded-md" />
            </div>
          </>
        ) : (
          <>
            <div className="flex items-start justify-between gap-3">
              <h2 className="components-card__title min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">
                {entry.title}
              </h2>
              {entry.premium ? (
                <span className="components-card__pro inline-flex shrink-0 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-black shadow-sm">
                  PRO
                </span>
              ) : null}
            </div>

            <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
              <div className="flex min-w-0 items-center gap-2 text-xs">
                <span className="text-muted-foreground">by</span>
                {entry.authorAvatarUrl ? (
                  <div
                    className={`h-5 w-5 rounded-full ${creatorHref ? "cursor-pointer" : ""}`}
                    onClick={navigateToCreator}
                    onMouseEnter={schedulePrefetchCreatorRoute}
                    onMouseLeave={cancelPrefetchCreatorRoute}
                    onFocus={prefetchCreatorRoute}
                    onKeyDown={(event) => {
                      if (!creatorHref) return;
                      if (event.key === "Enter" || event.key === " ") {
                        navigateToCreator(event);
                      }
                    }}
                    role={creatorHref ? "link" : undefined}
                    tabIndex={creatorHref ? 0 : -1}
                  >
                    <ImageWithSkeleton
                      src={entry.authorAvatarUrl}
                      alt={author}
                      className="rounded-full object-cover"
                      wrapperClassName="h-5 w-5 overflow-hidden rounded-full"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                    />
                  </div>
                ) : (
                  <span
                    className={`flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground ${creatorHref ? "cursor-pointer" : ""}`}
                    onClick={navigateToCreator}
                    onMouseEnter={schedulePrefetchCreatorRoute}
                    onMouseLeave={cancelPrefetchCreatorRoute}
                    onFocus={prefetchCreatorRoute}
                    onKeyDown={(event) => {
                      if (!creatorHref) return;
                      if (event.key === "Enter" || event.key === " ") {
                        navigateToCreator(event);
                      }
                    }}
                    role={creatorHref ? "link" : undefined}
                    tabIndex={creatorHref ? 0 : -1}
                  >
                    {initial}
                  </span>
                )}
                <span
                  className={`truncate text-sm font-normal text-muted-foreground ${creatorHref ? "cursor-pointer hover:text-foreground" : ""}`}
                  onClick={navigateToCreator}
                  onMouseEnter={schedulePrefetchCreatorRoute}
                  onMouseLeave={cancelPrefetchCreatorRoute}
                  onFocus={prefetchCreatorRoute}
                  onKeyDown={(event) => {
                    if (!creatorHref) return;
                    if (event.key === "Enter" || event.key === " ") {
                      navigateToCreator(event);
                    }
                  }}
                  role={creatorHref ? "link" : undefined}
                  tabIndex={creatorHref ? 0 : -1}
                >
                  {author}
                </span>
              </div>

              <EngagementMetrics
                views={entry.viewsCount}
                remixes={entry.remixesCount}
                tone="default"
              />
            </div>
          </>
        )}
      </div>
    </Link>
  );
});

ComponentCard.displayName = "ComponentCard";
