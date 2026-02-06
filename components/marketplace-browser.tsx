"use client";

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import type { MarketplaceTemplate } from "@/lib/marketplace-types";
import { formatBytes } from "@/lib/format-bytes";
import type { SortKey, TimeframeKey } from "@/lib/trending";
import { useAuth } from "@/aether/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { DropdownSelect } from "@/components/ui/dropdown-select";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Label } from "@/components/ui/label";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";

type PendingUpload = {
  id: string;
  file: File;
  name: string;
  description: string;
  author: string;
  cover: File | null;
  screenshots: File[];
  sizeBytes: number;
};

type MarketplaceBrowserProps = {
  initialItems: MarketplaceTemplate[];
  initialHasMore?: boolean;
};

const stripUploadExtension = (fileName: string) =>
  fileName.replace(/\.(html?|htm)$/i, "");

const PAGE_SIZE = 24;
const SORT_OPTIONS: Array<{ value: SortKey; label: string }> = [
  { value: "latest", label: "Latest" },
  { value: "views", label: "Popular" },
  { value: "downloads", label: "Most downloaded" },
];

const TIMEFRAME_OPTIONS: Array<{ value: TimeframeKey; label: string }> = [
  { value: "all", label: "All time" },
  { value: "3days", label: "Trending (3 days)" },
  { value: "week", label: "This week" },
  { value: "month", label: "This month" },
  { value: "year", label: "This year" },
];

