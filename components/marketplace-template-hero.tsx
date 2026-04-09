"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent as ReactMouseEvent } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Eye, Files, Repeat2 } from "lucide-react";
import { useAuth } from "@/aether/hooks/useAuth";
import { ModelSelector } from "@/aether/components/ModelSelector";
import { AI_MODELS, type AIModel } from "@/aether/types";
import { getAppManagedProviderAvailability } from "@/aether/lib/provider-access";
import { MarketplaceTemplateViewer } from "@/components/marketplace-template-viewer";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";

type ViewerTab = "preview" | "code";

type Entitlements = {
  isPro: boolean;
};

const MARKETPLACE_RETURN_CONTEXT_KEY = "marketplace:return-context";
const MARKETPLACE_RESTORE_SCROLL_KEY = "marketplace:restore-scroll";
const APP_MANAGED_PROVIDER_AVAILABILITY = getAppManagedProviderAvailability();

type MarketplaceTemplateHeroProps = {
  slug: string;
  entryPath?: string;
  title: string;
  authorName: string;
  authorInitial: string;
  authorAvatarUrl?: string;
  premium?: boolean;
  previewRestricted?: boolean;
  remixable?: boolean;
  liveSiteUrl?: string | null;
  viewsCount?: number;
  remixesCount?: number;
  pagesCount: number;
};

