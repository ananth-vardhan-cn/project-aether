"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useWindowVirtualizer } from "@tanstack/react-virtual";
import { Loader2, Monitor, Smartphone, Sparkles, Tablet, Upload, X } from "lucide-react";
import {
  COMPONENT_CATEGORY_OPTIONS,
  normalizeComponentCategory,
  type ComponentCategory,
  type ComponentDetail,
  type ComponentSummary,
} from "@/lib/components-types";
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
import { ISOLATED_PREVIEW_IFRAME_SANDBOX } from "@/lib/isolated-preview";

type ComponentsBrowserProps = {
  initialItems: ComponentSummary[];
  initialHasMore?: boolean;
  initialQuery?: string;
};

const PAGE_SIZE = 30;
const COMPONENTS_QUERY_CACHE_PREFIX = "components:list:";
const COMPONENTS_RETURN_CONTEXT_KEY = "components:return-context";
const COMPONENTS_RESTORE_SCROLL_KEY = "components:restore-scroll";
const COMPONENT_BROWSE_CATEGORY_OPTIONS = COMPONENT_CATEGORY_OPTIONS.filter(
  (option) => option.value !== "other"
);
type SortKey = (typeof BROWSER_SORT_OPTIONS)[number]["value"];
type TimeKey = (typeof BROWSER_TIME_OPTIONS)[number]["value"];
const COMPONENTS_GRID_GAP_PX = 12; // gap-3

