"use client";

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { ImageRatio, ImageSet, ImageVariant } from "@/lib/images-data";
import { imageSets } from "@/lib/images-data";
import { useAuth } from "@/aether/hooks/useAuth";
import { isAdminEmailClient } from "@/lib/admin-access";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SearchInput } from "@/components/ui/search-input";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { EngagementMetrics } from "@/components/ui/engagement-metrics";
import { Textarea } from "@/components/ui/textarea";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ChevronDownIcon,
  Clock3Icon,
  EyeIcon,
  XIcon,
} from "lucide-react";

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
  description: string;
  ratio: ImageRatio;
  width?: number;
  height?: number;
};

type ActiveImage = {
  set: ImageSet;
  variant: ImageVariant;
};

type LibraryAsset = {
  id: string;
  title: string;
  description?: string | null;
  tags?: string[];
  ratio?: ImageRatio | null;
  width?: number | null;
  height?: number | null;
  createdAt?: string | null;
  url?: string | null;
};

type ImagesBrowseState = {
  query: string;
  sort: SortMode;
  timeFilter: TimeFilter;
  ratioFilter: "all" | ImageRatio;
  genreFilter: string;
  mineOnly: boolean;
};

type UploadsCachePayload = {
  savedAt: number;
  uploads: ImageSet[];
  page?: number;
  hasMore?: boolean;
};

const timeOptions: DropdownOption<TimeFilter>[] = [
  { value: "all", label: "All Time" },
  { value: "trending", label: "Trending" },
  { value: "week", label: "This Week" },
  { value: "month", label: "This Month" },
  { value: "year", label: "This Year" },
];

const ratioOptions: DropdownOption<"all" | ImageRatio>[] = [
  { value: "all", label: "All Formats" },
  { value: "portrait", label: "Portrait" },
  { value: "landscape", label: "Landscape" },
  { value: "square", label: "Square" },
];

const UPLOADS_CACHE_TTL_MS = 10 * 60 * 1000;
const IMAGE_LIBRARY_PAGE_SIZE = 48;