export function MarketplaceBrowser({ initialItems, initialHasMore }: MarketplaceBrowserProps) {
  const { user, session } = useAuth();
  const [items, setItems] = useState<MarketplaceTemplate[]>(initialItems);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortKey>("latest");
  const [timeframe, setTimeframe] = useState<TimeframeKey>("all");
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(Boolean(initialHasMore));
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const fetchPage = useCallback(async (nextPage: number, append: boolean) => {
    const params = new URLSearchParams();
    params.set("page", String(nextPage));
    params.set("limit", String(PAGE_SIZE));
    params.set("sort", sort);
    params.set("time", timeframe);
    if (query.trim()) params.set("q", query.trim());

    if (append) setIsLoadingMore(true);
    else setIsLoading(true);

    try {
      const res = await fetch(`/api/marketplace?${params.toString()}`, { cache: "no-store" });
      if (!res.ok) return;
      const body = (await res.json().catch(() => null)) as null | {
        items?: MarketplaceTemplate[];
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
  }, [query, sort, timeframe]);

  useEffect(() => {
    const handle = setTimeout(() => {
      fetchPage(1, false).catch(() => {});
    }, 250);
    return () => clearTimeout(handle);
  }, [fetchPage]);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    const supported = files.filter((file) =>
      /\.(html?|htm)$/i.test(file.name)
    );
    if (supported.length !== files.length) {
      setError("Only single .html files are supported.");
    }
    const pending = supported.map((file, index) => ({
      id: `pending-${Date.now()}-${index}`,
      file,
      name: stripUploadExtension(file.name),
      description: "",
      author: "You",
      cover: null,
      screenshots: [],
      sizeBytes: file.size,
    }));
    setPendingUploads((prev) => [...pending, ...prev]);
    event.target.value = "";
  };

  const updatePending = (id: string, updates: Partial<PendingUpload>) => {
    setPendingUploads((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...updates } : item))
    );
  };

  const removePending = (id: string) => {
    setPendingUploads((prev) => prev.filter((item) => item.id !== id));
  };

  const cancelPending = () => {
    setPendingUploads([]);
  };

  const submitPending = async () => {
    if (!pendingUploads.length) return;
    if (!user || !session?.access_token) {
      setError("Sign in to upload templates.");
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

  return (
    <div className="space-y-6">
      <div className="bg-card rounded-xl border p-4 shadow-sm">
        <div className="flex flex-wrap items-center gap-3">
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search templates..."
            containerClassName="min-w-[200px] flex-[1_1_320px]"
          />
          <DropdownSelect
            value={sort}
            onChange={(next) => {
              setSort(next);
              if (next === "latest") setTimeframe("all");
            }}
            options={SORT_OPTIONS}
            menuLabel="Sort"
            triggerClassName="h-10 min-w-[170px]"
          />
          <DropdownSelect
            value={timeframe}
            onChange={(next) => {
              setTimeframe(next);
              if (next !== "all" && sort === "latest") setSort("views");
            }}
            options={TIMEFRAME_OPTIONS}
            menuLabel="Time"
            triggerClassName="h-10 min-w-[170px]"
            disabled={sort === "latest"}
          />
          <Button
            type="button"
            onClick={() => inputRef.current?.click()}
          >
            Upload HTML
          </Button>
          <input
            ref={inputRef}
            type="file"
            accept=".html,.htm,text/html"
            multiple
            onChange={handleFileChange}
            className="hidden"
          />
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
                          Cover image (required)
                        </Label>
                        <Input
                          type="file"
                          accept="image/png,image/jpeg,image/webp,image/gif"
                          onChange={(event) => {
                            const file = event.target.files?.[0] ?? null;
                            updatePending(item.id, { cover: file });
                            event.target.value = "";
                          }}
                          className="mt-2 text-xs"
                        />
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
                        <Thumb file={item.cover} label="Cover" />
                      ) : (
                        <span className="rounded-full bg-muted px-3 py-1 text-xs text-muted-foreground">
                          No cover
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

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-5">
        {items.length ? (
          items.map((item) => (
            <MarketplaceCard
              key={item.id}
              item={item}
              sessionToken={session?.access_token ?? null}
              onError={setError}
            />
          ))
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-muted p-8 text-center text-sm text-muted-foreground">
            No marketplace templates yet. Upload a single HTML file to get started.
          </div>
        )}
      </div>

      {hasMore ? (
        <div className="flex justify-center">
          <Button
            type="button"
            variant="outline"
            className="rounded-full"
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

function MarketplaceCard({
  item,
  sessionToken,
  onError,
}: {
  item: MarketplaceTemplate;
  sessionToken: string | null;
  onError: (message: string | null) => void;
}) {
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
  const isPaid = Boolean(item.purchaseUrl) || item.priceCents != null;

  const handleAction = async (event: React.MouseEvent) => {
    event.preventDefault();
    event.stopPropagation();

    onError(null);

    if (isPaid) {
      if (item.purchaseUrl) {
        window.open(item.purchaseUrl, "_blank", "noopener,noreferrer");
      } else {
        onError("This item is paid.");
      }
      return;
    }

    try {
      const res = await fetch(`/api/marketplace/${item.slug}/download-url`, {
        method: "GET",
        headers: sessionToken ? { Authorization: `Bearer ${sessionToken}` } : undefined,
      });
      const body = (await res.json().catch(() => null)) as null | { url?: string; error?: string };
      if (!res.ok || !body?.url) {
        throw new Error(body?.error || "Download failed.");
      }
      window.location.href = body.url;
    } catch (err: unknown) {
      onError(err instanceof Error ? err.message : "Download failed.");
    }
  };

  return (
    <div className="group overflow-hidden rounded-3xl border border-border bg-card shadow-sm transition hover:-translate-y-0.5 hover:bg-muted/40 hover:shadow-md">
      <Link href={`/marketplace/${item.slug}`} className="block">
        <div className="relative aspect-[16/10] bg-card">
          <Collage images={images} />
          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent opacity-90" />
          <div className="absolute inset-x-0 bottom-0 space-y-3 p-4">
            <div className="flex items-center justify-between gap-3">
              <h2 className="truncate text-base font-semibold text-white">
                {item.name}
              </h2>
              <div className="flex items-center gap-2">
                {item.premium ? (
                  <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/90">
                    PRO
                  </span>
                ) : null}
                {isPaid ? (
                  <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-white/90">
                    PAID
                  </span>
                ) : null}
                <span className="rounded-full bg-white/10 px-3 py-1 text-xs font-medium text-white/90">
                  HTML
                </span>
              </div>
            </div>
            <div className="flex items-center justify-between gap-3 text-xs text-white/70">
              <div className="flex min-w-0 items-center gap-2">
                <span className="flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-xs font-semibold text-white">
                  {initial}
                </span>
                <span className="truncate">{author}</span>
              </div>
              <div className="flex items-center gap-2 text-[11px] font-medium text-white/60">
                <EngagementMetrics
                  views={item.viewsCount}
                  downloads={item.downloadsCount}
                  tone="onMedia"
                />
                <span>{item.fileCount} files</span>
                <span className="opacity-50">·</span>
                <span>{formatBytes(item.sizeBytes)}</span>
              </div>
            </div>
          </div>
        </div>
      </Link>
      <div className="flex items-center justify-between gap-2 border-t border-border px-4 py-3">
        <p className="line-clamp-1 text-xs text-muted-foreground">
          {item.description || "No description provided yet."}
        </p>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 rounded-full shadow-sm"
          onClick={handleAction}
        >
          {isPaid ? "Buy" : "Download"}
        </Button>
      </div>
    </div>
  );
}

function Collage({ images }: { images: string[] }) {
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
      <img
        src={images[0]}
        alt="Template cover"
        className="absolute inset-0 h-full w-full object-cover"
        loading="lazy"
      />
    );
  }

  if (images.length === 2) {
    return (
      <div className="absolute inset-0 grid grid-cols-2 gap-1 p-1">
        {images.map((src, index) => (
          <img
            key={`${src}-${index}`}
            src={src}
            alt={`Template ${index + 1}`}
            className="h-full w-full rounded-2xl object-cover"
            loading="lazy"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="absolute inset-0 grid grid-cols-2 gap-1 p-1">
      <img
        src={images[0]}
        alt="Template 1"
        className="h-full w-full rounded-2xl object-cover"
        loading="lazy"
      />
      <div className="grid grid-rows-2 gap-1">
        <img
          src={images[1]}
          alt="Template 2"
          className="h-full w-full rounded-2xl object-cover"
          loading="lazy"
        />
        <img
          src={images[2]}
          alt="Template 3"
          className="h-full w-full rounded-2xl object-cover"
          loading="lazy"
        />
      </div>
    </div>
  );
}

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