function buildBackgroundVideoDraftDoc(videoUrl?: string | null) {
  const safeVideoUrl = String(videoUrl || "")
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <style>
      :root { color-scheme: dark; }
      * { box-sizing: border-box; }
      body {
        margin: 0;
        min-height: 100vh;
        background: #05070b;
        color: #f8fafc;
        font-family: Inter, ui-sans-serif, system-ui, sans-serif;
      }
      .shell {
        position: relative;
        min-height: 100vh;
        overflow: hidden;
        background: linear-gradient(180deg, #05070b 0%, #09111d 100%);
      }
      video, .empty {
        position: absolute;
        inset: 0;
        width: 100%;
        height: 100%;
      }
      video { object-fit: cover; }
      .empty {
        display: grid;
        place-items: center;
        background:
          radial-gradient(circle at 20% 20%, rgba(59,130,246,0.18), transparent 32%),
          radial-gradient(circle at 72% 30%, rgba(148,163,184,0.16), transparent 28%),
          linear-gradient(180deg, #07101a 0%, #05070b 100%);
        color: rgba(226,232,240,0.72);
        text-transform: uppercase;
        letter-spacing: 0.22em;
        font-size: 12px;
        font-weight: 700;
      }
      .veil {
        position: absolute;
        inset: 0;
        background: linear-gradient(180deg, rgba(5,7,11,0.08), rgba(5,7,11,0.58) 64%, rgba(5,7,11,0.92));
      }
      .copy {
        position: relative;
        z-index: 1;
        display: flex;
        min-height: 100vh;
        align-items: flex-end;
        padding: 48px;
      }
      .eyebrow {
        margin: 0 0 14px;
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.24em;
        text-transform: uppercase;
        color: rgba(226,232,240,0.72);
      }
      h1 {
        margin: 0;
        font-size: clamp(2.6rem, 7vw, 5.2rem);
        line-height: 0.98;
      }
      p {
        margin: 18px 0 0;
        max-width: 520px;
        font-size: 16px;
        line-height: 1.65;
        color: rgba(226,232,240,0.78);
      }
    </style>
  </head>
  <body>
    <section class="shell">
      ${safeVideoUrl ? `<video autoplay muted loop playsinline preload="metadata" src="${safeVideoUrl}"></video>` : '<div class="empty">Upload a background video</div>'}
      <div class="veil"></div>
      <div class="copy">
        <div>
          <div class="eyebrow">Background Video</div>
          <h1>Motion-ready backdrop preset</h1>
          <p>This draft preview shows how the uploaded video will behave when someone applies it from the editor background picker.</p>
        </div>
      </div>
    </section>
  </body>
</html>`;
}

export function ComponentsBrowser({
  initialItems,
  initialHasMore,
  initialQuery = "",
}: ComponentsBrowserProps) {
  const { user, session } = useAuth();
  const [items, setItems] = useState<ComponentSummary[]>(initialItems);
  const [query, setQuery] = useState(initialQuery);
  const [selectedCategory, setSelectedCategory] = useState<ComponentCategory | null>(null);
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
  const hasRestoredScrollRef = useRef(false);

  const [publishOpen, setPublishOpen] = useState(false);
  const [publishTitle, setPublishTitle] = useState("");
  const [publishDescription, setPublishDescription] = useState("");
  const [publishCategory, setPublishCategory] = useState<ComponentCategory>("other");
  const [publishBackgroundMode, setPublishBackgroundMode] = useState<"code" | "video">("code");
  const [publishTagInput, setPublishTagInput] = useState("");
  const [publishTagList, setPublishTagList] = useState<string[]>([]);
  const [publishCode, setPublishCode] = useState("");
  const [publishPreviewViewport, setPublishPreviewViewport] = useState<"desktop" | "tablet" | "mobile">("desktop");
  const [publishPreviewTheme, setPublishPreviewTheme] = useState<"white" | "black">("black");
  const [publishRemixName, setPublishRemixName] = useState("");
  const [publishRemixUrl, setPublishRemixUrl] = useState("");
  const [publishBackgroundVideo, setPublishBackgroundVideo] = useState<File | null>(null);
  const [publishThumbnail, setPublishThumbnail] = useState<File | null>(null);
  const [publishThumbnailSource, setPublishThumbnailSource] = useState<"auto" | "manual" | null>(null);
  const [isGeneratingThumbnail, setIsGeneratingThumbnail] = useState(false);
  const [publishThumbnailError, setPublishThumbnailError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [isAutoFilling, setIsAutoFilling] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);
  const publishBackgroundVideoRef = useRef<HTMLInputElement | null>(null);
  const publishThumbnailRef = useRef<HTMLInputElement | null>(null);
  const publishCaptureRequestIdRef = useRef(0);
  const publishGeneratedPreviewKeyRef = useRef<string | null>(null);
  const fetchRequestIdRef = useRef(0);
  const mediaReadyCache = useMemo(() => new Set<string>(), []);
  const skipInitialFetchRef = useRef(true);
  const initialPrefetchDoneRef = useRef(false);
  const isPublishBackgroundVideoMode = publishCategory === "background" && publishBackgroundMode === "video";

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
  }, [buildQueryString, initialHasMore]);

  useEffect(() => {
    if (hasRestoredScrollRef.current) return;
    if (typeof window === "undefined") return;
    const shouldRestore = window.sessionStorage.getItem(
      COMPONENTS_RESTORE_SCROLL_KEY
    );
    if (!shouldRestore) return;
    const raw = window.sessionStorage.getItem(COMPONENTS_RETURN_CONTEXT_KEY);
    if (!raw) {
      window.sessionStorage.removeItem(COMPONENTS_RESTORE_SCROLL_KEY);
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
      window.sessionStorage.removeItem(COMPONENTS_RESTORE_SCROLL_KEY);
      window.requestAnimationFrame(() => {
        window.scrollTo({ top: Math.max(0, scrollY), left: 0, behavior: "auto" });
      });
    } catch {
      window.sessionStorage.removeItem(COMPONENTS_RESTORE_SCROLL_KEY);
      hasRestoredScrollRef.current = true;
    }
  }, [items.length]);

  const openPublish = () => {
    if (!user) {
      setPublishError("Sign in to publish components.");
      return;
    }
    setPublishError(null);
    setPublishThumbnailError(null);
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
    if (isPublishBackgroundVideoMode) {
      setPublishError("Video background uploads use the uploaded file instead of pasted code.");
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
        category?: string;
        error?: string;
      };

      if (!res.ok) throw new Error(body?.error || "Auto-fill failed.");

      setPublishTitle(String(body?.title || "").trim());
      setPublishDescription(String(body?.description || "").trim());
      setPublishCategory(normalizeComponentCategory(body?.category));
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
    if (!publishCode.trim() && !isPublishBackgroundVideoMode) {
      setPublishError("Code is required.");
      return;
    }
    if (isPublishBackgroundVideoMode && !publishBackgroundVideo) {
      setPublishError("Background video file is required.");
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
      form.set("tags", publishTagList.join(","));
      form.set("code", publishCode);
      form.set("background_mode", isPublishBackgroundVideoMode ? "video" : "code");
      if (isPublishBackgroundVideoMode && publishBackgroundVideo) {
        form.set("background_video", publishBackgroundVideo);
      }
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
      setPublishCategory("other");
      setPublishBackgroundMode("code");
      setPublishTagInput("");
      setPublishTagList([]);
      setPublishCode("");
      setPublishPreviewViewport("desktop");
      setPublishPreviewTheme("black");
      setPublishRemixName("");
      setPublishRemixUrl("");
      setPublishBackgroundVideo(null);
      setPublishThumbnail(null);
      setPublishThumbnailSource(null);
      setPublishThumbnailError(null);
      publishGeneratedPreviewKeyRef.current = null;
      setPublishing(false);
      invalidateClientQueryCacheByPrefix(COMPONENTS_QUERY_CACHE_PREFIX);
      await fetchPage(1, false);
    } catch (err: unknown) {
      setPublishError(err instanceof Error ? err.message : "Publish failed.");
      setPublishing(false);
    }
  };

  const publishBackgroundVideoPreviewUrl = useMemo(
    () => (publishBackgroundVideo ? URL.createObjectURL(publishBackgroundVideo) : null),
    [publishBackgroundVideo]
  );
  const publishPreviewDoc = useMemo(
    () =>
      isPublishBackgroundVideoMode
        ? buildBackgroundVideoDraftDoc(publishBackgroundVideoPreviewUrl)
        : buildComponentSrcDoc({
            code: publishCode,
            stage: publishPreviewTheme === "black" ? "dark" : "light",
          }),
    [isPublishBackgroundVideoMode, publishBackgroundVideoPreviewUrl, publishCode, publishPreviewTheme]
  );
  const publishThumbnailPreviewUrl = useMemo(
    () => (publishThumbnail ? URL.createObjectURL(publishThumbnail) : null),
    [publishThumbnail]
  );
  const publishPreviewCaptureKey = useMemo(
    () =>
      JSON.stringify({
        doc: publishPreviewDoc,
        viewport: publishPreviewViewport,
        theme: publishPreviewTheme,
      }),
    [publishPreviewDoc, publishPreviewTheme, publishPreviewViewport]
  );
  const isAutoThumbnailCurrent =
    publishThumbnailSource !== "auto" ||
    publishGeneratedPreviewKeyRef.current === publishPreviewCaptureKey;
  const publishDisabledReason = useMemo(() => {
    if (publishing) return "Creating component...";
    if (isGeneratingThumbnail) {
      return isPublishBackgroundVideoMode
        ? "Generating poster..."
        : "Generating poster image automatically...";
    }
    if (!publishTitle.trim()) return "Add a title to continue.";
    if (isPublishBackgroundVideoMode && !publishBackgroundVideo) {
      return "Upload a background video to continue.";
    }
    if (!publishThumbnail) {
      return isPublishBackgroundVideoMode
        ? "Upload a poster image to continue."
        : "Wait for the poster image to generate or upload one manually.";
    }
    if (!isPublishBackgroundVideoMode && !publishCode.trim()) {
      return "Paste component code to continue.";
    }
    if (!isPublishBackgroundVideoMode && !isAutoThumbnailCurrent) {
      return "Wait for the poster refresh to finish.";
    }
    return null;
  }, [
    isAutoThumbnailCurrent,
    isGeneratingThumbnail,
    isPublishBackgroundVideoMode,
    publishBackgroundVideo,
    publishThumbnail,
    publishTitle,
    publishCode,
    publishing,
  ]);
  const isPublishDisabled = Boolean(publishDisabledReason);

  const captureComponentPreview = useCallback(async (options?: { force?: boolean }) => {
    if (!publishOpen || !publishCode.trim() || isPublishBackgroundVideoMode) return;
    if (!session?.access_token) {
      setPublishError("Sign in to generate a component preview.");
      return;
    }
    if (publishThumbnailSource === "manual" && !options?.force) return;

    const requestId = publishCaptureRequestIdRef.current + 1;
    publishCaptureRequestIdRef.current = requestId;
    setIsGeneratingThumbnail(true);
    setPublishThumbnailError(null);

    try {
      const viewport =
        publishPreviewViewport === "mobile"
          ? { width: 430, height: 900 }
          : publishPreviewViewport === "tablet"
          ? { width: 960, height: 900 }
          : { width: 1440, height: 900 };

      const response = await fetch("/api/preview-capture", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({
          html: publishPreviewDoc,
          title: publishTitle.trim() || "Component preview",
          viewportWidth: viewport.width,
          viewportHeight: viewport.height,
        }),
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as null | { error?: string };
        throw new Error(payload?.error || "Failed to generate preview image.");
      }

      const blob = await response.blob();
      if (publishCaptureRequestIdRef.current !== requestId) return;
      const nextFile = new File([blob], "component-preview.webp", { type: "image/webp" });
      setPublishThumbnail(nextFile);
      setPublishThumbnailSource("auto");
      publishGeneratedPreviewKeyRef.current = publishPreviewCaptureKey;
    } catch (err: unknown) {
      if (publishCaptureRequestIdRef.current !== requestId) return;
      setPublishThumbnailError(err instanceof Error ? err.message : "Failed to generate preview image.");
    } finally {
      if (publishCaptureRequestIdRef.current === requestId) {
        setIsGeneratingThumbnail(false);
      }
    }
  }, [isPublishBackgroundVideoMode, publishCode, publishOpen, publishPreviewCaptureKey, publishPreviewDoc, publishPreviewViewport, publishThumbnailSource, publishTitle, session?.access_token]);

  useEffect(() => {
    if (!publishOpen) return;
    if (isPublishBackgroundVideoMode) return;
    if (publishThumbnailSource !== "auto") return;
    if (publishGeneratedPreviewKeyRef.current === publishPreviewCaptureKey) return;
    setPublishThumbnail(null);
    setPublishThumbnailError(null);
  }, [isPublishBackgroundVideoMode, publishOpen, publishPreviewCaptureKey, publishThumbnailSource]);

  useEffect(() => {
    if (!publishOpen || !publishCode.trim() || isPublishBackgroundVideoMode) return;
    if (publishThumbnailSource === "manual") return;

    const handle = window.setTimeout(() => {
      void captureComponentPreview();
    }, 700);

    return () => window.clearTimeout(handle);
  }, [captureComponentPreview, isPublishBackgroundVideoMode, publishCode, publishOpen, publishPreviewDoc, publishPreviewViewport, publishThumbnailSource]);

  useEffect(() => {
    if (publishCode.trim() || isPublishBackgroundVideoMode) return;
    if (publishThumbnailSource !== "auto") return;
    setPublishThumbnail(null);
    setPublishThumbnailSource(null);
    setPublishThumbnailError(null);
    publishGeneratedPreviewKeyRef.current = null;
  }, [isPublishBackgroundVideoMode, publishCode, publishThumbnailSource]);

  useEffect(() => {
    if (!isPublishBackgroundVideoMode) return;
    if (publishThumbnailSource !== "auto") return;
    setPublishThumbnail(null);
    setPublishThumbnailSource(null);
    setPublishThumbnailError(null);
    publishGeneratedPreviewKeyRef.current = null;
  }, [isPublishBackgroundVideoMode, publishThumbnailSource]);

  useEffect(() => {
    if (publishCategory === "background") return;
    setPublishBackgroundMode("code");
    setPublishBackgroundVideo(null);
  }, [publishCategory]);

  useEffect(() => {
    return () => {
      if (publishBackgroundVideoPreviewUrl) {
        URL.revokeObjectURL(publishBackgroundVideoPreviewUrl);
      }
      if (publishThumbnailPreviewUrl) {
        URL.revokeObjectURL(publishThumbnailPreviewUrl);
      }
    };
  }, [publishBackgroundVideoPreviewUrl, publishThumbnailPreviewUrl]);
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
          <div className="mt-4 flex flex-wrap gap-2">
            {COMPONENT_BROWSE_CATEGORY_OPTIONS.map((option) => {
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

      {publishOpen && mounted
        ? createPortal(
            <div className="fixed inset-0 z-[220]">
              <button
                type="button"
                className="absolute inset-0 bg-black/60 backdrop-blur-sm"
                onClick={() => (publishing ? null : setPublishOpen(false))}
              />
              <div className="absolute inset-0 flex items-center justify-center p-4 sm:p-6">
                <div className="h-[min(92dvh,900px)] w-[min(96vw,1540px)] overflow-hidden rounded-3xl border border-border/80 bg-popover/95 text-foreground shadow-[0_28px_80px_rgba(0,0,0,0.55)] backdrop-blur-xl">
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
                  ref={publishBackgroundVideoRef}
                  type="file"
                  accept="video/mp4,video/webm,video/ogg,video/quicktime,video/x-m4v,video/*"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setPublishBackgroundVideo(file);
                  }}
                  className="hidden"
                />
                <input
                  ref={publishThumbnailRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={(event) => {
                    const file = event.target.files?.[0] || null;
                    setPublishThumbnail(file);
                    setPublishThumbnailSource(file ? "manual" : null);
                    setPublishThumbnailError(null);
                    publishGeneratedPreviewKeyRef.current = null;
                  }}
                  className="hidden"
                />
                {isPublishBackgroundVideoMode ? (
                  <>
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => publishBackgroundVideoRef.current?.click()}
                      className="h-8 rounded-full px-3 text-xs"
                    >
                      <Upload size={12} />
                      {publishBackgroundVideo ? "Change Video" : "Upload Video"}
                    </Button>
                    {publishBackgroundVideo ? (
                      <div className="inline-flex max-w-[280px] items-center gap-2 rounded-full border border-border bg-background/70 px-3 py-1 text-[11px] font-medium text-muted-foreground">
                        <span className="truncate">{publishBackgroundVideo.name}</span>
                      </div>
                    ) : null}
                  </>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => publishThumbnailRef.current?.click()}
                  className="h-8 rounded-full px-3 text-xs"
                >
                  <Upload size={12} />
                  {publishThumbnail ? "Change Poster" : "Upload Poster"}
                </Button>
                {publishThumbnailPreviewUrl ? (
                  <div className="inline-flex items-center gap-2 rounded-full border border-border bg-background/70 px-2 py-1">
                    <div className="h-8 w-12 overflow-hidden rounded-md border border-border/70 bg-muted">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={publishThumbnailPreviewUrl}
                        alt="Captured component preview"
                        className="h-full w-full object-cover"
                      />
                    </div>
                    <span className="text-[11px] font-medium text-muted-foreground">
                      {publishThumbnailSource === "auto" ? "Captured" : "Manual"}
                    </span>
                  </div>
                ) : null}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void captureComponentPreview({ force: true })}
                  disabled={publishing || isGeneratingThumbnail || !publishCode.trim() || isPublishBackgroundVideoMode}
                  className="h-8 rounded-full px-3 text-xs"
                >
                  {isGeneratingThumbnail ? "Generating..." : "Regenerate Poster"}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => {
                    if (publishing) return;
                    setPublishThumbnailError(null);
                    setPublishOpen(false);
                  }}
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
                    {isPublishBackgroundVideoMode ? (
                      <div className="flex h-full flex-col gap-4 bg-background px-4 py-4">
                        <div>
                          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
                            Video Background
                          </p>
                          <h4 className="mt-1 text-base font-semibold text-foreground">
                            Upload a background video preset
                          </h4>
                          <p className="mt-2 max-w-xl text-sm leading-6 text-muted-foreground">
                            This mode stores a video file in the Components library and exposes it in the editor background picker like the current background presets.
                          </p>
                        </div>
                        <div className="rounded-2xl border border-border bg-card/60 p-4">
                          <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                            Video file *
                          </div>
                          <div className="mt-3 flex flex-wrap items-center gap-3">
                            <Button
                              type="button"
                              variant="outline"
                              onClick={() => publishBackgroundVideoRef.current?.click()}
                              className="h-9 rounded-full px-3 text-xs"
                            >
                              <Upload size={12} />
                              {publishBackgroundVideo ? "Replace Video" : "Choose Video"}
                            </Button>
                            <div className="text-xs text-muted-foreground">
                              {publishBackgroundVideo
                                ? publishBackgroundVideo.name
                                : "Supports MP4, WebM, OGG, MOV, and M4V."}
                            </div>
                          </div>
                        </div>
                        <div className="rounded-2xl border border-border bg-card/60 p-4 text-sm text-muted-foreground">
                          Upload a poster image in the top bar. That poster is what users will see in the asset grid before applying the video background.
                        </div>
                      </div>
                    ) : (
                      <textarea
                        value={publishCode}
                        onChange={(event) => setPublishCode(event.target.value)}
                        placeholder="Paste your component code..."
                        className="h-full w-full resize-none border-0 bg-background px-4 py-3 font-mono text-[13px] leading-6 text-foreground outline-none placeholder:text-muted-foreground"
                      />
                    )}
                  </div>
                </section>

                <section className="min-h-0 overflow-hidden bg-card">
                  <div className="h-full">
                    <PreviewCanvas
                      code={publishCode}
                      doc={publishPreviewDoc}
                      viewport={publishPreviewViewport}
                      hasPreview={isPublishBackgroundVideoMode || Boolean(publishCode.trim())}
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
                {publishThumbnailError ? (
                  <div className="mb-3 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                    {publishThumbnailError}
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
                          disabled={isAutoFilling || publishing || !publishCode.trim() || isPublishBackgroundVideoMode}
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
                      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Category
                      </div>
                      <div className="space-y-3">
                        <DropdownSelect
                          value={publishCategory}
                          onChange={(value) => setPublishCategory(value)}
                          options={COMPONENT_CATEGORY_OPTIONS}
                          menuLabel="Component category"
                          align="start"
                          triggerClassName="h-9 w-full justify-between rounded-xl bg-background px-3 text-sm shadow-none"
                        />
                        {publishCategory === "background" ? (
                          <div className="space-y-1.5">
                            <div className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                              Background Source
                            </div>
                            <div className="inline-flex rounded-xl border border-border bg-background p-1">
                              {([
                                { key: "code", label: "Embed / Code" },
                                { key: "video", label: "Video Upload" },
                              ] as const).map((option) => {
                                const active = publishBackgroundMode === option.key;
                                return (
                                  <button
                                    key={option.key}
                                    type="button"
                                    onClick={() => setPublishBackgroundMode(option.key)}
                                    className={`rounded-lg px-3 py-2 text-xs font-semibold transition ${
                                      active
                                        ? "bg-foreground text-background"
                                        : "text-muted-foreground hover:text-foreground"
                                    }`}
                                  >
                                    {option.label}
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    </label>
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
                    <div className="space-y-1 text-xs text-muted-foreground">
                      <div>
                        {publishThumbnail ? (
                          <span>
                            Poster image: {publishThumbnailSource === "auto" ? "Generated automatically" : publishThumbnail.name}
                          </span>
                        ) : (
                          <span className="text-amber-300">
                            {isPublishBackgroundVideoMode
                              ? "Upload a poster image for the asset picker."
                              : isGeneratingThumbnail
                                ? "Generating a poster image automatically..."
                                : "Poster image will be generated automatically."}
                          </span>
                        )}
                      </div>
                      {isPublishBackgroundVideoMode ? (
                        <div className="text-[11px] text-amber-300/90">
                          {publishBackgroundVideo
                            ? "Video uploaded. Upload a poster image to enable publishing."
                            : "Upload both a background video and a poster image to enable publishing."}
                        </div>
                      ) : null}
                      {publishDisabledReason ? (
                        <div className="text-[11px] text-amber-300/90">
                          {publishDisabledReason}
                        </div>
                      ) : null}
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
                        disabled={isPublishDisabled}
                        title={publishDisabledReason || "Create component"}
                        className="h-9 rounded-full px-3.5 text-xs"
                      >
                        {publishing ? "Creating..." : isGeneratingThumbnail ? "Generating poster..." : "Create Component"}
                      </Button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
                </div>
              </div>
            </div>,
            document.body
          )
        : null}
    </div>
  );
}

const PreviewCanvas = memo(function PreviewCanvas({
  code,
  doc,
  viewport,
  hasPreview,
}: {
  code: string;
  doc: string;
  viewport: "desktop" | "tablet" | "mobile";
  hasPreview: boolean;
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
      {hasPreview ? (
        <div className={isDesktop ? "h-full w-full" : "flex h-full w-full items-center justify-center p-4"}>
          <div className={`${isDesktop ? "h-full w-full" : `h-full max-h-full ${frameWidth}`} overflow-hidden bg-white`}>
            <iframe
              title="Component preview"
              srcDoc={doc}
              sandbox={ISOLATED_PREVIEW_IFRAME_SANDBOX}
              className="h-full w-full bg-white"
            />
          </div>
        </div>
      ) : (
        <div className="grid h-full w-full place-items-center p-4 text-center">
          <div className="space-y-2 text-muted-foreground">
            <Monitor className="mx-auto size-8 opacity-40" />
            <p className="text-sm">{code.trim() ? "Preview unavailable" : "Enter component code to see preview"}</p>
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
  const rememberComponentsPosition = () => {
    if (typeof window === "undefined") return;
    try {
      window.sessionStorage.setItem(
        COMPONENTS_RETURN_CONTEXT_KEY,
        JSON.stringify({
          href: `${window.location.pathname}${window.location.search}`,
          scrollY: window.scrollY,
        })
      );
    } catch {}
  };

  return (
    <Link
      href={`/components/${encodeURIComponent(entry.slug)}`}
      onClick={rememberComponentsPosition}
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