export function MarketplaceTemplateHero({
  slug,
  entryPath,
  title,
  authorName,
  authorInitial,
  authorAvatarUrl,
  premium,
  previewRestricted = false,
  remixable = true,
  liveSiteUrl = null,
  viewsCount,
  remixesCount,
  pagesCount,
}: MarketplaceTemplateHeroProps) {
  const router = useRouter();
  const { session } = useAuth();
  const [returnHref, setReturnHref] = useState("/marketplace");
  const defaultRemixModel =
    AI_MODELS.find((model) => model.id === "gemini-3.1-pro-preview") || AI_MODELS[0];
  const [activeTab, setActiveTab] = useState<ViewerTab>("preview");
  const [isCheckingEntitlements, setIsCheckingEntitlements] = useState(false);
  const [hasProAccess, setHasProAccess] = useState(false);
  const [showRemixPanel, setShowRemixPanel] = useState(false);
  const [remixPrompt, setRemixPrompt] = useState("");
  const [remixModel, setRemixModel] = useState<AIModel>(defaultRemixModel);
  const [isStartingRemix, setIsStartingRemix] = useState(false);
  const [remixError, setRemixError] = useState<string | null>(null);
  const remixPanelRef = useRef<HTMLDivElement | null>(null);
  const isProTemplate = Boolean(premium);
  const canRemixTemplate = Boolean(remixable);

  useEffect(() => {
    if (typeof window === "undefined") return;
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  }, [slug]);

  useEffect(() => {
    let active = true;
    setHasProAccess(false);
    setIsCheckingEntitlements(false);

    if (!isProTemplate || !session?.access_token) return;

    const run = async () => {
      setIsCheckingEntitlements(true);
      try {
        const response = await fetch("/api/entitlements", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
        const payload = (await response.json().catch(() => null)) as null | {
          entitlements?: Entitlements;
        };
        if (!response.ok || !payload?.entitlements || !active) return;
        setHasProAccess(Boolean(payload.entitlements.isPro));
      } finally {
        if (active) setIsCheckingEntitlements(false);
      }
    };

    void run();

    return () => {
      active = false;
    };
  }, [isProTemplate, session?.access_token]);

  const actionLabel = isProTemplate ? "Use as Pro" : "Use for Free";
  const isProActionDisabled = isProTemplate && (isCheckingEntitlements || !hasProAccess);
  const isActionDisabled = !canRemixTemplate || isProActionDisabled;
  const actionTitle = isProTemplate
    ? isCheckingEntitlements
      ? "Checking your plan..."
      : hasProAccess
        ? "Ready to use"
        : "Upgrade to Pro to use this template."
    : canRemixTemplate
      ? "Available for free templates."
      : "Remix is disabled by the creator for this template.";
  const actionClassName = isActionDisabled
    ? "marketplace-detail-hero__action marketplace-detail-hero__action--disabled inline-flex h-10 cursor-not-allowed items-center justify-center rounded-full bg-foreground px-4 text-sm font-medium text-background opacity-60"
    : "marketplace-detail-hero__action inline-flex h-10 items-center justify-center rounded-full bg-foreground px-4 text-sm font-medium text-background transition hover:opacity-90";
  const hasViews = hasPositiveMetric(viewsCount);
  const hasRemixes = hasPositiveMetric(remixesCount);

  useEffect(() => {
    if (!showRemixPanel) return;
    const handlePointerDown = (event: MouseEvent) => {
      const target = event.target as Element | null;
      if (target?.closest?.("#model-selector-portal")) return;
      if (!remixPanelRef.current) return;
      if (remixPanelRef.current.contains(event.target as Node)) return;
      setShowRemixPanel(false);
    };
    window.addEventListener("mousedown", handlePointerDown);
    return () => window.removeEventListener("mousedown", handlePointerDown);
  }, [showRemixPanel]);

  const handleOpenRemixPanel = () => {
    if (!canRemixTemplate || isProActionDisabled || isStartingRemix) return;
    setRemixError(null);
    setShowRemixPanel((prev) => !prev);
  };

  const startRemix = async (options?: { autoAdapt?: boolean }) => {
    if (isStartingRemix) return;
    if (!canRemixTemplate) {
      setRemixError("This template has remix disabled by the creator.");
      return;
    }
    if (!session?.access_token) {
      setRemixError("Please sign in to remix this template.");
      return;
    }
    const autoAdapt = Boolean(options?.autoAdapt);
    const trimmedPrompt = remixPrompt.trim();
    if (autoAdapt && !trimmedPrompt) {
      setRemixError("Enter remix instructions before sending.");
      return;
    }

    setIsStartingRemix(true);
    setRemixError(null);
    try {
      const response = await fetch(`/api/marketplace/${encodeURIComponent(slug)}/remix`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
      });
      const payload = (await response.json().catch(() => null)) as null | {
        error?: string;
        projectId?: string;
        homePageFileName?: string;
      };
      if (!response.ok || !payload?.projectId) {
        throw new Error(payload?.error || "Failed to remix template.");
      }

      const params = new URLSearchParams();
      params.set("project", payload.projectId);
      if (payload.homePageFileName) {
        params.set("page", payload.homePageFileName);
      }
      if (autoAdapt) {
        params.set("autoRemix", "1");
        params.set("remixTemplate", slug);
        params.set("remixTitle", title);
        params.set("remixPrompt", trimmedPrompt);
        if (remixModel?.id) {
          params.set("remixModel", remixModel.id);
        }
      }
      window.location.href = `/studio?${params.toString()}`;
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : "Failed to remix template.";
      setRemixError(message);
      setIsStartingRemix(false);
    }
  };

  const handleRemixFullTemplate = () => {
    void startRemix({ autoAdapt: Boolean(remixPrompt.trim()) });
  };

  const handleRemixWithPrompt = () => {
    void startRemix({ autoAdapt: true });
  };

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.sessionStorage.getItem(MARKETPLACE_RETURN_CONTEXT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { href?: string };
        setReturnHref(
          typeof parsed.href === "string" && parsed.href.trim()
            ? parsed.href
            : "/marketplace"
        );
      }
    } catch {}
  }, []);

  const handleReturnToMarketplace = (event: ReactMouseEvent<HTMLAnchorElement>) => {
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

    window.sessionStorage.setItem(MARKETPLACE_RESTORE_SCROLL_KEY, "1");
    if (returnHref !== "/marketplace") {
      event.preventDefault();
      router.push(returnHref, { scroll: false });
    }
  };

  return (
    <>
      <section className="marketplace-detail-hero rounded-2xl border border-white/5 bg-card/60 p-5 md:p-6">
        <p className="marketplace-detail-hero__crumb text-xs font-medium text-muted-foreground">
          <Link
            href={returnHref}
            scroll={false}
            onClick={handleReturnToMarketplace}
            className="marketplace-detail-hero__crumb-link hover:text-foreground"
          >
            Templates
          </Link>
        </p>
        <div className="mt-3">
          <h1 className="marketplace-detail-hero__title max-w-4xl text-3xl font-semibold leading-tight text-foreground md:text-5xl">
            {title}
          </h1>
          <div className="marketplace-detail-hero__meta mt-4 flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
            <div className="flex flex-wrap items-center gap-2">
              <div className="marketplace-detail-hero__author-chip inline-flex items-center gap-2 rounded-full border border-border bg-background px-2.5 py-1">
                {authorAvatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={authorAvatarUrl}
                    alt={authorName}
                    className="h-5 w-5 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <span className="flex h-5 w-5 items-center justify-center rounded-full bg-muted text-[10px] font-semibold text-foreground">
                    {authorInitial}
                  </span>
                )}
                <span className="marketplace-detail-hero__author-name font-medium text-foreground">{authorName}</span>
              </div>
              {hasViews ? (
                <>
                  <span className="opacity-50">&middot;</span>
                  <span className="inline-flex items-center gap-1">
                    <Eye className="size-3.5 opacity-70" />
                    {formatCompactMetric(viewsCount)} views
                  </span>
                </>
              ) : null}
              {hasRemixes ? (
                <>
                  <span className="opacity-50">&middot;</span>
                  <span className="inline-flex items-center gap-1">
                    <Repeat2 className="size-3.5 opacity-70" />
                    {formatCompactMetric(remixesCount)} remixes
                  </span>
                </>
              ) : null}
              <span className="opacity-50">&middot;</span>
              <span className="inline-flex items-center gap-1">
                <Files className="size-3.5 opacity-70" />
                {pagesCount} pages
              </span>
              {premium ? (
                <>
                  <span className="opacity-50">&middot;</span>
                  <span className="marketplace-detail-hero__pro rounded-md bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary">
                    PRO
                  </span>
                </>
              ) : null}
            </div>
            <div className="relative flex items-center gap-2">
            <SegmentedControl
              value={activeTab}
              onValueChange={(value) => setActiveTab(value as ViewerTab)}
              className="marketplace-detail-hero__segmented"
              buttonClassName="marketplace-detail-hero__segmented-btn"
              options={[
                { value: "preview", label: "Preview" },
                { value: "code", label: "Code" },
              ]}
            />
            {liveSiteUrl ? (
              <a
                href={liveSiteUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-10 items-center justify-center gap-2 rounded-full border border-border bg-background px-4 text-sm font-medium text-foreground transition hover:bg-muted/80"
                title="Open live site"
              >
                <ExternalLink className="size-4" />
                Open live site
              </a>
            ) : null}
            <button
              type="button"
              onClick={handleOpenRemixPanel}
              disabled={isActionDisabled}
              className={actionClassName}
              title={actionTitle}
            >
              {actionLabel}
            </button>
            {showRemixPanel ? (
              <div
                ref={remixPanelRef}
                className="absolute right-0 top-[calc(100%+10px)] z-40 w-[min(340px,90vw)] rounded-2xl border border-white/10 bg-[#101113] p-4 shadow-[0_20px_60px_rgba(0,0,0,0.45)]"
              >
                <div className="flex items-center justify-between text-[12px] font-semibold uppercase tracking-wide text-white/90">
                  <span>Remix Design</span>
                  <button
                    type="button"
                    onClick={() => {
                      setRemixError(null);
                      setShowRemixPanel(false);
                    }}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-white/10 text-white/60 transition hover:text-white"
                    aria-label="Close remix panel"
                  >
                    Ã—
                  </button>
                </div>
                <div className="mt-4 space-y-2">
                  <p className="text-xs font-medium text-white/70">Base prompt:</p>
                  <div className="rounded-lg border border-white/10 bg-white/[0.03] px-3 py-2 text-sm text-white/90">
                    Adapt from &quot;{title}&quot;
                  </div>
                </div>
                <div className="mt-3 space-y-2">
                  <p className="text-xs font-medium text-white/70">Remix homepage with instructions:</p>
                  <Textarea
                    value={remixPrompt}
                    onChange={(event) => setRemixPrompt(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter" && !event.shiftKey) {
                        event.preventDefault();
                        handleRemixWithPrompt();
                      }
                    }}
                    placeholder="Add specific requirements, style changes, or modifications..."
                    rows={3}
                    className="resize-none rounded-lg border-white/10 bg-white/[0.03] text-sm text-white placeholder:text-white/40"
                  />
                </div>
                <div className="mt-2 flex items-center justify-between gap-2">
                  <ModelSelector
                    selectedModel={remixModel}
                    onSelectModel={setRemixModel}
                    configuredProviders={APP_MANAGED_PROVIDER_AVAILABILITY}
                    disabled={isStartingRemix}
                    showDetailsPanel={false}
                  />
                  <button
                    type="button"
                    onClick={handleRemixWithPrompt}
                    disabled={isStartingRemix || !remixPrompt.trim()}
                    className="inline-flex h-9 items-center justify-center rounded-lg border border-white/15 bg-white/[0.04] px-3 text-xs font-semibold text-white transition hover:bg-white/[0.12] disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Send
                  </button>
                </div>
                <div className="my-3 flex items-center gap-2 text-[11px] uppercase tracking-wide text-white/40">
                  <div className="h-px flex-1 bg-white/10" />
                  <span>Or</span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>
                <button
                  type="button"
                  onClick={handleRemixFullTemplate}
                  disabled={isStartingRemix}
                  className="inline-flex h-10 w-full items-center justify-center rounded-lg bg-white px-4 text-sm font-semibold text-black transition hover:bg-white/90 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isStartingRemix ? "Opening Studio..." : "Remix Full Template"}
                </button>
                {remixError ? (
                  <p className="mt-2 text-xs text-red-300">{remixError}</p>
                ) : null}
              </div>
            ) : null}
            </div>
          </div>
        </div>
      </section>

      <div id="template-preview" className="marketplace-detail-preview">
        <MarketplaceTemplateViewer
          slug={slug}
          entryPath={entryPath}
          activeTab={activeTab}
          previewRestricted={previewRestricted}
        />
      </div>
    </>
  );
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

