"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useMemo, useRef, useState } from "react";
import type { ImageAsset, ImageRatio } from "@/lib/images-data";
import { imageAssets } from "@/lib/images-data";
import { useAuth } from "@/aether/hooks/useAuth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ChevronDownIcon } from "lucide-react";
import { isAdminEmailClient } from "@/lib/admin-access";

type TimeFilter = "all" | "trending" | "week" | "month" | "year";
type SortMode = "popular" | "recent";

type DropdownOption<T extends string> = {
  value: T;
  label: string;
};

type PendingUpload = {
  id: string;
  file: File;
  url: string;
  title: string;
  ratio: ImageRatio;
  width?: number;
  height?: number;
};

const timeOptions: DropdownOption<TimeFilter>[] = [
  { value: "all", label: "All Time" },
  { value: "trending", label: "Trending" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Year" },
];

const ratioOptions: DropdownOption<"all" | ImageRatio>[] = [
  { value: "all", label: "All Ratios" },
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
  { value: "square", label: "Square" },
];

const genresFromImages = (assets: ImageAsset[]) => {
  const set = new Set<string>();
  assets.forEach((asset) => asset.tags.forEach((tag) => set.add(tag)));
  return Array.from(set).sort((a, b) => a.localeCompare(b));
};

const now = () => Date.now();

const withinTime = (createdAt: string, filter: TimeFilter) => {
  if (filter === "all") return true;
  const created = Date.parse(createdAt);
  if (Number.isNaN(created)) return false;
  const delta = now() - created;
  if (filter === "trending") return delta <= 3 * 24 * 60 * 60 * 1000;
  if (filter === "week") return delta <= 7 * 24 * 60 * 60 * 1000;
  if (filter === "month") return delta <= 30 * 24 * 60 * 60 * 1000;
  return delta <= 365 * 24 * 60 * 60 * 1000;
};

const ratioLabel: Record<ImageRatio, string> = {
  portrait: "Portrait",
  landscape: "Landscape",
  square: "Square",
};

const getAssetViews = (asset: ImageAsset) =>
  Math.max(0, Math.round(asset.popularity * 42));

const getAssetDownloads = (asset: ImageAsset) =>
  Math.max(0, Math.round(asset.popularity * 14));

export function ImagesBrowser() {
  const { user } = useAuth();
  const canAdminUploadImages = isAdminEmailClient(user?.email);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortMode>("popular");
  const [timeFilter, setTimeFilter] = useState<TimeFilter>("all");
  const [ratioFilter, setRatioFilter] =
    useState<"all" | ImageRatio>("all");
  const [genreFilter, setGenreFilter] = useState("all");
  const [mineOnly, setMineOnly] = useState(false);
  const [uploads, setUploads] = useState<ImageAsset[]>([]);
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [activeAsset, setActiveAsset] = useState<ImageAsset | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const uploadCounterRef = useRef(0);

  const allAssets = useMemo(
    () => [...uploads, ...imageAssets],
    [uploads]
  );

  const allGenres = useMemo(() => genresFromImages(allAssets), [allAssets]);
  const genreOptions = useMemo(
    () => [
      { value: "all", label: "All Genres" },
      ...allGenres.map((genre) => ({ value: genre, label: genre })),
    ],
    [allGenres]
  );

  const filteredAssets = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const byQuery = (asset: ImageAsset) =>
      !normalized ||
      [asset.title, ...asset.tags].some((value) =>
        value.toLowerCase().includes(normalized)
      );
    const byGenre = (asset: ImageAsset) =>
      genreFilter === "all" || asset.tags.includes(genreFilter);
    const byOwner = (asset: ImageAsset) => !mineOnly || asset.owner === "me";
    const byRatio = (asset: ImageAsset) =>
      ratioFilter === "all" || asset.ratio === ratioFilter;
    const byTime = (asset: ImageAsset) =>
      withinTime(asset.createdAt, timeFilter);

    const sorted = [...allAssets]
      .filter(
        (asset) =>
          byQuery(asset) &&
          byGenre(asset) &&
          byOwner(asset) &&
          byRatio(asset) &&
          byTime(asset)
      )
      .sort((a, b) => {
        if (sort === "recent") {
          return Date.parse(b.createdAt) - Date.parse(a.createdAt);
        }
        return b.popularity - a.popularity;
      });

    return sorted;
  }, [
    genreFilter,
    allAssets,
    mineOnly,
    query,
    ratioFilter,
    sort,
    timeFilter,
  ]);

  const totalCount = allAssets.length;

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const handleUpload = async (files: File[]) => {
    if (!canAdminUploadImages) return;
    const pending = await Promise.all(
      files.map(async (file) => {
        const objectUrl = URL.createObjectURL(file);
        objectUrlsRef.current.push(objectUrl);
        const dimensions = await getImageDimensions(objectUrl);
        const ratio = getRatioFromDimensions(dimensions);
        const baseName = file.name.replace(/\.[^/.]+$/, "");
        const id = `pending-${Date.now()}-${uploadCounterRef.current++}`;

        return {
          id,
          file,
          url: objectUrl,
          title: baseName,
          ratio,
          width: dimensions?.width,
          height: dimensions?.height,
        } satisfies PendingUpload;
      })
    );

    setPendingUploads((prev) => [...pending, ...prev]);
  };

  const onFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!canAdminUploadImages) {
      event.target.value = "";
      return;
    }
    const files = Array.from(event.target.files ?? []);
    if (!files.length) return;
    void handleUpload(files);
    event.target.value = "";
  };

  const resetFilters = () => {
    setQuery("");
    setGenreFilter("all");
    setTimeFilter("all");
    setRatioFilter("all");
    setMineOnly(false);
    setSort("popular");
  };

  const closePreview = () => setActiveAsset(null);

  const updatePendingTitle = (id: string, title: string) => {
    setPendingUploads((prev) =>
      prev.map((item) => (item.id === id ? { ...item, title } : item))
    );
  };

  const removePending = (id: string) => {
    setPendingUploads((prev) => {
      const target = prev.find((item) => item.id === id);
      if (target) {
        URL.revokeObjectURL(target.url);
        objectUrlsRef.current = objectUrlsRef.current.filter(
          (url) => url !== target.url
        );
      }
      return prev.filter((item) => item.id !== id);
    });
  };

  const cancelPending = () => {
    pendingUploads.forEach((item) => {
      URL.revokeObjectURL(item.url);
    });
    objectUrlsRef.current = objectUrlsRef.current.filter(
      (url) => !pendingUploads.some((item) => item.url === url)
    );
    setPendingUploads([]);
  };

  const submitPending = () => {
    if (!pendingUploads.length) return;
    const nowIso = new Date().toISOString();
    const assets: ImageAsset[] = pendingUploads.map((item) => ({
      id: `upload-${item.id}`,
      title: item.title.trim() || item.file.name.replace(/\.[^/.]+$/, ""),
      src: item.url,
      tags: ["uploaded"],
      ratio: item.ratio,
      createdAt: nowIso,
      popularity: 0,
      owner: "me" as const,
      width: item.width,
      height: item.height,
    }));
    setUploads((prev) => [...assets, ...prev]);
    setPendingUploads([]);
    setMineOnly(true);
  };

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${totalCount} assets...`}
            containerClassName="min-w-[200px] flex-[1_1_280px] md:max-w-[420px]"
          />
          <SegmentedControl
            value={sort}
            onValueChange={setSort}
            options={[
              { value: "popular", label: "Popular" },
              { value: "recent", label: "Recent" },
            ]}
            className="h-9 p-[3px] shadow-sm"
            buttonClassName="h-full px-3 py-0 text-sm"
          />
          <Dropdown
            label="All Time"
            options={timeOptions}
            value={timeFilter}
            onChange={setTimeFilter}
          />
          <Dropdown
            label="Genre"
            options={genreOptions}
            value={genreFilter}
            onChange={setGenreFilter}
          />
          <Button type="button" variant="outline" className="rounded-full shadow-sm">
            Explore
          </Button>
          <SegmentedControl
            value={mineOnly ? "mine" : "all"}
            onValueChange={(value) => setMineOnly(value === "mine")}
            options={[
              { value: "all", label: "All" },
              { value: "mine", label: "Mine" },
            ]}
            className="h-9 p-[3px] shadow-sm"
            buttonClassName="h-full px-3 py-0 text-sm"
          />
          <Dropdown
            label={
              ratioFilter === "all" ? "All Ratios" : ratioLabel[ratioFilter]
            }
            options={ratioOptions}
            value={ratioFilter}
            onChange={setRatioFilter}
          />
          {canAdminUploadImages ? (
            <Button
              type="button"
              onClick={() => inputRef.current?.click()}
              className="rounded-full shadow-sm"
            >
              Upload
            </Button>
          ) : null}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            multiple
            onChange={onFileChange}
            className="hidden"
          />
        </div>
        {pendingUploads.length ? (
          <div className="mt-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-foreground">Upload details</p>
                <p className="text-xs text-muted-foreground">Confirm names before adding to the library.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={cancelPending}
                  variant="outline"
                  className="rounded-full shadow-sm"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={submitPending}
                  className="rounded-full shadow-sm"
                >
                  Add {pendingUploads.length}{" "}
                  {pendingUploads.length === 1 ? "image" : "images"}
                </Button>
              </div>
            </div>
            <div className="mt-4 space-y-3">
              {pendingUploads.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-background p-3"
                >
                  <img
                    src={item.url}
                    alt={item.title}
                    className="h-16 w-16 rounded-lg object-cover"
                  />
                  <div className="min-w-[180px] flex-1">
                    <Label className="text-xs font-medium text-muted-foreground">Name</Label>
                    <Input
                      value={item.title}
                      onChange={(event) =>
                        updatePendingTitle(item.id, event.target.value)
                      }
                      className="mt-2"
                    />
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {item.file.name}
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => removePending(item.id)}
                    variant="outline"
                    className="rounded-full shadow-sm"
                  >
                    Remove
                  </Button>
                </div>
              ))}
            </div>
          </div>
        ) : null}
        {(query ||
          genreFilter !== "all" ||
          mineOnly ||
          timeFilter !== "all" ||
          ratioFilter !== "all") && (
          <div className="mt-4">
            <Button
              type="button"
              onClick={resetFilters}
              variant="outline"
              className="rounded-full shadow-sm"
            >
              Reset filters
            </Button>
          </div>
        )}
      </div>

      <div className="columns-1 gap-1.5 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5">
        {filteredAssets.length ? (
          filteredAssets.map((asset) => (
            <figure
              key={asset.id}
              className="group mb-1.5 break-inside-avoid overflow-hidden rounded-xl border border-border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md cursor-pointer"
              onClick={() => setActiveAsset(asset)}
            >
              <div className="relative">
                <img
                  src={asset.src}
                  alt={asset.title}
                  width={asset.width}
                  height={asset.height}
                  loading="lazy"
                  className="h-auto w-full"
                />
                <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
                <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 px-4 py-3 text-xs text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-semibold text-white">
                      {asset.title}
                    </div>
                    <div className="mt-1 flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-[10px] font-semibold text-white">
                          {(asset.owner === "me" ? "You" : "Aether").slice(0, 1)}
                        </span>
                        <span className="truncate text-[11px] text-white/75">
                          {asset.owner === "me" ? "You" : "Aether"}
                        </span>
                      </div>
                      <EngagementMetrics
                        views={getAssetViews(asset)}
                        downloads={getAssetDownloads(asset)}
                        tone="onMedia"
                        showZero
                      />
                    </div>
                  </div>
                </figcaption>
              </div>
            </figure>
          ))
        ) : (
          <div className="rounded-2xl border border-dashed border-border bg-muted p-8 text-center text-sm text-muted-foreground">
            No images match those filters. Try adjusting your search or genres.
          </div>
        )}
      </div>

      {activeAsset ? (
        <div className="fixed inset-0 z-[220] flex items-center justify-center bg-black/60 p-4">
          <button
            type="button"
            className="absolute inset-0"
            onClick={closePreview}
            aria-label="Close image preview"
          />
          <div className="relative z-[221] flex h-[min(85vh,820px)] w-[min(92vw,1200px)] overflow-hidden rounded-3xl border border-border bg-[#0f0f12] shadow-2xl">
            <div className="relative flex-1">
              <img
                src={activeAsset.src}
                alt={activeAsset.title}
                className="h-full w-full object-contain"
              />
            </div>
            <aside className="w-[340px] shrink-0 border-l border-border bg-[#121316] p-5 text-sm text-white/80">
              <div className="flex items-start justify-between gap-3">
                <div>
              <h2 className="text-base font-semibold text-white">
                {activeAsset.title}
              </h2>
              <p className="mt-2 text-xs text-white/60">
                {activeAsset.tags.join(", ")}
              </p>
                </div>
                <button
                  type="button"
                  onClick={closePreview}
                  className="rounded-full border border-white/10 bg-black/40 p-2 text-white/80 hover:text-white"
                  aria-label="Close"
                >
                  âœ•
                </button>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                {activeAsset.tags.map((tag) => (
                  <span
                    key={tag}
                    className="rounded-full bg-white/10 px-2.5 py-1 text-[11px] text-white/70"
                  >
                    {tag}
                  </span>
                ))}
              </div>
              <div className="mt-5 space-y-2 text-xs text-white/60">
                <div className="flex items-center justify-between">
                  <span>Ratio</span>
                  <span className="text-white/80">{activeAsset.ratio}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Size</span>
                  <span className="text-white/80">
                    {activeAsset.width && activeAsset.height
                      ? `${activeAsset.width} Ã— ${activeAsset.height}`
                      : "Unknown"}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span>Added</span>
                  <span className="text-white/80">
                    {new Date(activeAsset.createdAt).toLocaleDateString()}
                  </span>
                </div>
              </div>
            </aside>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Dropdown<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: DropdownOption<T>[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" className="rounded-full shadow-sm">
          {label}
          <ChevronDownIcon className="size-4 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-48">
        <DropdownMenuRadioGroup
          value={value}
          onValueChange={(next) => onChange(next as T)}
        >
          {options.map((option) => (
            <DropdownMenuRadioItem key={option.value} value={option.value}>
              {option.label}
            </DropdownMenuRadioItem>
          ))}
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const getImageDimensions = (src: string) =>
  new Promise<{ width: number; height: number } | null>((resolve) => {
    const image = new Image();
    image.onload = () => resolve({ width: image.width, height: image.height });
    image.onerror = () => resolve(null);
    image.src = src;
  });

const getRatioFromDimensions = (
  dimensions: { width: number; height: number } | null
): ImageRatio => {
  if (!dimensions) return "landscape";
  if (dimensions.width === dimensions.height) return "square";
  return dimensions.width > dimensions.height ? "landscape" : "portrait";
};
