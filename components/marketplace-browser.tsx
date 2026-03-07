"use client";

/* eslint-disable @next/next/no-img-element */

import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Repeat2 } from "lucide-react";
import {
  TEMPLATE_CATEGORY_OPTIONS,
  type MarketplaceTemplate,
  type TemplateCategory,
} from "@/lib/marketplace-types";
import { formatBytes } from "@/lib/format-bytes";
import { invalidateClientQueryCacheByPrefix, loadWithClientQueryCache } from "@/lib/client-query-cache";
import { timeToNextPaint, withPerfSpan } from "@/aether/lib/perf";
import { useAuth } from "@/aether/hooks/useAuth";
import { BROWSER_SORT_OPTIONS, BROWSER_TIME_OPTIONS } from "@/components/browser-shared";
import { BrowseCardSkeleton } from "@/components/ui/browse-card-skeleton";
import { Button } from "@/components/ui/button";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Label } from "@/components/ui/label";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { CoverMedia } from "@/components/ui/cover-media";
import { isAdminEmailClient } from "@/lib/admin-access";

type PendingUpload = {
  id: string;
  file: File;
  name: string;
  category: TemplateCategory;
  description: string;
  author: string;
  cover: File | null;
  coverSource?: "auto" | "manual" | null;
  isGeneratingCover?: boolean;
  coverError?: string | null;
  screenshots: File[];
  sizeBytes: number;
};

type MarketplaceBrowserProps = {
  initialItems: MarketplaceTemplate[];
  initialHasMore?: boolean;
  initialQuery?: string;
};

const stripUploadExtension = (fileName: string) =>
  fileName.replace(/\.(html?|htm)$/i, "");

const PAGE_SIZE = 24;
const MARKETPLACE_QUERY_CACHE_PREFIX = "marketplace:list:";
const MARKETPLACE_RETURN_CONTEXT_KEY = "marketplace:return-context";
const MARKETPLACE_RESTORE_SCROLL_KEY = "marketplace:restore-scroll";
const MARKETPLACE_BROWSE_CATEGORY_OPTIONS = TEMPLATE_CATEGORY_OPTIONS.filter(
  (option) => option.value !== "other"
);
type SortKey = (typeof BROWSER_SORT_OPTIONS)[number]["value"];
type TimeKey = (typeof BROWSER_TIME_OPTIONS)[number]["value"];

