import { useCallback, useMemo, useState } from "react";
import type { ProjectPage } from "./useProjectPages";
import {
  DEFAULT_PAGE_TRANSITION,
  normalizeTransitionDistance,
  normalizeTransitionDuration,
  type PageTransitionSettings,
} from "../lib/app-cms-helpers";
import { pageSlugToFileName } from "../lib/projectPagesSync";

type UsePageTransitionsArgs = {
  projectPages: ProjectPage[];
  selectedPageSlug: string;
  getPageBySlug: (slug: string) => ProjectPage | null;
  updatePageTransition: (
    pageId: string,
    updates: {
      transitionType: string;
      transitionDurationMs: number;
      transitionEasing: string;
      transitionDistance: number;
    }
  ) => Promise<void>;
  setHeaderMenuError: (value: string | null) => void;
  setIsSavingPageTransition: (value: boolean) => void;
};

export function usePageTransitions({
  projectPages,
  selectedPageSlug,
  getPageBySlug,
  updatePageTransition,
  setHeaderMenuError,
  setIsSavingPageTransition,
}: UsePageTransitionsArgs) {
  const [pageTransitionDrafts, setPageTransitionDrafts] = useState<Record<string, PageTransitionSettings>>({});

  const savedPageTransitionsBySlug = useMemo(() => {
    const map: Record<string, PageTransitionSettings> = {};
    for (const page of projectPages) {
      const slug = String(page.pageSlug || "").trim();
      if (!slug) continue;
      map[slug] = {
        type: page.transitionType || DEFAULT_PAGE_TRANSITION.type,
        duration: String(Math.max(0, Number(page.transitionDurationMs ?? Number(DEFAULT_PAGE_TRANSITION.duration)))),
        easing: page.transitionEasing || DEFAULT_PAGE_TRANSITION.easing,
        distance: String(Math.max(0, Number(page.transitionDistance ?? Number(DEFAULT_PAGE_TRANSITION.distance)))),
      };
    }
    return map;
  }, [projectPages]);

  const selectedPageTransitionDraft = useMemo(
    () => pageTransitionDrafts[selectedPageSlug] || savedPageTransitionsBySlug[selectedPageSlug] || DEFAULT_PAGE_TRANSITION,
    [pageTransitionDrafts, savedPageTransitionsBySlug, selectedPageSlug]
  );

  const pageTransitionsByFileName = useMemo(() => {
    const map: Record<string, PageTransitionSettings> = {};
    for (const [slug, transition] of Object.entries(savedPageTransitionsBySlug)) {
      map[pageSlugToFileName(slug)] = transition;
    }
    return map;
  }, [savedPageTransitionsBySlug]);

  const handlePageTransitionDraftChange = useCallback(
    (slug: string, key: keyof PageTransitionSettings, value: string) => {
      const normalizedSlug = String(slug || "").trim();
      if (!normalizedSlug) return;
      setPageTransitionDrafts((prev) => {
        const base = prev[normalizedSlug] || savedPageTransitionsBySlug[normalizedSlug] || DEFAULT_PAGE_TRANSITION;
        return {
          ...prev,
          [normalizedSlug]: {
            ...base,
            [key]: value,
          },
        };
      });
    },
    [savedPageTransitionsBySlug]
  );

  const handleSavePageTransition = useCallback(
    async (slug: string) => {
      const normalizedSlug = String(slug || "").trim();
      if (!normalizedSlug) return;
      const page = getPageBySlug(normalizedSlug);
      if (!page) {
        setHeaderMenuError("Page metadata not available yet. Try again.");
        return;
      }
      const next =
        pageTransitionDrafts[normalizedSlug] ||
        savedPageTransitionsBySlug[normalizedSlug] ||
        DEFAULT_PAGE_TRANSITION;
      const transitionType = next.type || DEFAULT_PAGE_TRANSITION.type;
      const transitionDurationMs = normalizeTransitionDuration(next.duration);
      const transitionEasing = next.easing || DEFAULT_PAGE_TRANSITION.easing;
      const transitionDistance = normalizeTransitionDistance(next.distance);

      setIsSavingPageTransition(true);
      try {
        await updatePageTransition(page.id, {
          transitionType,
          transitionDurationMs,
          transitionEasing,
          transitionDistance,
        });
        setPageTransitionDrafts((prev) => {
          const copy = { ...prev };
          delete copy[normalizedSlug];
          return copy;
        });
        setHeaderMenuError(null);
      } catch (err: unknown) {
        const message = err instanceof Error ? err.message : "Failed to save page transition.";
        setHeaderMenuError(message);
      } finally {
        setIsSavingPageTransition(false);
      }
    },
    [
      getPageBySlug,
      pageTransitionDrafts,
      savedPageTransitionsBySlug,
      setHeaderMenuError,
      setIsSavingPageTransition,
      updatePageTransition,
    ]
  );

  const handleResetPageTransition = useCallback(
    (slug: string) => {
      const normalizedSlug = String(slug || "").trim();
      if (!normalizedSlug) return;
      const saved = savedPageTransitionsBySlug[normalizedSlug] || DEFAULT_PAGE_TRANSITION;
      setPageTransitionDrafts((prev) => ({
        ...prev,
        [normalizedSlug]: { ...saved },
      }));
      setHeaderMenuError(null);
    },
    [savedPageTransitionsBySlug, setHeaderMenuError]
  );

  const clearPageTransitionDrafts = useCallback(() => {
    setPageTransitionDrafts({});
  }, []);

  return {
    clearPageTransitionDrafts,
    handlePageTransitionDraftChange,
    handleResetPageTransition,
    handleSavePageTransition,
    pageTransitionDrafts,
    pageTransitionsByFileName,
    selectedPageTransitionDraft,
  };
}