const genresFromSets = (sets: ImageSet[]) => {
  const set = new Set<string>();
  sets.forEach((asset) => asset.tags.forEach((tag) => set.add(tag)));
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
const ratioOrder: ImageRatio[] = ["landscape", "portrait", "square"];

const sortVariants = (variants: ImageVariant[]) =>
  [...variants].sort(
    (a, b) => ratioOrder.indexOf(a.ratio) - ratioOrder.indexOf(b.ratio)
  );

const getDefaultVariant = (set: ImageSet) => sortVariants(set.variants)[0] ?? null;

const getVariantForRatio = (set: ImageSet, ratio: ImageRatio) =>
  set.variants.find((variant) => variant.ratio === ratio) ?? null;

const getSetViews = (asset: ImageSet) =>
  Math.max(0, Math.round(asset.popularity * 42));

const getSetDescription = (asset: ImageSet) => {
  const custom = asset.description?.trim();
  if (custom) return custom;
  const tags = asset.tags.slice(0, 4).join(", ");
  const source =
    asset.owner === "me"
      ? "Curated from your uploaded library."
      : "Curated from Badger's marketplace collection.";
  return `${asset.title} is a high-impact visual for landing pages, hero banners, and marketing blocks. ${source} Tags: ${tags}.`;
};

const getAspectLabel = (variant: ImageVariant) => {
  if (!variant.width || !variant.height) {
    if (variant.ratio === "portrait") return "4:5";
    if (variant.ratio === "square") return "1:1";
    return "16:9";
  }
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const factor = gcd(variant.width, variant.height);
  return `${Math.round(variant.width / factor)}:${Math.round(variant.height / factor)}`;
};

const getImageDetailHref = (variantId: string) =>
  `/images/${encodeURIComponent(variantId)}`;

const parseBrowseState = (paramsString: string): ImagesBrowseState => {
  const params = new URLSearchParams(paramsString);
  const rawSort = (params.get("sort") ?? params.get("order") ?? "").toLowerCase();
  const sort: SortMode = rawSort === "recent" ? "recent" : "popular";
  const rawTime = (params.get("time") ?? "").toLowerCase();
  const timeFilter: TimeFilter =
    rawTime === "trending" ||
    rawTime === "week" ||
    rawTime === "month" ||
    rawTime === "year"
      ? rawTime
      : "all";
  const rawRatio = (params.get("format") ?? params.get("ratio") ?? "").toLowerCase();
  const ratioFilter: "all" | ImageRatio =
    rawRatio === "portrait" || rawRatio === "landscape" || rawRatio === "square"
      ? rawRatio
      : "all";
  const query = params.get("q")?.trim() ?? "";
  const genreFilter = params.get("genre")?.trim() || "all";
  const mineOnly = params.get("filter") === "mine";
  return { query, sort, timeFilter, ratioFilter, genreFilter, mineOnly };
};

const getUploadsCacheKey = (userId?: string | null) =>
  `images.uploads:${userId ?? "anonymous"}`;

const buildImageLibraryHeaders = (accessToken?: string | null) => {
  if (!accessToken) return undefined;
  return { authorization: `Bearer ${accessToken}` };
};

const mergeUploadSets = (
  current: ImageSet[],
  incoming: ImageSet[],
  append: boolean
) => {
  const ordered = append ? [...current, ...incoming] : [...incoming, ...current];
  const seen = new Set<string>();
  return ordered.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
};

const readUploadsCache = (userId?: string | null) => {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(getUploadsCacheKey(userId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as UploadsCachePayload;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      typeof parsed.savedAt !== "number" ||
      !Array.isArray(parsed.uploads)
    ) {
      return null;
    }
    return {
      uploads: parsed.uploads,
      page:
        typeof parsed.page === "number" && Number.isFinite(parsed.page)
          ? Math.max(1, Math.trunc(parsed.page))
          : 0,
      hasMore: Boolean(parsed.hasMore),
      isFresh: now() - parsed.savedAt < UPLOADS_CACHE_TTL_MS,
    };
  } catch {
    return null;
  }
};

const writeUploadsCache = (
  userId: string | null | undefined,
  uploads: ImageSet[],
  page: number,
  hasMore: boolean
) => {
  if (typeof window === "undefined") return;
  try {
    const payload: UploadsCachePayload = {
      savedAt: now(),
      uploads,
      page,
      hasMore,
    };
    window.sessionStorage.setItem(
      getUploadsCacheKey(userId),
      JSON.stringify(payload)
    );
  } catch {}
};

type ImagesBrowserProps = {
  initialAssetId?: string | null;
  initialUploads?: ImageSet[];
  initialUploadsPage?: number;
  initialUploadsHasMore?: boolean;
};

export function ImagesBrowser({
  initialAssetId = null,
  initialUploads = [],
  initialUploadsPage = initialUploads.length ? 1 : 0,
  initialUploadsHasMore = false,
}: ImagesBrowserProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const searchParamsString = searchParams.toString();
  const initialBrowseState = useMemo(
    () => parseBrowseState(searchParamsString),
    [searchParamsString]
  );
  const { user, session } = useAuth();
  const isAdmin = useMemo(() => isAdminEmailClient(user?.email), [user?.email]);
  const canUploadImages = isAdmin;
  const [query, setQuery] = useState(initialBrowseState.query);
  const [sort, setSort] = useState<SortMode>(initialBrowseState.sort);
  const [timeFilter, setTimeFilter] = useState<TimeFilter>(initialBrowseState.timeFilter);
  const [ratioFilter, setRatioFilter] =
    useState<"all" | ImageRatio>(initialBrowseState.ratioFilter);
  const [genreFilter, setGenreFilter] = useState(initialBrowseState.genreFilter);
  const [mineOnly, setMineOnly] = useState(initialBrowseState.mineOnly);
  const [uploads, setUploads] = useState<ImageSet[]>(initialUploads);
  const [uploadsPage, setUploadsPage] = useState(initialUploadsPage);
  const [hasMoreUploads, setHasMoreUploads] = useState(initialUploadsHasMore);
  const [pendingUploads, setPendingUploads] = useState<PendingUpload[]>([]);
  const [activeImage, setActiveImage] = useState<ActiveImage | null>(null);
  const [viewsBySetId, setViewsBySetId] = useState<Record<string, number>>({});
  const [isCheckingEntitlements, setIsCheckingEntitlements] = useState(false);
  const [hasProAccess, setHasProAccess] = useState(false);
  const [isDownloading4k, setIsDownloading4k] = useState(false);
  const [detailActionMessage, setDetailActionMessage] = useState<string | null>(null);
  const [isSavingUploads, setIsSavingUploads] = useState(false);
  const [hasLoadedUploads, setHasLoadedUploads] = useState(
    Boolean(initialUploads.length || initialUploadsPage > 0)
  );
  const [isLoadingMoreUploads, setIsLoadingMoreUploads] = useState(false);
  const [supportsAutoLoad, setSupportsAutoLoad] = useState(false);

  const inputRef = useRef<HTMLInputElement>(null);
  const objectUrlsRef = useRef<string[]>([]);
  const uploadCounterRef = useRef(0);
  const missingInitialAssetRequestRef = useRef<string | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement>(null);

  const allSets = useMemo(() => [...uploads, ...imageSets], [uploads]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    setSupportsAutoLoad("IntersectionObserver" in window);
  }, []);

  const fetchUploadsPage = useCallback(
    async (nextPage: number, append: boolean) => {
      if (append) {
        setIsLoadingMoreUploads(true);
      } else {
        setHasLoadedUploads(false);
      }

      try {
        const res = await fetch(
          `/api/images?page=${nextPage}&limit=${IMAGE_LIBRARY_PAGE_SIZE}`,
          {
            headers: buildImageLibraryHeaders(session?.access_token),
          }
        );
        const json = (await res.json().catch(() => null)) as null | {
          items?: LibraryAsset[];
          hasMore?: boolean;
          page?: number;
          error?: string;
        };
        if (!res.ok) {
          setDetailActionMessage(json?.error || "Unable to load image library.");
          return false;
        }

        const items = Array.isArray(json?.items) ? json.items : [];
        const sets = items.map(mapLibraryAssetToImageSet).filter(Boolean) as ImageSet[];
        const resolvedPage =
          typeof json?.page === "number" && Number.isFinite(json.page)
            ? Math.max(1, Math.trunc(json.page))
            : nextPage;
        const resolvedHasMore = Boolean(json?.hasMore);

        setUploads((prev) => {
          const nextUploads = append ? mergeUploadSets(prev, sets, true) : sets;
          writeUploadsCache(user?.id, nextUploads, resolvedPage, resolvedHasMore);
          return nextUploads;
        });
        setUploadsPage(resolvedPage);
        setHasMoreUploads(resolvedHasMore);
        return true;
      } catch {
        setDetailActionMessage("Unable to load image library.");
        return false;
      } finally {
        setHasLoadedUploads(true);
        if (append) {
          setIsLoadingMoreUploads(false);
        }
      }
    },
    [session?.access_token, user?.id]
  );

  useEffect(() => {
    let active = true;
    missingInitialAssetRequestRef.current = null;
    setIsLoadingMoreUploads(false);

    const applyUploadsSnapshot = (nextUploads: ImageSet[], nextPage: number, nextHasMore: boolean) => {
      setUploads(nextUploads);
      setUploadsPage(nextPage);
      setHasMoreUploads(nextHasMore);
      setHasLoadedUploads(Boolean(nextUploads.length || nextPage > 0));
      writeUploadsCache(user?.id, nextUploads, nextPage, nextHasMore);
    };

    const cachedUploads = readUploadsCache(user?.id);
    if (cachedUploads?.uploads?.length && cachedUploads.isFresh) {
      applyUploadsSnapshot(
        cachedUploads.uploads,
        cachedUploads.page || initialUploadsPage,
        typeof cachedUploads.hasMore === "boolean"
          ? cachedUploads.hasMore
          : initialUploadsHasMore
      );
      return () => {
        active = false;
      };
    } else if (initialUploads.length || initialUploadsPage > 0) {
      applyUploadsSnapshot(initialUploads, initialUploadsPage, initialUploadsHasMore);
      return () => {
        active = false;
      };
    } else if (cachedUploads?.uploads?.length) {
      applyUploadsSnapshot(
        cachedUploads.uploads,
        cachedUploads.page || 0,
        Boolean(cachedUploads.hasMore)
      );
    } else {
      setUploads([]);
      setUploadsPage(0);
      setHasMoreUploads(false);
      setHasLoadedUploads(false);
    }

    if (!cachedUploads?.isFresh && !initialUploads.length) {
      void fetchUploadsPage(1, false).then((ok) => {
        if (!active || ok) return;
        setHasLoadedUploads(true);
      });
    }

    return () => {
      active = false;
    };
  }, [
    fetchUploadsPage,
    initialUploads,
    initialUploadsHasMore,
    initialUploadsPage,
    user?.id,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem("images.viewsBySetId");
      if (!raw) return;
      const parsed = JSON.parse(raw) as unknown;
      if (!parsed || typeof parsed !== "object") return;
      const record: Record<string, number> = {};
      Object.entries(parsed as Record<string, unknown>).forEach(([key, value]) => {
        if (typeof value === "number" && Number.isFinite(value) && value >= 0) {
          record[key] = Math.floor(value);
        }
      });
      setViewsBySetId(record);
    } catch {}
  }, []);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        "images.viewsBySetId",
        JSON.stringify(viewsBySetId)
      );
    } catch {}
  }, [viewsBySetId]);

  const allGenres = useMemo(() => genresFromSets(allSets), [allSets]);
  const genreOptions = useMemo(
    () => [
      { value: "all", label: "All Genres" },
      ...allGenres.map((genre) => ({ value: genre, label: genre })),
    ],
    [allGenres]
  );

  const filteredSets = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    const byQuery = (asset: ImageSet) =>
      !normalized ||
      [asset.title, ...asset.tags].some((value) =>
        value.toLowerCase().includes(normalized)
      );
    const byGenre = (asset: ImageSet) =>
      genreFilter === "all" || asset.tags.includes(genreFilter);
    const byOwner = (asset: ImageSet) => !mineOnly || asset.owner === "me";
    const byRatio = (asset: ImageSet) =>
      ratioFilter === "all" ||
      asset.variants.some((variant) => variant.ratio === ratioFilter);
    const byTime = (asset: ImageSet) =>
      withinTime(asset.createdAt, timeFilter);

    const sorted = [...allSets]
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
    allSets,
    mineOnly,
    query,
    ratioFilter,
    sort,
    timeFilter,
  ]);

  const totalCount = allSets.length;
  const gallerySets = filteredSets;

  const routeTarget = useMemo(() => {
    if (!initialAssetId) return null;
    const directSet = allSets.find(
      (set) =>
        set.id === initialAssetId ||
        set.variants.some((variant) => variant.id === initialAssetId)
    );
    if (directSet) {
      const variant =
        directSet.variants.find((entry) => entry.id === initialAssetId) ??
        getDefaultVariant(directSet);
      if (!variant) return null;
      return { set: directSet, variant };
    }
    return null;
  }, [allSets, initialAssetId]);
  const activeIndex = useMemo(() => {
    if (!activeImage) return -1;
    return gallerySets.findIndex((set) => set.id === activeImage.set.id);
  }, [activeImage, gallerySets]);

  useEffect(() => {
    return () => {
      objectUrlsRef.current.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  useEffect(() => {
    let active = true;
    setHasProAccess(false);
    if (!session?.access_token) {
      setIsCheckingEntitlements(false);
      return;
    }
    setIsCheckingEntitlements(true);

    const run = async () => {
      try {
        const response = await fetch("/api/entitlements", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
        const payload = (await response.json().catch(() => null)) as
          | null
          | {
              entitlements?: {
                isPro?: boolean;
              };
            };
        if (!response.ok || !active) return;
        setHasProAccess(Boolean(payload?.entitlements?.isPro));
      } finally {
        if (active) setIsCheckingEntitlements(false);
      }
    };

    void run();

    return () => {
      active = false;
    };
  }, [session?.access_token]);

  useEffect(() => {
    if (!detailActionMessage) return;
    const timeout = window.setTimeout(() => setDetailActionMessage(null), 2600);
    return () => window.clearTimeout(timeout);
  }, [detailActionMessage]);

  useEffect(() => {
    const parsed = parseBrowseState(searchParamsString);
    setQuery(parsed.query);
    setSort(parsed.sort);
    setTimeFilter(parsed.timeFilter);
    setRatioFilter(parsed.ratioFilter);
    setGenreFilter(parsed.genreFilter);
    setMineOnly(isAdmin ? parsed.mineOnly : false);
  }, [isAdmin, searchParamsString]);

  useEffect(() => {
    const nextParams = new URLSearchParams();
    const normalizedQuery = query.trim();
    if (normalizedQuery) nextParams.set("q", normalizedQuery);
    if (sort !== "popular") nextParams.set("sort", sort);
    if (timeFilter !== "all") nextParams.set("time", timeFilter);
    if (ratioFilter !== "all") nextParams.set("format", ratioFilter);
    if (genreFilter !== "all") nextParams.set("genre", genreFilter);
    if (isAdmin && mineOnly) nextParams.set("filter", "mine");
    const nextParamsString = nextParams.toString();
    if (nextParamsString === searchParamsString) return;
    const currentPath = pathname || "/images";
    router.replace(
      nextParamsString ? `${currentPath}?${nextParamsString}` : currentPath,
      { scroll: false }
    );
  }, [
    genreFilter,
    mineOnly,
    pathname,
    query,
    ratioFilter,
    router,
    searchParamsString,
    sort,
    timeFilter,
    isAdmin,
  ]);

  useEffect(() => {
    if (!initialAssetId) return;
    if (!routeTarget) return;
    const isSameImage =
      activeImage?.set.id === routeTarget.set.id &&
      activeImage.variant.id === routeTarget.variant.id;
    if (!isSameImage) {
      setActiveImage(routeTarget);
      setViewsBySetId((prev) => {
        const nextViews = {
          ...prev,
          [routeTarget.set.id]: (prev[routeTarget.set.id] ?? 0) + 1,
        };
        try {
          window.sessionStorage.setItem(
            "images.viewsBySetId",
            JSON.stringify(nextViews)
          );
        } catch {}
        return nextViews;
      });
    }
  }, [activeImage, initialAssetId, routeTarget]);

  useEffect(() => {
    if (!initialAssetId || routeTarget || !hasLoadedUploads) return;
    if (missingInitialAssetRequestRef.current === initialAssetId) return;
    missingInitialAssetRequestRef.current = initialAssetId;

    let active = true;
    const run = async () => {
      try {
        const res = await fetch(`/api/images?id=${encodeURIComponent(initialAssetId)}`, {
          headers: buildImageLibraryHeaders(session?.access_token),
        });
        const json = (await res.json().catch(() => null)) as null | {
          items?: LibraryAsset[];
        };
        if (!active) return;
        const item = Array.isArray(json?.items) ? json.items[0] : null;
        const set = item ? mapLibraryAssetToImageSet(item) : null;
        if (res.ok && set) {
          setUploads((prev) => {
            if (prev.some((entry) => entry.id === set.id)) {
              return prev;
            }
            const next = [set, ...prev];
            writeUploadsCache(user?.id, next, uploadsPage, hasMoreUploads);
            return next;
          });
          return;
        }
      } catch {}

      if (!active) return;
      setActiveImage(null);
      const listQuery = searchParamsString ? `?${searchParamsString}` : "";
      router.replace(`/images${listQuery}`, { scroll: false });
    };

    void run();
    return () => {
      active = false;
    };
  }, [
    hasMoreUploads,
    hasLoadedUploads,
    initialAssetId,
    routeTarget,
    router,
    searchParamsString,
    session?.access_token,
    uploadsPage,
    user?.id,
  ]);

  const handleUpload = async (file: File) => {
    if (!canUploadImages) return;

    const objectUrl = URL.createObjectURL(file);
    objectUrlsRef.current.push(objectUrl);
    const dimensions = await getImageDimensions(objectUrl);
    const ratio = getRatioFromDimensions(dimensions);
    const baseName = file.name.replace(/\.[^/.]+$/, "");
    const suggestedTitle = stripFormatHints(baseName) || baseName || "image";

    const pending: PendingUpload = {
      id: `pending-${Date.now()}-${uploadCounterRef.current++}`,
      file,
      url: objectUrl,
      title: suggestedTitle,
      description: "",
      ratio,
      width: dimensions?.width,
      height: dimensions?.height,
    };

    setPendingUploads((prev) => [pending, ...prev]);
  };

  const onFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    if (!canUploadImages) {
      event.target.value = "";
      return;
    }
    const file = event.target.files?.[0];
    if (!file) return;
    void handleUpload(file);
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

  const loadMoreUploads = useCallback(async () => {
    if (!hasMoreUploads || isLoadingMoreUploads) return;
    await fetchUploadsPage(uploadsPage + 1, true);
  }, [fetchUploadsPage, hasMoreUploads, isLoadingMoreUploads, uploadsPage]);

  useEffect(() => {
    if (!hasMoreUploads || isLoadingMoreUploads || !supportsAutoLoad) return;

    const sentinel = loadMoreSentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        void loadMoreUploads();
      },
      {
        rootMargin: "1200px 0px 800px 0px",
      }
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasMoreUploads, isLoadingMoreUploads, loadMoreUploads, supportsAutoLoad]);

  const setActiveImageWithRoute = useCallback(
    (next: ActiveImage, mode: "push" | "replace" = "push") => {
      const listQuery = searchParamsString ? `?${searchParamsString}` : "";
      const target = `${getImageDetailHref(next.variant.id)}${listQuery}`;
      const current = `${pathname}${listQuery}`;
      if (current === target) return;
      if (!initialAssetId && mode === "push" && pathname === "/images") {
        router.push(target, { scroll: false });
        return;
      }
      setActiveImage(next);
      setViewsBySetId((prev) => {
        const nextViews = {
          ...prev,
          [next.set.id]: (prev[next.set.id] ?? 0) + 1,
        };
        try {
          window.sessionStorage.setItem(
            "images.viewsBySetId",
            JSON.stringify(nextViews)
          );
        } catch {}
        return nextViews;
      });
      if (mode === "replace") {
        router.replace(target, { scroll: false });
        return;
      }
      router.push(target, { scroll: false });
    },
    [initialAssetId, pathname, router, searchParamsString]
  );

  const openImage = useCallback(
    (set: ImageSet, variant: ImageVariant) => {
      setActiveImageWithRoute({ set, variant }, "push");
    },
    [setActiveImageWithRoute]
  );

  const closePreview = useCallback(() => {
    setActiveImage(null);
    if (!initialAssetId) return;
    if (typeof window !== "undefined" && window.history.length > 1) {
      router.back();
      return;
    }
    const listQuery = searchParamsString ? `?${searchParamsString}` : "";
    router.push(`/images${listQuery}`, { scroll: false });
  }, [initialAssetId, router, searchParamsString]);

  const handleDownload4k = useCallback(async () => {
    if (!activeImage || isDownloading4k) return;
    if (!user) {
      window.location.href = "/studio";
      return;
    }
    if (isCheckingEntitlements) return;
    if (!hasProAccess) {
      window.location.href = "/pricing";
      return;
    }

    const downloadUrl = to4kImageSource(activeImage.variant.src);
    setIsDownloading4k(true);
    setDetailActionMessage(null);
    try {
      const response = await fetch(downloadUrl, { cache: "no-store" });
      if (!response.ok) {
        throw new Error("Unable to download image.");
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `${toFileSafeName(activeImage.set.title)}-4k.jpg`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
      setDetailActionMessage("Download started.");
    } catch {
      window.open(downloadUrl, "_blank", "noopener,noreferrer");
      setDetailActionMessage("Opened image in a new tab. Save it from there.");
    } finally {
      setIsDownloading4k(false);
    }
  }, [
    activeImage,
    hasProAccess,
    isCheckingEntitlements,
    isDownloading4k,
    user,
  ]);

  const handleRemixImage = useCallback(() => {
    setDetailActionMessage("Remix Image is coming soon.");
  }, []);

  const handleRemoveBackground = useCallback(() => {
    setDetailActionMessage("Remove BG is coming soon.");
  }, []);

  useEffect(() => {
    if (!activeImage || !initialAssetId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closePreview();
        return;
      }
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "ArrowLeft" && activeIndex > 0) {
        event.preventDefault();
        const previousSet = gallerySets[activeIndex - 1];
        if (!previousSet) return;
        const variant = getDefaultVariant(previousSet);
        if (!variant) return;
        setActiveImageWithRoute({ set: previousSet, variant }, "replace");
      }
      if (event.key === "ArrowRight" && activeIndex < gallerySets.length - 1) {
        event.preventDefault();
        const nextSet = gallerySets[activeIndex + 1];
        if (!nextSet) return;
        const variant = getDefaultVariant(nextSet);
        if (!variant) return;
        setActiveImageWithRoute({ set: nextSet, variant }, "replace");
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    activeImage,
    activeIndex,
    closePreview,
    gallerySets,
    initialAssetId,
    setActiveImageWithRoute,
  ]);

  const updatePendingTitle = (id: string, title: string) => {
    setPendingUploads((prev) =>
      prev.map((item) => (item.id === id ? { ...item, title } : item))
    );
  };

  const updatePendingDescription = (id: string, description: string) => {
    setPendingUploads((prev) =>
      prev.map((item) => (item.id === id ? { ...item, description } : item))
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

  const submitPendingToLibrary = async () => {
    if (!pendingUploads.length) return;
    if (!canUploadImages) return;
    if (!session?.access_token) {
      window.location.href = "/studio";
      return;
    }
    if (isSavingUploads) return;

    setIsSavingUploads(true);
    setDetailActionMessage(null);

    try {
      const created: ImageSet[] = [];
      const failures: string[] = [];

      for (const item of pendingUploads) {
        const fd = new FormData();
        fd.set("file", item.file);
        fd.set("title", item.title);
        fd.set("description", item.description);
        fd.set("ratio", item.ratio);
        if (typeof item.width === "number") fd.set("width", String(item.width));
        if (typeof item.height === "number") fd.set("height", String(item.height));
        fd.set("tags", "uploaded");

        const res = await fetch("/api/images", {
          method: "POST",
          headers: { authorization: `Bearer ${session.access_token}` },
          body: fd,
        });

        const json = (await res.json().catch(() => null)) as null | (LibraryAsset & { error?: string });
        if (!res.ok || !json?.id || !json?.url) {
          failures.push(json?.error || `Failed to upload ${item.file.name || "image"}.`);
          continue;
        }

        created.push({
          id: String(json.id),
          title: String(json.title || "image"),
          description: json.description || undefined,
          tags: Array.isArray(json.tags) && json.tags.length ? json.tags : ["uploaded"],
          createdAt: String(json.createdAt || new Date().toISOString()),
          popularity: 0,
          owner: "me" as const,
          variants: [
            {
              id: String(json.id),
              src: String(json.url),
              ratio: (json.ratio as ImageRatio | null) || item.ratio,
              width: typeof json.width === "number" ? json.width : item.width,
              height: typeof json.height === "number" ? json.height : item.height,
            },
          ],
        });
      }

      if (created.length) {
        setUploads((prev) => {
          const next = mergeUploadSets(prev, created, false);
          writeUploadsCache(user?.id, next, uploadsPage, hasMoreUploads);
          return next;
        });
        setMineOnly(true);
      }

      // Cleanup object URLs for pending previews.
      pendingUploads.forEach((item) => {
        try {
          URL.revokeObjectURL(item.url);
        } catch {}
      });
      objectUrlsRef.current = objectUrlsRef.current.filter(
        (url) => !pendingUploads.some((item) => item.url === url)
      );
      setPendingUploads([]);

      if (failures.length) {
        setDetailActionMessage(failures[0]);
      }
    } finally {
      setIsSavingUploads(false);
    }
  };

  const activeImageModal =
    activeImage && typeof document !== "undefined"
      ? createPortal(
          <div className="images-browser__modal fixed inset-0 z-[220] bg-black/75 p-4 backdrop-blur-[1px]">
            <button
              type="button"
              className="absolute inset-0"
              onClick={closePreview}
              aria-label="Close image preview"
            />
            <div className="images-browser__modal-frame relative z-[221] mx-auto flex h-[min(92vh,920px)] w-[min(97vw,1520px)] flex-col overflow-hidden rounded-2xl border border-white/10 bg-black shadow-[0_30px_120px_rgba(0,0,0,0.75)] lg:flex-row">
              <div className="images-browser__modal-media relative min-h-[320px] flex-1 bg-[#06080d]">
                <img
                  src={activeImage.variant.src}
                  alt={activeImage.set.title}
                  className="h-full w-full object-contain"
                />
              </div>
              <aside className="images-browser__detail flex w-full shrink-0 flex-col border-t border-white/10 bg-[#070707] p-5 text-sm text-white/80 lg:w-[340px] lg:border-l lg:border-t-0">
                <div className="flex min-h-0 flex-1 flex-col">
                  <h2 className="images-browser__detail-title text-xl font-semibold leading-tight text-white">
                    {activeImage.set.title}
                  </h2>
                  <p className="images-browser__detail-description mt-4 text-sm leading-6 text-white/65">
                    {getSetDescription(activeImage.set)}
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {activeImage.set.tags.map((tag) => (
                      <span
                        key={tag}
                        className="images-browser__detail-tag rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-white/70"
                      >
                        {tag}
                      </span>
                    ))}
                  </div>

                  <div className="mt-6 space-y-2.5">
                    <DetailAction
                      label={isDownloading4k ? "Downloading..." : "Download 4K"}
                      description="Commercial use available for Pro users."
                      onClick={() => void handleDownload4k()}
                      disabled={isDownloading4k || isCheckingEntitlements}
                    />
                    <DetailAction
                      label="Remix Image"
                      description="Coming soon."
                      onClick={handleRemixImage}
                      disabled
                      badgeLabel="Soon"
                    />
                    <DetailAction
                      label="Remove BG"
                      description="Coming soon."
                      onClick={handleRemoveBackground}
                      disabled
                      badgeLabel="Soon"
                    />
                  </div>
                  {isCheckingEntitlements ? (
                    <p className="mt-3 text-[11px] text-white/50">Checking your plan...</p>
                  ) : null}
                  {!user ? (
                    <p className="mt-3 text-[11px] text-white/50">
                      Sign in to use Pro image actions.
                    </p>
                  ) : null}
                  {detailActionMessage ? (
                    <p className="images-browser__detail-message mt-3 text-[11px] text-white/60">
                      {detailActionMessage}
                    </p>
                  ) : null}

                  <div className="images-browser__detail-meta mt-auto border-t border-white/10 pt-4">
                    <a
                      href="#"
                      onClick={(event) => event.preventDefault()}
                      className="images-browser__detail-author text-sm font-medium text-white/85 underline decoration-white/30 underline-offset-4"
                    >
                      by {activeImage.set.owner === "me" ? "You" : "Badger"}
                    </a>
                    <div className="images-browser__detail-stats mt-3 flex flex-wrap items-center gap-3 text-xs text-white/60">
                      <span className="inline-flex items-center gap-1.5">
                        <EyeIcon className="size-3.5" />
                        {getSetViews(activeImage.set) + (viewsBySetId[activeImage.set.id] ?? 0)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <Clock3Icon className="size-3.5" />
                        {ratioLabel[activeImage.variant.ratio]} (
                        {getAspectLabel(activeImage.variant)})
                      </span>
                      <span>
                        {activeImage.variant.width && activeImage.variant.height
                          ? `${activeImage.variant.width} x ${activeImage.variant.height}`
                          : "Unknown size"}
                      </span>
                    </div>
                  </div>
                </div>
              </aside>
              <button
                type="button"
                onClick={closePreview}
                className="images-browser__modal-close absolute right-4 top-4 rounded-full border border-white/15 bg-black/45 p-2 text-white/80 transition hover:bg-black/60 hover:text-white"
                aria-label="Close"
              >
                <XIcon className="size-4" />
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div className="images-browser space-y-6">
      <div className="images-browser__toolbar rounded-3xl border border-border bg-card p-4">
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder={`Search ${totalCount} images...`}
            containerClassName="images-browser__search min-w-[200px] flex-[1_1_280px] md:max-w-[420px]"
          />
          <span className="images-browser__summary px-2 text-xs text-muted-foreground">
            Showing {gallerySets.length} of {totalCount}
          </span>
          <SegmentedControl
            value={sort}
            onValueChange={setSort}
            options={[
              { value: "popular", label: "Popular" },
              { value: "recent", label: "Recent" },
            ]}
            className="images-browser__segmented h-9 p-[3px] shadow-sm"
            buttonClassName="images-browser__segmented-btn h-full px-3 py-0 text-sm"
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
          <Button
            type="button"
            variant="outline"
            className="images-browser__explore-btn rounded-full shadow-sm"
          >
            Explore
          </Button>
          {isAdmin ? (
            <SegmentedControl
              value={mineOnly ? "mine" : "all"}
              onValueChange={(value) => setMineOnly(value === "mine")}
              options={[
                { value: "all", label: "All" },
                { value: "mine", label: "Mine" },
              ]}
              className="images-browser__segmented h-9 p-[3px] shadow-sm"
              buttonClassName="images-browser__segmented-btn h-full px-3 py-0 text-sm"
            />
          ) : null}
          <Dropdown
            label={
              ratioFilter === "all" ? "All Formats" : ratioLabel[ratioFilter]
            }
            options={ratioOptions}
            value={ratioFilter}
            onChange={setRatioFilter}
          />
          {canUploadImages ? (
            <Button
              type="button"
              onClick={() => inputRef.current?.click()}
              disabled={isSavingUploads}
              className="images-browser__upload-btn rounded-full shadow-sm"
            >
              {isSavingUploads ? "Saving..." : "Upload"}
            </Button>
          ) : null}
          <input ref={inputRef} type="file" accept="image/*" onChange={onFileChange} className="hidden" />
        </div>

        {pendingUploads.length ? (
          <div className="images-browser__pending mt-4 rounded-2xl border border-border bg-card p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="images-browser__pending-title text-sm font-semibold text-foreground">
                  Upload details
                </p>
                <p className="text-xs text-muted-foreground">Confirm names before adding to the library.</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  onClick={cancelPending}
                  variant="outline"
                  className="images-browser__pending-cancel rounded-full shadow-sm"
                >
                  Cancel
                </Button>
                <Button
                  type="button"
                  onClick={() => void submitPendingToLibrary()}
                  disabled={isSavingUploads}
                  className="images-browser__pending-add rounded-full shadow-sm"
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
                  className="images-browser__pending-item flex flex-wrap items-center gap-3 rounded-xl border border-border bg-background p-3"
                >
                  <img
                    src={item.url}
                    alt={item.title}
                    className="images-browser__pending-thumb h-16 w-16 rounded-lg object-cover"
                  />
                  <div className="min-w-[180px] flex-1">
                    <Label className="text-xs font-medium text-muted-foreground">
                      Name
                    </Label>
                    <Input
                      value={item.title}
                      onChange={(event) =>
                        updatePendingTitle(item.id, event.target.value)
                      }
                      className="mt-2"
                    />
                    <Label className="mt-3 block text-xs font-medium text-muted-foreground">
                      Description
                    </Label>
                    <Textarea
                      value={item.description}
                      onChange={(event) =>
                        updatePendingDescription(item.id, event.target.value)
                      }
                      placeholder="Add a short description..."
                      className="mt-2 min-h-[72px] resize-y"
                    />
                    <p className="mt-1 text-[10px] text-muted-foreground">
                      {item.file.name}
                    </p>
                  </div>
                  <Button
                    type="button"
                    onClick={() => removePending(item.id)}
                    variant="outline"
                    className="images-browser__pending-remove rounded-full shadow-sm"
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
              className="images-browser__reset-btn rounded-full shadow-sm"
            >
              Reset filters
            </Button>
          </div>
        )}
      </div>

      <div className="columns-1 gap-1.5 sm:columns-2 lg:columns-3 xl:columns-4 2xl:columns-5">
        {gallerySets.length ? (
          gallerySets.map((set) => {
            const variant =
              ratioFilter === "all"
                ? getDefaultVariant(set)
                : getVariantForRatio(set, ratioFilter) ?? getDefaultVariant(set);
            if (!variant) return null;
            const views = getSetViews(set) + (viewsBySetId[set.id] ?? 0);
            const ownerLabel = set.owner === "me"
              ? (isAdmin ? "You" : "Badger")
              : "Badger";

            return (
              <ImageSetCard
                key={set.id}
                set={set}
                variant={variant}
                views={views}
                onOpen={() => openImage(set, variant)}
                ownerLabel={ownerLabel}
              />
            );
          })
        ) : (
          <div className="images-browser__empty rounded-2xl border border-dashed border-border bg-muted p-8 text-center text-sm text-muted-foreground">
            No images match those filters. Try adjusting your search or genres.
          </div>
        )}
      </div>

      {hasMoreUploads ? (
        <div
          ref={loadMoreSentinelRef}
          className="flex min-h-16 items-center justify-center"
        >
          {supportsAutoLoad ? (
            <div className="text-xs text-muted-foreground">
              {isLoadingMoreUploads ? "Loading more images..." : "Loading more as you scroll..."}
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              onClick={() => void loadMoreUploads()}
              disabled={isLoadingMoreUploads}
              className="rounded-full shadow-sm"
            >
              {isLoadingMoreUploads ? "Loading more..." : "Load more library images"}
            </Button>
          )}
        </div>
      ) : null}

      {activeImageModal}
    </div>
  );
}

function ImageSetCard({
  set,
  variant,
  views,
  onOpen,
  ownerLabel,
}: {
  set: ImageSet;
  variant: ImageVariant;
  views: number;
  onOpen: () => void;
  ownerLabel: string;
}) {
  const ownerLabelSafe = String(ownerLabel || "Badger");
  return (
    <figure className="images-card group mb-1.5 break-inside-avoid overflow-hidden rounded-xl border border-border bg-card shadow-sm transition hover:-translate-y-0.5 hover:shadow-md">
      <div className="relative">
        <div className="images-card__media relative cursor-pointer" onClick={onOpen}>
          <img
            src={variant.src}
            alt={set.title}
            width={variant.width}
            height={variant.height}
            loading="lazy"
            className="images-card__img h-auto w-full"
          />

          <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/70 via-black/10 to-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100" />
          <figcaption className="pointer-events-none absolute inset-x-0 bottom-0 px-4 py-3 text-xs text-white opacity-0 transition-opacity duration-200 group-hover:opacity-100">
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-white">
                {set.title}
              </div>
              <div className="mt-1 flex items-center justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2">
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/15 text-[10px] font-semibold text-white">
                    {ownerLabelSafe.slice(0, 1)}
                  </span>
                  <span className="truncate text-[11px] text-white/75">
                    {ownerLabelSafe}
                  </span>
                </div>
                <EngagementMetrics views={views} tone="onMedia" />
              </div>
            </div>
          </figcaption>
        </div>
      </div>
    </figure>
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
        <Button variant="outline" className="images-browser__select rounded-full shadow-sm">
          {label}
          <ChevronDownIcon className="size-4 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="images-browser__dropdown-content min-w-48">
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

function DetailAction({
  label,
  description,
  onClick,
  disabled,
  badgeLabel = "Pro",
}: {
  label: string;
  description: string;
  onClick: () => void;
  disabled?: boolean;
  badgeLabel?: string;
}) {
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        className="images-browser__detail-action-btn min-w-[116px] rounded-md border border-white/10 bg-white/[0.04] px-3 py-2 text-left text-xs font-medium text-white transition hover:bg-white/[0.08] disabled:cursor-not-allowed disabled:border-white/5 disabled:bg-white/[0.02] disabled:text-white/45"
      >
        {label}
        <span className="images-browser__detail-action-badge ml-2 rounded-sm border border-white/20 bg-black/60 px-1.5 py-[1px] text-[9px] uppercase tracking-[0.12em] text-white/70">
          {badgeLabel}
        </span>
      </button>
      <p
        className={
          disabled
            ? "images-browser__detail-action-desc text-[11px] leading-4 text-white/35"
            : "images-browser__detail-action-desc text-[11px] leading-4 text-white/45"
        }
      >
        {description}
      </p>
    </div>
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

const toFileSafeName = (value: string) =>
  String(value || "image")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "image";

const stripFormatHints = (value: string) =>
  String(value || "")
    .replace(/\.[^/.]+$/, "")
    .replace(/[_-]+/g, " ")
    .replace(/\b(?:landscape|portrait|square|horizontal|vertical|wide|tall)\b/gi, " ")
    .replace(/\b\d{2,5}\s*[xX]\s*\d{2,5}\b/g, " ")
    .replace(/\b(?:1\s*[:x]\s*1|4\s*[:x]\s*5|5\s*[:x]\s*4|16\s*[:x]\s*9|9\s*[:x]\s*16)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

const to4kImageSource = (src: string) => {
  try {
    const url = new URL(src);
    if (url.hostname.includes("unsplash.com")) {
      url.searchParams.set("w", "3840");
      url.searchParams.set("fit", "max");
      url.searchParams.set("auto", "format");
    }
    return url.toString();
  } catch {
    return src;
  }
};

const mapLibraryAssetToImageSet = (item: LibraryAsset): ImageSet | null => {
  const id = String(item.id || "").trim();
  const src = String(item.url || "").trim();
  if (!id || !src) return null;
  const ratio = (item.ratio as ImageRatio | null) || "landscape";
  return {
    id,
    title: String(item.title || "image"),
    description: item.description || undefined,
    tags: Array.isArray(item.tags) && item.tags.length ? item.tags : ["uploaded"],
    createdAt: String(item.createdAt || new Date().toISOString()),
    popularity: 0,
    owner: "me" as const,
    variants: [
      {
        id,
        src,
        ratio,
        width: typeof item.width === "number" ? item.width : undefined,
        height: typeof item.height === "number" ? item.height : undefined,
      },
    ],
  } satisfies ImageSet;
};