export function MarketplaceBrowser({
  initialItems,
  initialHasMore,
  initialQuery = "",
}: MarketplaceBrowserProps) {
  const { user, session } = useAuth();
  const canAdminUploadTemplates = isAdminEmailClient(user?.email);
  const [items, setItems] = useState<MarketplaceTemplate[]>(initialItems);
  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState<TemplateCategory | null>(null);
  const [sort, setSort] = useState<SortKey>("latest");
  const [time, setTime] = useState<TimeKey>("all");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(Boolean(initialHasMore));
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const fetchRequestIdRef = useRef(0);
  const hasRestoredScrollRef = useRef(false);
  const coverRequestVersionRef = useRef<Record<string, number>>({});
  const skipInitialFetchRef = useRef(true);
  const initialPrefetchDoneRef = useRef(false);

  const buildQueryString = useCallback((nextPage: number) => {
    const params = new URLSearchParams();
    params.set("page", String(nextPage));
    params.set("limit", String(PAGE_SIZE));
    params.set("sort", sort);
    params.set("time", time);
    if (query.trim()) params.set("q", query.trim());
    if (selectedCategory) params.set("category", selectedCategory);
    return params.toString();
  }, [query, selectedCategory, sort, time]);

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
        "marketplace:list_fetch",
        () =>
          loadWithClientQueryCache<{
            ok: boolean;
            items?: MarketplaceTemplate[];
            hasMore?: boolean;
          }>({
            key: `${MARKETPLACE_QUERY_CACHE_PREFIX}${queryString}`,
            ttlMs: append ? 12_000 : 20_000,
            shouldCacheValue: (value) => value.ok,
            loader: async () => {
              const res = await fetch(`/api/marketplace?${queryString}`, { cache: "no-store" });
              if (!res.ok) {
                return { ok: false };
              }
              const payload = (await res.json().catch(() => null)) as null | {
                items?: MarketplaceTemplate[];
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
      timeToNextPaint("marketplace:list_paint", {
        append,
        page: nextPage,
        renderedCount: nextItems.length,
      }, 2);

      if (!append && body.hasMore) {
        const prefetchQueryString = buildQueryString(nextPage + 1);
        void loadWithClientQueryCache({
          key: `${MARKETPLACE_QUERY_CACHE_PREFIX}${prefetchQueryString}`,
          ttlMs: 12_000,
          loader: async () => {
            const res = await fetch(`/api/marketplace?${prefetchQueryString}`, { cache: "no-store" });
            if (!res.ok) {
              return { ok: false };
            }
            const payload = (await res.json().catch(() => null)) as null | {
              items?: MarketplaceTemplate[];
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
    if (skipInitialFetchRef.current) {
      skipInitialFetchRef.current = false;
      return;
    }
    const handle = setTimeout(() => {
      fetchPage(1, false).catch(() => {});
    }, 250);
    return () => clearTimeout(handle);
  }, [fetchPage]);

  useEffect(() => {
    if (initialPrefetchDoneRef.current) return;
    initialPrefetchDoneRef.current = true;
    if (!initialHasMore) return;

    const prefetchQueryString = buildQueryString(2);
    void loadWithClientQueryCache({
      key: `${MARKETPLACE_QUERY_CACHE_PREFIX}${prefetchQueryString}`,
      ttlMs: 12_000,
      loader: async () => {
        const res = await fetch(`/api/marketplace?${prefetchQueryString}`, { cache: "no-store" });
        if (!res.ok) {
          return { ok: false };
        }
        const payload = (await res.json().catch(() => null)) as null | {
          items?: MarketplaceTemplate[];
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
  }, [buildQueryString, initialHasMore]);

  useEffect(() => {
    if (hasRestoredScrollRef.current) return;
    if (typeof window === "undefined") return;
    const shouldRestore = window.sessionStorage.getItem(
      MARKETPLACE_RESTORE_SCROLL_KEY
    );
    if (!shouldRestore) return;
    const raw = window.sessionStorage.getItem(MARKETPLACE_RETURN_CONTEXT_KEY);
    if (!raw) {
      window.sessionStorage.removeItem(MARKETPLACE_RESTORE_SCROLL_KEY);
      hasRestoredScrollRef.current = true;
      return;
    }
    try {
      const parsed = JSON.parse(raw) as {
        href?: string;
        scrollY?: number;
      };
      const scrollY =
        typeof parsed.scrollY === "number" && Number.isFinite(parsed.scrollY)
          ? parsed.scrollY
          : 0;
      hasRestoredScrollRef.current = true;
      window.sessionStorage.removeItem(MARKETPLACE_RESTORE_SCROLL_KEY);
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: Math.max(0, scrollY), left: 0, behavior: "auto" });
      });
    } catch {
      window.sessionStorage.removeItem(MARKETPLACE_RESTORE_SCROLL_KEY);
      hasRestoredScrollRef.current = true;
    }
  }, [items.length]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!canAdminUploadTemplates) {
      setError("Only admin accounts can upload templates right now.");
      event.target.value = "";
      return;
    }
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    const supported = files.filter((file) =>
      /\.(html?|htm)$/i.test(file.name)
    );
    if (supported.length !== files.length) {
      setError("Only single .html files are supported.");
    }
    const pending: PendingUpload[] = supported.map((file, index) => ({
      id: `pending-${Date.now()}-${index}`,
      file,
      name: stripUploadExtension(file.name),
      category: "other",
      description: "",
      author: "You",
      cover: null,
      coverSource: null,
      isGeneratingCover: false,
      coverError: null,
      screenshots: [],
      sizeBytes: file.size,
    }));
    setPendingUploads((prev) => [...pending, ...prev]);
    if (session?.access_token) {
      pending.forEach((item) => {
        void generatePendingCover(item.id, item.file, item.name, session.access_token);
      });
    }
    event.target.value = "";
  };

  const updatePending = useCallback((id: string, updates: Partial<PendingUpload>) => {
    setPendingUploads((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  }, []);

  const removePending = (id: string) => {
    delete coverRequestVersionRef.current[id];
    setPendingUploads((prev) => prev.filter((item) => item.id !== id));
  };

  const cancelPending = () => {
    coverRequestVersionRef.current = {};
    setPendingUploads([]);
  };

  const generatePendingCover = useCallback(async (
    pendingId: string,
    htmlFile: File,
    titleSeed: string,
    accessToken: string,
  ) => {
    const requestVersion = (coverRequestVersionRef.current[pendingId] ?? 0) + 1;
    coverRequestVersionRef.current[pendingId] = requestVersion;
    updatePending(pendingId, {
      isGeneratingCover: true,
      coverError: null,
    });
    try {
      const html = await htmlFile.text();
      const response = await fetch("/api/preview-capture", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          html,
          title: titleSeed || "Template preview",
          viewportWidth: 1440,
          viewportHeight: 900,
        }),
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as null | { error?: string };
        throw new Error(payload?.error || "Failed to generate cover image.");
      }

      const blob = await response.blob();
      const fileName = `${stripUploadExtension(htmlFile.name) || "template"}-cover.webp`;
      const coverFile = new File([blob], fileName, { type: "image/webp" });
      setPendingUploads((prev) =>
        prev.map((item) => {
          if (item.id !== pendingId) return item;
          if (coverRequestVersionRef.current[pendingId] !== requestVersion || item.coverSource === "manual") {
            return item;
          }
          return {
            ...item,
            cover: coverFile,
            coverSource: "auto",
            isGeneratingCover: false,
            coverError: null,
          };
        })
      );
    } catch (err: unknown) {
      setPendingUploads((prev) =>
        prev.map((item) => {
          if (item.id !== pendingId) return item;
          if (coverRequestVersionRef.current[pendingId] !== requestVersion || item.coverSource === "manual") {
            return item;
          }
          return {
            ...item,
            isGeneratingCover: false,
            coverError: err instanceof Error ? err.message : "Failed to generate cover image.",
          };
        })
      );
    }
  }, [updatePending]);

  const submitPending = async () => {
    if (!pendingUploads.length) return;
    if (!user || !session?.access_token) {
      setError("Sign in to upload templates.");
      return;
    }
    if (!canAdminUploadTemplates) {
      setError("Only admin accounts can upload templates right now.");
      return;
    }
    setIsUploading(true);
    setError(null);

    try {
      for (const pending of pendingUploads) {
        if (!pending.cover) {
          throw new Error("Add a cover image for every upload before submitting.");
        }
        const formData = new FormData();
        formData.append("file", pending.file);
        formData.append("name", pending.name.trim());
        formData.append("category", pending.category);
        formData.append("description", pending.description.trim());
        formData.append("author", pending.author.trim());
        formData.append("cover", pending.cover);
        pending.screenshots.slice(0, 2).forEach((shot) => {
          formData.append("screenshots", shot);
        });
        const response = await fetch("/api/marketplace", {
          method: "POST",
          body: formData,
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        if (!response.ok) {
          const payload = await response.json().catch(() => ({}));
          throw new Error(payload.error || "Upload failed.");
        }
        await response.json().catch(() => null);
      }
      setPendingUploads([]);
      invalidateClientQueryCacheByPrefix(MARKETPLACE_QUERY_CACHE_PREFIX);
      window.dispatchEvent(new CustomEvent("marketplace:templatesUpdated"));
      await fetchPage(1, false);
    } catch (uploadError) {
      setError(
        uploadError instanceof Error
          ? uploadError.message
          : "Upload failed."
      );
    } finally {
      setIsUploading(false);
    }
  };

  const hasPendingMissingCover = pendingUploads.some((item) => !item.cover);
  const submitDisabled = isUploading || hasPendingMissingCover;
  const renderedMarketplaceCards = useMemo(
    () =>
      items.map((item) => (
        <MarketplaceCard key={item.id} item={item} />
      )),
    [items]
  );

  return (
    <div className="marketplace-browser space-y-6">
      <div className="marketplace-browser__toolbar bg-card rounded-xl border p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search templates..."
            containerClassName="marketplace-browser__search min-w-[200px] flex-[1_1_320px]"
          />
          <DropdownSelect
            value={sort}
            onChange={setSort}
            options={BROWSER_SORT_OPTIONS}
            menuLabel="Sort"
            triggerClassName="marketplace-browser__select h-10 min-w-[170px]"
          />
          <DropdownSelect
            value={time}
            onChange={setTime}
            options={BROWSER_TIME_OPTIONS}
            menuLabel="Timeframe"
            triggerClassName="marketplace-browser__select h-10 min-w-[170px]"
          />
          {user && canAdminUploadTemplates ? (
            <Button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="marketplace-browser__upload-btn"
            >
              Upload HTML
            </Button>
          ) : null}
          <input
            ref={inputRef}
            type="file"
            accept=".html,.htm,text/html"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {MARKETPLACE_BROWSE_CATEGORY_OPTIONS.map((option) => {
            const active = selectedCategory === option.value;
            return (
              <button
                key={option.value}
                type="button"
                onClick={() => setSelectedCategory(active ? null : option.value)}
                className={`rounded-full border px-3 py-1.5 text-sm transition ${
                  active
                    ? "border-primary bg-primary/10 text-foreground"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        {pendingUploads.length ? (
          <div className="bg-card mt-4 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-foreground text-sm font-semibold">Upload details</p>
                <p className="text-muted-foreground text-xs">
                  Name your template and confirm the description before
                  publishing.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" onClick={cancelPending}>
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={submitPending}
                  disabled={submitDisabled}
                >
                  {isUploading
                    ? "Uploading..."
                    : `Add ${pendingUploads.length} template${
                        pendingUploads.length === 1 ? "" : "s"
                      }`}
                </Button>
              </div>
            </div>
            {error ? (
              <p className="text-destructive mt-3 text-xs">{error}</p>
            ) : null}
            <div className="mt-4 space-y-3">
              {pendingUploads.map((item) => (
                <div
                  key={item.id}
                  className="bg-card grid gap-3 rounded-xl border p-3 lg:grid-cols-[1.1fr_1.6fr_1.1fr_auto]"
                >
                  <div>
                    <Label className="text-muted-foreground text-xs font-medium">
                      Name
                    </Label>
                    <Input
                      value={item.name}
                      onChange={(event) =>
                        updatePending(item.id, { name: event.target.value })
                      }
                      className="mt-2"
                    />
                    <p className="text-muted-foreground mt-1 text-[10px]">
                      {item.file.name} · {formatBytes(item.sizeBytes)}
                    </p>
                  </div>
                  <div>
                    <Label className="text-muted-foreground text-xs font-medium">
                      Description
                    </Label>
                    <Input
                      value={item.description}
                      onChange={(event) =>
                        updatePending(item.id, {
                          description: event.target.value,
                        })
                      }
                      placeholder="Add a short summary"
                      className="mt-2"
                    />
                    <div className="mt-3 grid gap-3 md:grid-cols-2">
                      <div>
                        <Label className="text-muted-foreground text-xs font-medium">
                          Author
                        </Label>
                        <Input
                          value={item.author}
                          onChange={(event) =>
                            updatePending(item.id, { author: event.target.value })
                          }
                          className="mt-2"
                        />
                      </div>
                      <div>
                        <Label className="text-muted-foreground text-xs font-medium">
                          Category
                        </Label>
                        <DropdownSelect
                          value={item.category}
                          onChange={(value) =>
                            updatePending(item.id, { category: value })
                          }
                          options={TEMPLATE_CATEGORY_OPTIONS}
                          menuLabel="Template category"
                          align="start"
                          triggerClassName="mt-2 h-10 w-full justify-between rounded-xl bg-background px-3 text-sm shadow-none"
                        />
                      </div>
                      <div className="md:col-span-2">
                        <div className="flex items-center justify-between gap-2">
                          <Label className="text-muted-foreground text-xs font-medium">
                            Cover image (required)
                          </Label>
                          <button
                            type="button"
                            onClick={() => {
                              if (!session?.access_token) return;
                              void generatePendingCover(item.id, item.file, item.name, session.access_token);
                            }}
                            disabled={Boolean(item.isGeneratingCover) || !session?.access_token}
                            className="text-[11px] font-medium text-muted-foreground transition hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {item.isGeneratingCover ? "Generating..." : "Regenerate"}
                          </button>
                        </div>
                        <Input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={(event) => {
                            const file = event.target.files?.[0] ?? null;
                            coverRequestVersionRef.current[item.id] =
                              (coverRequestVersionRef.current[item.id] ?? 0) + 1;
                            updatePending(item.id, {
                              cover: file,
                              coverSource: file ? "manual" : null,
                              isGeneratingCover: false,
                              coverError: null,
                            });
                            event.target.value = "";
                          }}
                          className="mt-2 text-xs"
                        />
                        {item.isGeneratingCover ? (
                          <p className="mt-2 text-[11px] text-emerald-300">Generating cover automatically...</p>
                        ) : null}
                        {item.coverError ? (
                          <p className="mt-2 text-[11px] text-amber-300">{item.coverError}</p>
                        ) : null}
                      </div>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-medium text-muted-foreground">
                      Screenshots (optional, max 2)
                    </p>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp,image/gif"
                      multiple
                      onChange={(event) => {
                        const files = Array.from(event.target.files ?? []).slice(
                          0,
                          2
                        );
                        updatePending(item.id, { screenshots: files });
                        event.target.value = "";
                      }}
                      className="block w-full text-xs text-muted-foreground file:mr-4 file:rounded-full file:border-0 file:bg-muted file:px-4 file:py-2 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted/80"
                    />
                    <div className="flex flex-wrap gap-2">
                      {item.cover ? (
                        <Thumb
                          file={item.cover}
                          label={item.coverSource === "auto" ? "Auto cover" : "Cover"}
                        />
                      ) : (
                        <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
                          {item.isGeneratingCover ? "Generating cover..." : "No cover"}
                        </span>
                      )}
                      {item.screenshots.map((shot, index) => (
                        <Thumb
                          key={`${item.id}-shot-${index}`}
                          file={shot}
                          label={`Shot ${index + 1}`}
                        />
                      ))}
                    </div>
                  </div>
                  <div className="flex items-start justify-end">
                    <Button
                      type="button"
                      onClick={() => removePending(item.id)}
                      variant="outline"
                      size="sm"
                      className="rounded-full shadow-sm"
                    >
                      Remove
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}
      </div>

      <div className="marketplace-browser__grid grid gap-x-4 gap-y-8 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {isLoading && !items.length ? (
          Array.from({ length: 12 }).map((_, idx) => (
            <BrowseCardSkeleton key={`marketplace-skel-${idx}`} />
          ))
        ) : items.length ? renderedMarketplaceCards : (
          <div className="marketplace-browser__empty rounded-2xl border border-dashed border-border bg-muted p-8 text-center text-sm text-muted-foreground">
            No marketplace templates yet. Upload a single HTML file to get started.
          </div>
        )}
      </div>

      {hasMore ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            className="marketplace-browser__load-more rounded-full"
            onClick={() => fetchPage(page + 1, true)}
            disabled={isLoading || isLoadingMore || isUploading}
          >
            {isLoadingMore ? "Loading..." : "Load more"}
          </Button>
        </div>
      ) : null}
    </div>
  );
}

const MarketplaceCard = memo(function MarketplaceCard({
  item,
}: {
  item: MarketplaceTemplate;
}) {
  const router = useRouter();
  const images = [
    item.coverImage ? `/api/marketplace/${item.slug}/media/${item.coverImage}` : null,
    ...(item.screenshots ?? []).map(
      (mediaPath) => `/api/marketplace/${item.slug}/media/${mediaPath}`
    ),
  ]
    .filter((value): value is string => Boolean(value))
    .slice(0, 3);
  const author = item.author?.trim() || "Unknown";
  const initial = author.trim().slice(0, 1).toUpperCase();
  const coverImage = images[0] ?? null;
  const remixable = isTemplateRemixable(item);
  const creatorHref = item.createdBy ? `/profile/${encodeURIComponent(item.createdBy)}` : null;

  const navigateToCreator = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    if (!creatorHref) return;
    event.preventDefault();
    event.stopPropagation();
    router.push(creatorHref);
  };
  const prefetchTemplateRoute = () => {
    router.prefetch(`/marketplace/${item.slug}`);
  };
  const prefetchCreatorRoute = () => {
    if (!creatorHref) return;
    router.prefetch(creatorHref);
  };
  const rememberMarketplacePosition = () => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        MARKETPLACE_RETURN_CONTEXT_KEY,
        JSON.stringify({
          href: `${window.location.pathname}${window.location.search}`,
          scrollY: window.scrollY,
        })
      );
    } catch {}
  };

  return (
    <Link
      href={`/marketplace/${item.slug}`}
      onClick={rememberMarketplacePosition}
      onMouseEnter={prefetchTemplateRoute}
      onFocus={prefetchTemplateRoute}
      className="marketplace-card group block space-y-3"
    >
      <div className="marketplace-card__media relative aspect-[16/10] overflow-hidden rounded-2xl border border-border/70 bg-muted shadow-sm transition duration-300 group-hover:-translate-y-0.5 group-hover:shadow-lg">
        {coverImage ? (
          <CoverMedia
            src={coverImage}
            alt={`${item.name} preview`}
            loading="lazy"
          />
        ) : (
          <div className="grid h-full w-full place-items-center px-4 text-center text-sm font-medium text-muted-foreground">
            Add cover image
          </div>
        )}
      </div>

      <div className="marketplace-card__body space-y-2 px-4">
        <div className="flex items-start justify-between gap-3">
          <h2 className="marketplace-card__title min-w-0 line-clamp-1 text-xl font-semibold leading-tight tracking-tight">
            {item.name}
          </h2>
          {item.premium ? (
            <span className="marketplace-card__pro inline-flex shrink-0 rounded-full bg-lime-300 px-2.5 py-0.5 text-xs font-semibold text-black shadow-sm">
              PRO
            </span>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground">
          <div className="flex min-w-0 items-center gap-2 text-xs">
            <span className="text-muted-foreground">by</span>
            {item.authorAvatarUrl ? (
              <img
                src={item.authorAvatarUrl}
                alt={author}
                className={`h-5 w-5 rounded-full object-cover ${creatorHref ? "cursor-pointer" : ""}`}
                referrerPolicy="no-referrer"
                loading="lazy"
                onClick={navigateToCreator}
                onMouseEnter={prefetchCreatorRoute}
                onFocus={prefetchCreatorRoute}
                onKeyDown={(event) => {
                  if (!creatorHref) return;
                  if (event.key === "Enter" || event.key === " ") {
                    navigateToCreator(event);
                  }
                }}
                role={creatorHref ? "link" : undefined}
                tabIndex={creatorHref ? 0 : -1}
              />
            ) : (
              <span
                className={`flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground ${creatorHref ? "cursor-pointer" : ""}`}
                onClick={navigateToCreator}
                onMouseEnter={prefetchCreatorRoute}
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
              onMouseEnter={prefetchCreatorRoute}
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

          <div className="inline-flex items-center gap-2">
            {remixable ? (
              <span className="inline-flex items-center gap-1">
                <Repeat2 className="size-3 opacity-70" />
                Remix
              </span>
            ) : null}
            <EngagementMetrics
              views={item.viewsCount}
              remixes={item.remixesCount}
              tone="default"
            />
          </div>
        </div>
      </div>
    </Link>
  );
});

MarketplaceCard.displayName = "MarketplaceCard";

function isTemplateRemixable(template: MarketplaceTemplate) {
  return !Boolean(template.isPrivate) && template.shareSourceCode !== false;
}

const Collage = memo(function Collage({ images }: { images: string[] }) {
  if (images.length === 0) {
    return (
      <div className="absolute inset-0 grid place-items-center">
        <div className="rounded-full border border-white/10 bg-black/20 px-4 py-2 text-xs font-medium text-white/70">
          Add cover image
        </div>
      </div>
    );
  }

  if (images.length === 1) {
    return (
      <CoverMedia
        src={images[0]}
        alt="Template cover"
        className="absolute inset-0"
        loading="lazy"
      />
    );
  }

  if (images.length === 2) {
    return (
      <div className="absolute inset-0 grid grid-cols-2 gap-1 p-1">
        {images.map((src, index) => (
          <CoverMedia
            key={`${src}-${index}`}
            alt={`Template ${index + 1}`}
            loading="lazy"
            src={src}
            className="rounded-2xl"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="absolute inset-0 grid grid-cols-2 gap-1 p-1">
      <CoverMedia
        src={images[0]}
        alt="Template 1"
        className="rounded-2xl"
        loading="lazy"
      />
      <div className="grid grid-rows-2 gap-1">
        <CoverMedia
          src={images[1]}
          alt="Template 2"
          className="rounded-2xl"
          loading="lazy"
        />
        <CoverMedia
          src={images[2]}
          alt="Template 3"
          className="rounded-2xl"
          loading="lazy"
        />
      </div>
    </div>
  );
});

Collage.displayName = "Collage";

function Thumb({ file, label }: { file: File; label: string }) {
  const [src, setSrc] = useState<string | null>(null);

  useEffect(() => {
    const next = URL.createObjectURL(file);
    setSrc(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  return (
    <span className="flex items-center gap-2 rounded-full bg-muted pr-3 text-xs font-medium text-muted-foreground">
      {src ? (
        <img
          src={src}
          alt={label}
          className="h-7 w-7 rounded-full object-cover"
        />
      ) : null}
      {label}
    </span>
  );
}

