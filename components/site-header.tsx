"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { startTransition, useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import { AuthModal } from "@/aether/components/AuthModal";
import { Icons } from "@/aether/components/ui/Icons";
import { useAuth } from "@/aether/hooks/useAuth";
import { siteConfig } from "@/lib/site-config";
import { loadWithClientQueryCache } from "@/lib/client-query-cache";
import { timeToNextPaint, withPerfSpan } from "@/aether/lib/perf";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type ProfileEntitlements = {
  subscriptionTier: string;
  subscriptionStatus: string;
  isPro: boolean;
  planTier: string;
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  usageResetAt: string | null;
};

type BillingSummary = {
  provider: string | null;
  subscription: {
    id: string;
    status: string;
    rawStatus: string;
    currentPeriodStart: string | null;
    currentPeriodEnd: string | null;
    cancelAtCycleEnd: boolean;
  } | null;
  plan: {
    id?: string | null;
    tier: string;
    label: string;
    status: string;
    interval?: string | null;
    amount?: string | null;
    currency?: string | null;
  };
  paymentMethod: {
    type: string;
    label: string;
    last4: string | null;
    display: string;
  } | null;
};

function asNumber(value: unknown, fallback = 0) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function formatPlanTierLabel(value: string) {
  const tier = String(value || "free").trim().toLowerCase();
  if (!tier || tier === "free" || tier === "hobby") return "HOBBY";
  if (tier === "max" || tier === "plus") return "PLUS";
  if (tier === "elite") return "ULTRA";
  return tier.toUpperCase();
}

function maskEmailForDisplay(value?: string | null) {
  const email = String(value || "").trim();
  const atIndex = email.indexOf("@");
  if (atIndex <= 0) return email;

  const local = email.slice(0, atIndex);
  const domain = email.slice(atIndex + 1);
  const visibleLocalLength = Math.max(2, Math.ceil(local.length * 0.75));
  return `${local.slice(0, visibleLocalLength)}•••@${domain}`;
}

function getUsageResetLabel(value?: string | null) {
  const parsed = value ? new Date(value) : null;
  const fallback = new Date();
  fallback.setMonth(fallback.getMonth() + 1, 1);
  fallback.setHours(0, 0, 0, 0);
  const next = parsed && !Number.isNaN(parsed.getTime()) ? parsed : fallback;
  return new Intl.DateTimeFormat("en-US", {
    month: "numeric",
    day: "numeric",
    year: "numeric",
  }).format(next);
}

function formatBillingDate(value?: string | null) {
  const parsed = value ? new Date(value) : null;
  if (!parsed || Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(parsed);
}

function mergeBillingSummary(
  current: BillingSummary | null,
  next: BillingSummary | null,
  overrides?: Partial<NonNullable<BillingSummary["subscription"]>>
) {
  if (!next && !current) return null;

  const resolved = next || current;
  if (!resolved) return null;

  const resolvedSubscription = resolved.subscription
    ? {
        ...resolved.subscription,
        ...(overrides || {}),
      }
    : current?.subscription
      ? {
          ...current.subscription,
          ...(overrides || {}),
        }
      : null;

  return {
    ...(current || {}),
    ...resolved,
    subscription: resolvedSubscription,
  };
}

export function SiteHeader() {
  const LOCATION_CHAR_LIMIT = 30;
  const pathname = usePathname();
  const router = useRouter();
  const searchParams = useSearchParams();
  const isStudioPage = pathname.startsWith("/studio");
  const isSharePage = pathname.startsWith("/share");
  const hasStudioBuildContext =
    isStudioPage &&
    Boolean(
      String(searchParams.get("project") || "").trim() ||
        String(searchParams.get("remixTemplate") || "").trim() ||
        String(searchParams.get("remixPrompt") || "").trim() ||
        String(searchParams.get("page") || "").trim() ||
        String(searchParams.get("cmsInvite") || "").trim() ||
        searchParams.get("cms") === "1"
    );

  const {
    user,
    session,
    profile,
    signIn,
    signUp,
    signInWithGoogle,
    resendConfirmationEmail,
    requestPasswordReset,
    signOut,
  } = useAuth();
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showProfilePanel, setShowProfilePanel] = useState(false);
  const [showSubscriptionPanel, setShowSubscriptionPanel] = useState(false);
  const [fullName, setFullName] = useState("");
  const [profileSlug, setProfileSlug] = useState("");
  const [bio, setBio] = useState("");
  const [website, setWebsite] = useState("");
  const [location, setLocation] = useState("");
  const [avatarPreviewUrl, setAvatarPreviewUrl] = useState("");
  const [avatarOverrideUrl, setAvatarOverrideUrl] = useState<string | null>(null);
  const [fullNameOverride, setFullNameOverride] = useState<string | null>(null);
  const [pendingAvatarFile, setPendingAvatarFile] = useState<File | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [entitlements, setEntitlements] = useState<ProfileEntitlements | null>(null);
  const [isLoadingEntitlements, setIsLoadingEntitlements] = useState(false);
  const [billingDetails, setBillingDetails] = useState<BillingSummary | null>(null);
  const [isLoadingBillingDetails, setIsLoadingBillingDetails] = useState(false);
  const [hasLoadedBillingDetails, setHasLoadedBillingDetails] = useState(false);
  const [billingDetailsError, setBillingDetailsError] = useState<string | null>(null);
  const [isCancellingSubscription, setIsCancellingSubscription] = useState(false);
  const profileRef = useRef<HTMLDivElement>(null);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const avatarObjectUrlRef = useRef<string | null>(null);

  const effectiveAvatarUrl = avatarOverrideUrl || profile?.avatarUrl || "";
  const effectiveFullName =
    fullNameOverride?.trim() ||
    profile?.fullName?.trim() ||
    user?.email?.split("@")[0] ||
    "User";
  const accountMainId = user?.email?.trim()
    ? maskEmailForDisplay(user.email)
    : (user ? `user-${user.id.slice(0, 8)}` : "");
  const isLocationOverLimit = location.length > LOCATION_CHAR_LIMIT;
  const profileMenuItemClass =
    "site-header__profile-menu-item group flex h-10 w-full items-center justify-between rounded-lg px-2.5 text-left text-sm font-medium text-foreground transition hover:bg-white/5";
  const effectiveEntitlements = entitlements ?? {
    subscriptionTier: "free",
    subscriptionStatus: "inactive",
    isPro: false,
    planTier: "free",
    monthlyLimit: 1,
    monthlyUsed: 0,
    monthlyRemaining: 1,
    usageResetAt: null,
  };
  const monthlyUsagePercent =
    effectiveEntitlements.monthlyLimit > 0
      ? Math.max(
          0,
          Math.min(
            100,
            Math.round((effectiveEntitlements.monthlyUsed / effectiveEntitlements.monthlyLimit) * 100)
          )
        )
      : 0;
  const nextUsageResetLabel = getUsageResetLabel(effectiveEntitlements.usageResetAt);
  const activeBillingDetails = billingDetails;
  const billingPeriodEndLabel = formatBillingDate(activeBillingDetails?.subscription?.currentPeriodEnd);
  const billingPlanParts = [
    activeBillingDetails?.plan?.amount,
    activeBillingDetails?.plan?.interval,
  ].filter(Boolean);
  const billingPlanDescription = billingPlanParts.length > 0 ? billingPlanParts.join(" / ") : null;
  const shouldShowBillingLoadingState =
    showSubscriptionPanel && (!hasLoadedBillingDetails || (isLoadingBillingDetails && !activeBillingDetails));
  const canCancelSubscription =
    Boolean(activeBillingDetails?.subscription)
    && activeBillingDetails?.provider === "razorpay"
    && activeBillingDetails?.subscription?.status === "active"
    && !activeBillingDetails?.subscription?.cancelAtCycleEnd;
  const hasManagedSubscription =
    Boolean(activeBillingDetails?.subscription)
    || effectiveEntitlements.planTier !== "free";
  const planBadgeLabel =
    isLoadingEntitlements && !entitlements
      ? null
      : formatPlanTierLabel(effectiveEntitlements.planTier);
  const showPlanBadge = Boolean(user) && Boolean(planBadgeLabel) && planBadgeLabel !== "HOBBY";
  
  // Default to showing the header when entering the studio root and let view-state events hide it for BUILDING.
  const [isStudioLanding, setIsStudioLanding] = useState(isStudioPage && !hasStudioBuildContext);

  const handleNavClick = useCallback((href: string) => {
    const destination = String(href || "").trim();
    if (!destination || destination === pathname) return;
    timeToNextPaint("nav:section_switch", { from: pathname, to: destination }, 2);
  }, [pathname]);

  const prefetchRoute = useCallback((href: string) => {
    const destination = String(href || "").trim();
    if (!destination || destination === pathname) return;
    router.prefetch(destination);
  }, [pathname, router]);
  
  // Listen for studio view state changes
  useEffect(() => {
    if (!isStudioPage) return;
    
    type StudioViewStateDetail = { viewState?: string };

    const handleViewStateChange: EventListener = (event) => {
      const custom = event as CustomEvent<StudioViewStateDetail>;
      const viewState = custom.detail?.viewState;
      setIsStudioLanding(viewState === "LANDING");
    };
    
    // Request current state from Aether
    window.dispatchEvent(new CustomEvent("studio:requestViewState"));
    
    window.addEventListener("studio:viewStateChange", handleViewStateChange);
    
    return () => {
      window.removeEventListener("studio:viewStateChange", handleViewStateChange);
    };
  }, [isStudioPage]);

  useEffect(() => {
    if (!isStudioPage) {
      setIsStudioLanding(false);
      return;
    }

    setIsStudioLanding(!hasStudioBuildContext);
  }, [hasStudioBuildContext, isStudioPage, pathname]);

  useEffect(() => {
    if (!showProfilePanel || !user) return;
    const nameFromEmail = user.email?.split("@")[0] || "User";
    setFullName(fullNameOverride?.trim() || profile?.fullName?.trim() || nameFromEmail);
    setProfileSlug(profile?.slug?.trim() || `user-${user.id.slice(0, 8)}`);
    setBio(profile?.bio?.trim() || "");
    setWebsite(profile?.website?.trim() || "");
    setLocation(profile?.location?.trim() || "");
    setAvatarPreviewUrl(avatarOverrideUrl || profile?.avatarUrl || "");
    setPendingAvatarFile(null);
    setProfileSaveError(null);
    if (avatarObjectUrlRef.current) {
      URL.revokeObjectURL(avatarObjectUrlRef.current);
      avatarObjectUrlRef.current = null;
    }
  }, [
    avatarOverrideUrl,
    fullNameOverride,
    profile?.avatarUrl,
    profile?.bio,
    profile?.fullName,
    profile?.location,
    profile?.slug,
    profile?.website,
    showProfilePanel,
    user,
  ]);

  useEffect(() => {
    return () => {
      if (avatarObjectUrlRef.current) {
        URL.revokeObjectURL(avatarObjectUrlRef.current);
        avatarObjectUrlRef.current = null;
      }
    };
  }, []);

  const openAvatarPicker = () => {
    avatarInputRef.current?.click();
  };

  const handleAvatarSelection = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null;
    event.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setProfileSaveError("Please choose an image file.");
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setProfileSaveError("Avatar file is too large. Max 8MB.");
      return;
    }

    if (avatarObjectUrlRef.current) {
      URL.revokeObjectURL(avatarObjectUrlRef.current);
      avatarObjectUrlRef.current = null;
    }

    const objectUrl = URL.createObjectURL(file);
    avatarObjectUrlRef.current = objectUrl;
    setAvatarPreviewUrl(objectUrl);
    setPendingAvatarFile(file);
    setProfileSaveError(null);
  };

  const handleSaveProfileChanges = async () => {
    if (!user || !session?.access_token) {
      setShowAuthModal(true);
      return;
    }
    if (isLocationOverLimit) {
      setProfileSaveError(`Location must be ${LOCATION_CHAR_LIMIT} characters or less.`);
      return;
    }

    setIsSavingProfile(true);
    setProfileSaveError(null);

    try {
      const formData = new FormData();
      formData.set("full_name", fullName.trim());
      formData.set("bio", bio.trim());
      formData.set("website", website.trim());
      formData.set("location", location.trim());
      if (pendingAvatarFile) {
        formData.set("avatar", pendingAvatarFile);
      }

      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        body: formData,
      });
      const payload = (await response.json().catch(() => null)) as null | {
        error?: string;
        profile?: {
          fullName?: string;
          avatarUrl?: string;
          bio?: string;
          website?: string;
          location?: string;
        };
      };

      if (!response.ok) {
        throw new Error(payload?.error || "Failed to update profile.");
      }

      const nextAvatarUrl = String(payload?.profile?.avatarUrl || "").trim();
      const nextFullName = String(payload?.profile?.fullName || "").trim();
      const resolvedName = nextFullName || fullName.trim();

      if (avatarObjectUrlRef.current) {
        URL.revokeObjectURL(avatarObjectUrlRef.current);
        avatarObjectUrlRef.current = null;
      }
      setPendingAvatarFile(null);
      setAvatarPreviewUrl(nextAvatarUrl || avatarPreviewUrl);
      if (nextAvatarUrl) {
        setAvatarOverrideUrl(nextAvatarUrl);
      }
      setFullNameOverride(resolvedName || null);
      setFullName(resolvedName || "");

      window.dispatchEvent(new Event("auth:refresh-profile"));
      setShowProfilePanel(false);
    } catch (error: unknown) {
      setProfileSaveError(error instanceof Error ? error.message : "Failed to save profile.");
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleCancelSubscription = async () => {
    if (!session?.access_token || isCancellingSubscription) return;
    const confirmed = window.confirm(
      "Cancel your subscription at the end of the current billing period? You will keep access until then."
    );
    if (!confirmed) return;

    setIsCancellingSubscription(true);
    setBillingDetailsError(null);
    try {
      const response = await fetch("/api/billing/portal", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
        },
        cache: "no-store",
      });
      const payload = (await response.json().catch(() => null)) as null | {
        error?: string;
        billing?: BillingSummary;
      };
      if (!response.ok) {
        throw new Error(payload?.error || "Unable to cancel subscription.");
      }
      setBillingDetails((current) =>
        mergeBillingSummary(current, payload?.billing ?? null, {
          cancelAtCycleEnd: true,
        })
      );
    } catch (error: unknown) {
      setBillingDetailsError(error instanceof Error ? error.message : "Unable to cancel subscription.");
    } finally {
      setIsCancellingSubscription(false);
    }
  };

  useEffect(() => {
    if (!showProfileMenu) return;

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement | null;
      if (!target) return;
      if (profileRef.current?.contains(target)) return;
      if (target.closest?.('[data-radix-popper-content-wrapper]')) return;
      if (target.closest?.('[data-radix-portal]')) return;
      setShowProfileMenu(false);
    };

    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [showProfileMenu]);

  useEffect(() => {
    if (!showProfileMenu) return;
    timeToNextPaint("nav:profile_menu_open", { pathname }, 2);
  }, [pathname, showProfileMenu]);

  useEffect(() => {
    if (!showProfilePanel) return;
    timeToNextPaint("nav:profile_panel_open", { pathname }, 2);
  }, [pathname, showProfilePanel]);

  useEffect(() => {
    if (!showSubscriptionPanel) return;
    timeToNextPaint("nav:subscription_panel_open", { pathname }, 2);
  }, [pathname, showSubscriptionPanel]);

  useEffect(() => {
    if (!showProfileMenu || !user?.id) return;
    router.prefetch(`/profile/${encodeURIComponent(user.id)}`);
  }, [router, showProfileMenu, user?.id]);

  useEffect(() => {
    if (!showSubscriptionPanel || !user?.id || !session?.access_token) {
      setBillingDetails(null);
      setBillingDetailsError(null);
      setIsLoadingBillingDetails(false);
      setHasLoadedBillingDetails(false);
      return;
    }

    const controller = new AbortController();
    let isActive = true;

    const loadBillingDetails = async () => {
      setIsLoadingBillingDetails(true);
      setBillingDetailsError(null);
      setHasLoadedBillingDetails(false);
      try {
        const response = await fetch("/api/billing/portal", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
          signal: controller.signal,
        });
        const payload = (await response.json().catch(() => null)) as null | {
          error?: string;
          billing?: BillingSummary;
        };
        if (!response.ok) throw new Error(payload?.error || "Unable to load billing details.");
        if (isActive) {
          setBillingDetails(payload?.billing ?? null);
          setHasLoadedBillingDetails(true);
        }
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "";
        if (!isActive || message.toLowerCase().includes("abort")) return;
        setBillingDetails(null);
        setBillingDetailsError(message || "Unable to load billing details.");
        setHasLoadedBillingDetails(true);
      } finally {
        if (isActive) setIsLoadingBillingDetails(false);
      }
    };

    void loadBillingDetails();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [session?.access_token, showSubscriptionPanel, user?.id]);

  useEffect(() => {
    if (!user?.id || !session?.access_token) {
      setEntitlements(null);
      setIsLoadingEntitlements(false);
      return;
    }

    const controller = new AbortController();
    let isActive = true;

    const loadEntitlements = async () => {
      setIsLoadingEntitlements(true);
      try {
        const responsePayload = await withPerfSpan(
          "profile:entitlements_fetch",
          () =>
            loadWithClientQueryCache<{
              ok: boolean;
              entitlements?: Partial<ProfileEntitlements>;
            }>({
              key: `profile:entitlements:${user.id}`,
              ttlMs: 15_000,
              shouldCacheValue: (value) => value.ok && Boolean(value.entitlements),
              loader: async () => {
                const response = await fetch("/api/entitlements", {
                  headers: { Authorization: `Bearer ${session.access_token}` },
                  cache: "no-store",
                  signal: controller.signal,
                });
                if (!response.ok) return { ok: false };
                const payload = (await response.json().catch(() => null)) as null | {
                  entitlements?: Partial<ProfileEntitlements>;
                };
                return {
                  ok: true,
                  entitlements: payload?.entitlements,
                };
              },
            }),
          { userId: user.id }
        );
        if (!responsePayload.ok || !responsePayload.entitlements) {
          if (isActive) setEntitlements(null);
          return;
        }
        const row = responsePayload.entitlements;
        const normalizedPlanTier = String(row.planTier || "free").toLowerCase();
        if (!isActive) return;
        setEntitlements({
          subscriptionTier: String(row.subscriptionTier || "free").toLowerCase(),
          subscriptionStatus: String(row.subscriptionStatus || "inactive").toLowerCase(),
          isPro: Boolean(row.isPro),
          planTier: normalizedPlanTier,
          monthlyLimit: Math.max(0, asNumber(row.monthlyLimit, 2)),
          monthlyUsed: Math.max(0, asNumber(row.monthlyUsed, 0)),
          monthlyRemaining: Math.max(0, asNumber(row.monthlyRemaining, 0)),
          usageResetAt:
            typeof row.usageResetAt === "string" && row.usageResetAt.trim().length > 0
              ? row.usageResetAt
              : null,
        });
      } catch (error: unknown) {
        const message = error instanceof Error ? error.message : "";
        if (!isActive || message.toLowerCase().includes("abort")) return;
        setEntitlements(null);
      } finally {
        if (isActive) setIsLoadingEntitlements(false);
      }
    };

    void loadEntitlements();
    return () => {
      isActive = false;
      controller.abort();
    };
  }, [session?.access_token, user?.id]);
  
  // Hide header on studio pages except landing
  if (isStudioPage && !isStudioLanding) return null;
  if (isSharePage) return null;
  
  return (
    <>
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSignIn={signIn}
        onSignUp={signUp}
        onGoogleSignIn={signInWithGoogle}
        onResendConfirmationEmail={resendConfirmationEmail}
        onRequestPasswordReset={requestPasswordReset}
        context="site"
      />
      <Dialog open={showProfilePanel} onOpenChange={setShowProfilePanel}>
        <DialogContent
          className="site-header__profile-panel max-h-[88vh] w-[min(92vw,420px)] gap-0 overflow-hidden rounded-2xl border border-border/80 bg-[#101216]/95 p-0 text-foreground shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl"
          showCloseButton
        >
          <DialogHeader className="site-header__profile-panel-header border-b border-white/10 px-4 py-3 text-left">
            <DialogTitle className="site-header__profile-panel-title text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Account Settings
            </DialogTitle>
          </DialogHeader>
          <div className="site-header__profile-panel-body max-h-[calc(88vh-56px)] overflow-y-auto px-4 py-4">
            <div className="site-header__profile-panel-account mb-4 rounded-xl border border-white/10 bg-black/20 p-4">
              <div className="flex items-center gap-3">
                {avatarPreviewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={avatarPreviewUrl}
                    alt={fullName || "Profile"}
                    className="site-header__profile-panel-avatar h-16 w-16 cursor-pointer rounded-full object-cover"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    onClick={openAvatarPicker}
                  />
                ) : (
                  <button
                    type="button"
                    onClick={openAvatarPicker}
                    className="site-header__profile-panel-avatar-fallback flex h-16 w-16 items-center justify-center rounded-full bg-slate-600 text-3xl font-semibold text-slate-100"
                    aria-label="Select avatar image"
                  >
                    {(fullName || user?.email || "U").charAt(0).toUpperCase()}
                  </button>
                )}
                <div className="min-w-0">
                  <p className="site-header__profile-panel-name truncate text-sm font-semibold text-foreground">{effectiveFullName || "User"}</p>
                  <p className="site-header__profile-panel-id truncate text-xs text-muted-foreground">{accountMainId}</p>
                  <button
                    type="button"
                    onClick={openAvatarPicker}
                    className="site-header__profile-panel-avatar-btn mt-2 inline-flex items-center gap-1.5 rounded-md border border-white/15 bg-white/[0.03] px-2 py-1 text-xs font-medium text-foreground/90 transition hover:bg-white/[0.06]"
                  >
                    <Icons.Image size={12} />
                    Change avatar
                  </button>
                </div>
              </div>
              <input
                ref={avatarInputRef}
                type="file"
                accept="image/*"
                onChange={handleAvatarSelection}
                className="hidden"
              />
            </div>

            <div className="space-y-3.5">
              <div className="space-y-1.5">
                <Label className="site-header__profile-panel-label text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Full Name
                </Label>
                <Input
                  value={fullName}
                  onChange={(event) => setFullName(event.target.value)}
                  className="site-header__profile-panel-input h-10 rounded-lg border-white/10 bg-black/25 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="site-header__profile-panel-label text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Subscription Tier
                </Label>
                <div className="site-header__profile-panel-tier flex h-10 items-center justify-between rounded-lg border border-white/10 bg-black/25 px-3 text-sm">
                  <span className="text-foreground">{formatPlanTierLabel(effectiveEntitlements.planTier)}</span>
                  <Link href="/pricing" className="site-header__profile-panel-upgrade text-xs font-semibold text-blue-400 transition hover:text-blue-300">
                    {effectiveEntitlements.isPro ? "Manage" : "Upgrade"}
                  </Link>
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="site-header__profile-panel-label text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Profile URL (only letters, numbers, and hyphens. Min 3 characters)
                </Label>
                <div className="site-header__profile-panel-slug flex h-10 items-center overflow-hidden rounded-lg border border-white/10 bg-black/25">
                  <span className="site-header__profile-panel-slug-prefix border-r border-white/10 px-3 text-sm text-muted-foreground">
                    foryn.app/
                  </span>
                  <input
                    value={profileSlug}
                    onChange={(event) =>
                      setProfileSlug(
                        event.target.value
                          .toLowerCase()
                          .replace(/[^a-z0-9-]/g, "")
                          .slice(0, 32)
                      )
                    }
                    className="site-header__profile-panel-slug-input h-full w-full bg-transparent px-3 text-sm text-foreground outline-none"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="site-header__profile-panel-label text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Bio (links are supported)
                </Label>
                <Textarea
                  value={bio}
                  onChange={(event) => setBio(event.target.value)}
                  placeholder="Tell us about yourself"
                  className="site-header__profile-panel-textarea min-h-24 rounded-lg border-white/10 bg-black/25 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="site-header__profile-panel-label text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Website (your personal or professional website)
                </Label>
                <Input
                  value={website}
                  onChange={(event) => setWebsite(event.target.value)}
                  placeholder="https://yourwebsite.com"
                  className="site-header__profile-panel-input h-10 rounded-lg border-white/10 bg-black/25 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="site-header__profile-panel-label text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
                  Location
                </Label>
                <Input
                  value={location}
                  onChange={(event) => setLocation(event.target.value)}
                  placeholder="City, Country"
                  className={`site-header__profile-panel-input h-10 rounded-lg bg-black/25 text-sm ${
                    isLocationOverLimit ? "border-red-400/60 focus-visible:ring-red-400/40" : "border-white/10"
                  }`}
                />
                {isLocationOverLimit ? (
                  <p className="text-xs text-red-300">
                    Location must be {LOCATION_CHAR_LIMIT} characters or less.
                  </p>
                ) : null}
              </div>
            </div>
            {profileSaveError ? (
              <p className="site-header__profile-panel-error mt-4 rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {profileSaveError}
              </p>
            ) : null}

            <div className="site-header__profile-panel-footer mt-5 flex items-center justify-end gap-2 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => {
                  setShowProfilePanel(false);
                  setProfileSaveError(null);
                }}
                disabled={isSavingProfile}
                className="site-header__profile-panel-cancel h-9 rounded-md border border-white/10 bg-transparent px-3.5 text-sm font-medium text-muted-foreground transition hover:text-foreground disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleSaveProfileChanges()}
                disabled={isSavingProfile || isLocationOverLimit}
                className="site-header__profile-panel-save h-9 rounded-md bg-blue-600 px-3.5 text-sm font-semibold text-white transition hover:bg-blue-500 disabled:opacity-60"
              >
                {isSavingProfile ? "Saving..." : "Save changes"}
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={showSubscriptionPanel} onOpenChange={setShowSubscriptionPanel}>
        <DialogContent
          className="site-header__subscription-panel max-h-[88vh] w-[min(92vw,420px)] gap-0 overflow-hidden rounded-2xl border border-border/80 bg-[#101216]/95 p-0 text-foreground shadow-[0_24px_80px_rgba(0,0,0,0.45)] backdrop-blur-xl"
          showCloseButton
        >
          <DialogHeader className="site-header__subscription-panel-header border-b border-white/10 px-4 py-3 text-left">
            <DialogTitle className="site-header__subscription-panel-title text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
              Manage Subscription
            </DialogTitle>
          </DialogHeader>
          <div className="site-header__subscription-panel-body space-y-4 px-4 py-4">
            {shouldShowBillingLoadingState ? (
              <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-4 text-sm text-muted-foreground">
                Loading subscription...
              </div>
            ) : (
              <div className="rounded-xl border border-white/10 bg-black/20 p-3">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="text-sm font-semibold text-foreground">
                      {activeBillingDetails?.plan?.label || formatPlanTierLabel(effectiveEntitlements.planTier)}
                    </div>
                    {billingPlanDescription ? (
                      <div className="mt-0.5 text-xs text-muted-foreground">{billingPlanDescription}</div>
                    ) : null}
                  </div>
                  <span className="rounded-md border border-white/10 bg-white/5 px-2 py-0.5 text-xs font-semibold capitalize text-muted-foreground">
                    {activeBillingDetails?.subscription?.cancelAtCycleEnd
                      ? "Cancelling"
                      : activeBillingDetails?.subscription?.status || effectiveEntitlements.subscriptionStatus}
                  </span>
                </div>

                {billingPeriodEndLabel ? (
                  <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span>{activeBillingDetails?.subscription?.cancelAtCycleEnd ? "Access until" : "Renews"}</span>
                    <span className="text-foreground">{billingPeriodEndLabel}</span>
                  </div>
                ) : null}

                {activeBillingDetails?.paymentMethod ? (
                  <div className="mt-2 flex items-center justify-between gap-3 text-xs text-muted-foreground">
                    <span>Payment</span>
                    <span className="truncate text-foreground">
                      {activeBillingDetails.paymentMethod.last4
                        ? `${activeBillingDetails.paymentMethod.label} ending ${activeBillingDetails.paymentMethod.last4}`
                        : activeBillingDetails.paymentMethod.display}
                    </span>
                  </div>
                ) : null}
              </div>
            )}

            {billingDetailsError ? (
              <p className="rounded-lg border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
                {billingDetailsError}
              </p>
            ) : null}

            {activeBillingDetails?.subscription?.cancelAtCycleEnd ? (
              <p className="rounded-lg border border-amber-400/25 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
                Your plan is already scheduled to stop at the end of this billing period.
              </p>
            ) : null}

            <div className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="text-sm font-semibold text-foreground">Cancellation</div>
              <p className="mt-1 text-xs text-muted-foreground">
                {canCancelSubscription
                  ? "Cancel your paid plan at the end of the current billing period."
                  : activeBillingDetails?.subscription?.cancelAtCycleEnd
                    ? "Cancellation is already scheduled. Access stays active until the current period ends."
                    : hasManagedSubscription
                      ? "There is no active paid subscription available to cancel right now."
                      : "You are currently on the Hobby plan. There is no paid subscription to cancel."}
              </p>
              <div className="mt-3 flex justify-end">
                <button
                  type="button"
                  onClick={() => void handleCancelSubscription()}
                  disabled={!canCancelSubscription || isCancellingSubscription}
                  className="h-9 rounded-md border border-red-400/30 bg-red-500/10 px-3.5 text-sm font-semibold text-red-200 transition hover:bg-red-500/15 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {isCancellingSubscription
                    ? "Cancelling..."
                    : canCancelSubscription
                      ? "Cancel plan"
                      : activeBillingDetails?.subscription?.cancelAtCycleEnd
                        ? "Cancellation scheduled"
                        : "No active plan to cancel"}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setShowSubscriptionPanel(false)}
                className="h-9 rounded-md border border-white/10 bg-transparent px-3.5 text-sm font-medium text-muted-foreground transition hover:text-foreground"
              >
                Close
              </button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
      <header
        className={`site-header sticky top-0 z-50 border-b backdrop-blur ${
          isStudioPage
            ? "bg-[#0a0a0a]/95 supports-[backdrop-filter]:bg-[#0a0a0a]/92"
            : "bg-background/80 supports-[backdrop-filter]:bg-background/60"
        }`}
      >
        <div className="mx-auto flex h-16 w-full max-w-[1200px] items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-0">
            <span className="brand-wordmark text-foreground text-[1.1rem]">
              {siteConfig.name.toLowerCase()}
            </span>
          </Link>
          <nav className="hidden items-center gap-6 text-sm font-medium md:flex">
            {siteConfig.nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => handleNavClick(item.href)}
                onMouseEnter={() => prefetchRoute(item.href)}
                onFocus={() => prefetchRoute(item.href)}
                className="site-header__nav-link text-muted-foreground transition-colors hover:text-foreground"
              >
                {item.title}
              </Link>
            ))}
          </nav>
          <div className="flex items-center gap-1.5">
            <div ref={profileRef} className="site-header__profile relative flex items-center gap-2">
              <Button
                type="button"
                onClick={() => {
                  if (user) {
                    setShowProfileMenu((prev) => !prev);
                  } else {
                    setShowAuthModal(true);
                  }
                }}
                variant="ghost"
                size="icon"
                className="site-header__profile-trigger size-8 rounded-full p-0"
                title={user ? accountMainId || "Profile" : "Sign In"}
              >
                {user ? (
                  effectiveAvatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={effectiveAvatarUrl}
                      alt="Profile"
                      className="h-7 w-7 rounded-full object-cover"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                    />
                  ) : (
                    <span className="bg-muted text-foreground flex h-7 w-7 items-center justify-center rounded-full text-[11px] font-semibold">
                      {user.email?.charAt(0).toUpperCase() || "U"}
                    </span>
                  )
                ) : (
                  <Icons.User size={16} />
                )}
              </Button>
              {showPlanBadge ? (
                <Badge
                  variant="secondary"
                  className="site-header__plan-badge rounded-md border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em] text-foreground"
                  title="Subscription tier"
                >
                  {planBadgeLabel}
                </Badge>
              ) : null}
              {showProfileMenu && user ? (
                <div className="site-header__profile-menu absolute right-0 top-full z-[70] mt-2 w-[min(92vw,360px)] max-h-[calc(100dvh-5.5rem)] overflow-y-auto overflow-x-hidden rounded-2xl border border-border/80 bg-[#101216]/95 text-foreground shadow-[0_20px_60px_rgba(0,0,0,0.45)] backdrop-blur-xl">
                  <div className="site-header__profile-menu-header flex items-center justify-between border-b border-white/10 px-4 py-3">
                    <div className="site-header__profile-menu-title text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                      Account
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowProfileMenu(false)}
                      className="site-header__profile-menu-close inline-flex h-7 w-7 items-center justify-center rounded-full border border-white/10 text-muted-foreground transition hover:border-white/20 hover:text-foreground"
                      aria-label="Close profile panel"
                    >
                      <Icons.X size={14} />
                    </button>
                  </div>

                  <div className="site-header__profile-menu-body space-y-3 px-4 py-4">
                    <div className="site-header__profile-menu-account flex items-center gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
                      {effectiveAvatarUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={effectiveAvatarUrl}
                          alt={effectiveFullName || "Profile"}
                          className="site-header__profile-menu-avatar h-11 w-11 rounded-full object-cover"
                          referrerPolicy="no-referrer"
                          loading="lazy"
                        />
                      ) : (
                        <span className="site-header__profile-menu-avatar-fallback flex h-11 w-11 items-center justify-center rounded-full bg-slate-600 text-2xl font-semibold text-slate-100">
                          {(effectiveFullName || user.email || "U").charAt(0).toUpperCase()}
                        </span>
                      )}
                      <div className="min-w-0">
                        <div className="site-header__profile-menu-name truncate text-base font-semibold text-foreground">
                          {effectiveFullName || "User"}
                        </div>
                        <div className="site-header__profile-menu-id truncate text-xs text-muted-foreground">{accountMainId}</div>
                      </div>
                    </div>

                    <div className="site-header__profile-menu-usage space-y-2 rounded-xl border border-white/10 bg-black/20 p-3">
                      <div className="flex items-center justify-between text-xs text-muted-foreground">
                        <span>Monthly credits</span>
                        <span className="font-semibold text-foreground">
                          {effectiveEntitlements.monthlyUsed}/{effectiveEntitlements.monthlyLimit} credits
                        </span>
                      </div>
                      <div className="site-header__profile-menu-meter h-1.5 rounded-full bg-white/10">
                        <div
                          className="site-header__profile-menu-meter-fill h-1.5 rounded-full bg-white/40 transition-[width]"
                          style={{ width: `${monthlyUsagePercent}%` }}
                        />
                      </div>

                      <div className="site-header__profile-menu-reset rounded-lg border border-white/10 bg-white/5 p-2.5">
                        <div className="site-header__profile-menu-reset-label text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                          Usage reset
                        </div>
                        <div className="mt-1 flex items-center justify-between text-xs text-muted-foreground">
                          <span>Next reset</span>
                          <span>{nextUsageResetLabel}</span>
                        </div>
                      </div>
                    </div>

                    <div className="site-header__profile-menu-actions space-y-1 border-t border-white/10 pt-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowProfileMenu(false);
                          router.push(`/profile/${encodeURIComponent(user.id)}`);
                        }}
                        className={profileMenuItemClass}
                        onMouseEnter={() => prefetchRoute(`/profile/${encodeURIComponent(user.id)}`)}
                        onFocus={() => prefetchRoute(`/profile/${encodeURIComponent(user.id)}`)}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Icons.User size={15} />
                          Profile
                        </span>
                        <Icons.ChevronRight size={14} className="text-muted-foreground transition group-hover:text-foreground" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          startTransition(() => {
                            setShowProfileMenu(false);
                            setShowSubscriptionPanel(true);
                          });
                        }}
                        className={profileMenuItemClass}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Icons.CreditCard size={15} />
                          Manage subscription
                        </span>
                        <Icons.ChevronRight size={14} className="text-muted-foreground transition group-hover:text-foreground" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          startTransition(() => {
                            setShowProfileMenu(false);
                            setShowProfilePanel(true);
                          });
                        }}
                        className={profileMenuItemClass}
                      >
                        <span className="inline-flex items-center gap-2.5">
                          <Icons.Settings size={15} />
                          Settings
                        </span>
                        <Icons.ChevronRight size={14} className="text-muted-foreground transition group-hover:text-foreground" />
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await signOut();
                          setShowProfileMenu(false);
                        }}
                        className={`${profileMenuItemClass} site-header__profile-menu-item--logout`}
                      >
                        <span className="site-header__profile-menu-logout-label inline-flex items-center gap-2.5 text-red-300">
                          <Icons.LogOut size={15} />
                          Log out
                        </span>
                        <Icons.ChevronRight size={14} className="text-muted-foreground transition group-hover:text-foreground" />
                      </button>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
        <div className="border-t md:hidden">
          <nav className="text-muted-foreground flex gap-3 overflow-x-auto px-4 py-3 text-sm font-medium">
            {siteConfig.nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                onClick={() => handleNavClick(item.href)}
                onMouseEnter={() => prefetchRoute(item.href)}
                onFocus={() => prefetchRoute(item.href)}
                className="shrink-0"
              >
                {item.title}
              </Link>
            ))}
          </nav>
        </div>
      </header>
    </>
  );
}
