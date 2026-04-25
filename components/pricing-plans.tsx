"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";

import { getClientAuthSession } from "@/aether/lib/clientAuthSession";
import { capturePostHogEvent } from "@/lib/posthog-client";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";

type Billing = "monthly" | "annual";
type BillingCurrency = "usd" | "inr";

type Plan = {
  key: "free" | "pro" | "plus" | "ultra";
  name: string;
  blurb: string;
  highlight?: boolean;
  monthly: { top: string; bottom?: string };
  annual: { top: string; bottom?: string };
  features: string[];
  cta: { label: string; href?: string; variant: "default" | "outline"; disabled?: boolean };
  footerNote?: ReactNode;
};

type BillingCheckoutResponse = {
  provider?: "razorpay";
  checkoutUrl?: string;
  sessionId?: string;
  razorpay?: {
    keyId?: string;
    subscriptionId?: string;
  };
};

type RazorpayCheckoutSuccess = {
  razorpay_payment_id?: string;
  razorpay_subscription_id?: string;
  razorpay_signature?: string;
};

type RazorpayInstance = {
  open: () => void;
};

type RazorpayOptions = {
  key: string;
  subscription_id: string;
  name?: string;
  description?: string;
  handler?: (response: RazorpayCheckoutSuccess) => void;
  modal?: {
    ondismiss?: () => void;
  };
};

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayOptions) => RazorpayInstance;
  }
}

let razorpayScriptPromise: Promise<void> | null = null;
const PLUS_YEARLY_SAVINGS_LABEL = "Save 17%";

function ensureRazorpayCheckoutScript() {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.Razorpay) return Promise.resolve();
  if (razorpayScriptPromise) return razorpayScriptPromise;

  razorpayScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-aether-razorpay="1"]');
    if (existing) {
      existing.addEventListener("load", () => resolve(), { once: true });
      existing.addEventListener("error", () => reject(new Error("Unable to load Razorpay checkout.")), { once: true });
      return;
    }

    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.dataset.aetherRazorpay = "1";
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Unable to load Razorpay checkout."));
    document.head.appendChild(script);
  });

  return razorpayScriptPromise;
}

function CheckoutButtonLoadingLabel() {
  return (
    <span className="inline-flex items-center gap-2">
      <span>Opening Razorpay</span>
      <span className="inline-flex items-end gap-1" aria-hidden="true">
        {[0, 1, 2].map((index) => (
          <span
            key={index}
            className="inline-block h-1.5 w-1.5 rounded-full bg-current animate-pulse"
            style={{ animationDelay: `${index * 180}ms` }}
          />
        ))}
      </span>
    </span>
  );
}

export function PricingPlans(props: {
  currentTier?: string | null;
  currentStatus?: string | null;
  isPro?: boolean;
  initialCurrency?: BillingCurrency;
}) {
  const [billing, setBilling] = useState<Billing>("monthly");
  const [activePlanRequest, setActivePlanRequest] = useState<Plan["key"] | null>(null);
  const [billingError, setBillingError] = useState<string | null>(null);
  const isAnnual = billing === "annual";
  const currency = props.initialCurrency === "inr" ? "inr" : "usd";
  const isInr = currency === "inr";

  useEffect(() => {
    if (typeof window === "undefined") return;

    const preload = () => {
      void ensureRazorpayCheckoutScript().catch(() => {
        // Best-effort preload only. We still fall back to the hosted checkout URL later.
      });
    };

    if (typeof window.requestIdleCallback === "function") {
      const handle = window.requestIdleCallback(preload, { timeout: 1500 });
      return () => window.cancelIdleCallback?.(handle);
    }

    const handle = window.setTimeout(preload, 300);
    return () => window.clearTimeout(handle);
  }, []);

  const plans = useMemo<Plan[]>(
    () => [
      {
        key: "free",
        name: "Hobby",
        blurb: "Starter access",
        monthly: { top: "Free" },
        annual: { top: "Free" },
        features: ["2 monthly AI prompts", "2 pages per project", "Personal use only"],
        cta: { label: "Get Started", href: "/studio", variant: "outline" },
      },
      {
        key: "pro",
        name: "Pro",
        blurb: "Higher limits & premium features",
        monthly: { top: isInr ? "INR 2,000/mo." : "$20/mo.", bottom: "Billed monthly" },
        annual: {
          top: isInr ? "INR 2,000/mo." : "$20/mo.",
          bottom: isInr ? "Billed annually (INR 24,000)" : "Billed annually ($240)",
        },
        features: [
          "Everything in Hobby, plus:",
          "100 monthly AI prompts",
          "100 pages per project",
          "Custom domain",
          "Commercial use",
          "Export HTML files",
          "Pro Templates/Components",
        ],
        cta: { label: "Get Pro", variant: "default" },
      },
      {
        key: "plus",
        name: "Plus",
        blurb: "Maximum for power users",
        highlight: true,
        monthly: { top: isInr ? "INR 4,000/mo." : "$40/mo.", bottom: "Billed monthly" },
        annual: {
          top: isInr ? "INR 3,333/mo." : "$33.33/mo.",
          bottom: isInr ? "Billed annually (INR 40,000)" : "Billed annually ($400)",
        },
        features: ["Everything in Pro, plus:", "220 monthly AI prompts", "Access to new features", "All Pro features"],
        cta: { label: "Get Plus", variant: "outline" },
      },
      {
        key: "ultra",
        name: "Ultra",
        blurb: "Ultra plan for teams",
        monthly: { top: isInr ? "INR 10,000/mo." : "$100/mo.", bottom: "Billed monthly" },
        annual: {
          top: isInr ? "INR 10,000/mo." : "$100/mo.",
          bottom: isInr ? "Billed annually (INR 120,000)" : "Billed annually ($1200)",
        },
        features: ["Everything in Plus, plus:", "480 monthly AI prompts", "Priority support", "All Plus features"],
        cta: { label: "Get Ultra", variant: "outline" },
      },
    ],
    [isInr]
  );

  const currentPlanKey = (() => {
    const hasExplicitTier = props.currentTier != null;
    const hasExplicitStatus = props.currentStatus != null;
    if (!hasExplicitTier && !hasExplicitStatus && !props.isPro) return null;

    const tier = String(props.currentTier || "").trim().toLowerCase();
    const status = String(props.currentStatus || "").trim().toLowerCase();
    const active = status === "active" || status === "trialing";
    if (!active) return "free" as const;
    if (tier === "pro" || tier === "plus" || tier === "ultra") return tier;
    if (tier === "max") return "plus" as const;
    if (tier === "elite") return "ultra" as const;
    if (props.isPro) return "pro" as const;
    return "free" as const;
  })();

  const Check = ({ className }: { className?: string }) => (
    <svg
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden="true"
      className={className || "h-4 w-4"}
    >
      <path
        d="M16.25 5.75L8.25 13.75L3.75 9.25"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );

  const requestWithSession = async <T,>(url: string, body?: Record<string, unknown>): Promise<T> => {
    const { accessToken } = await getClientAuthSession();
    if (!accessToken) throw new Error("Sign in to manage billing.");

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${accessToken}`,
      },
      body: body ? JSON.stringify(body) : "{}",
      cache: "no-store",
    });

    const payload = (await response.json().catch(() => null)) as null | {
      error?: string;
      [key: string]: unknown;
    };
    if (!response.ok) {
      throw new Error(payload?.error || "Billing request failed.");
    }
    return (payload || {}) as T;
  };

  const startCheckout = async (planKey: Plan["key"]) => {
    if (planKey === "free") {
      window.location.href = "/studio";
      return;
    }
    const paidPlan = planKey as Exclude<Plan["key"], "free">;
    setActivePlanRequest(planKey);
    setBillingError(null);
    capturePostHogEvent("checkout_started", {
      source: "pricing",
      plan: paidPlan,
      billing_interval: billing,
      billing_currency: currency,
    });
    try {
      const scriptReadyPromise = ensureRazorpayCheckoutScript().then(
        () => true,
        () => false
      );
      const response = await requestWithSession<BillingCheckoutResponse>("/api/billing/checkout", {
        plan: paidPlan,
        interval: billing,
        currency,
      });

      const keyId = typeof response.razorpay?.keyId === "string" ? response.razorpay.keyId : "";
      const subscriptionId = typeof response.razorpay?.subscriptionId === "string" ? response.razorpay.subscriptionId : "";
      if (!keyId || !subscriptionId) {
        throw new Error("Razorpay checkout configuration is incomplete.");
      }

      try {
        const scriptReady = await scriptReadyPromise;
        if (!scriptReady) throw new Error("Razorpay checkout is unavailable.");
        const RazorpayCtor = window.Razorpay;
        if (!RazorpayCtor) throw new Error("Razorpay checkout is unavailable.");

        const checkout = new RazorpayCtor({
          key: keyId,
          subscription_id: subscriptionId,
          name: "Foryn",
          description: `${paidPlan.toUpperCase()} (${billing}, ${currency.toUpperCase()})`,
          handler: () => {
            window.location.assign("/pricing?status=processing&provider=razorpay");
          },
          modal: {
            ondismiss: () => {
              setBillingError("Payment window closed before completion.");
            },
          },
        });
        checkout.open();
        return;
      } catch {
        // Fall back to hosted page if script load/open fails.
      }

      const checkoutUrl = typeof response.checkoutUrl === "string" ? response.checkoutUrl : "";
      if (!checkoutUrl) throw new Error("Unable to start checkout.");
      window.location.href = checkoutUrl;
    } catch (err: unknown) {
      setBillingError(err instanceof Error ? err.message : "Unable to start checkout.");
    } finally {
      setActivePlanRequest(null);
    }
  };

  return (
    <div className="pricing-plans space-y-8">
      <div className="pricing-plans__billing flex flex-col items-center gap-3">
        <div className="pricing-plans__billing-row relative flex items-center justify-center">
          <SegmentedControl
            value={billing}
            onValueChange={setBilling}
            options={[
              { value: "monthly", label: "Monthly" },
              { value: "annual", label: "Yearly" },
            ]}
            className="pricing-plans__billing-toggle bg-card/60"
            buttonClassName="pricing-plans__billing-toggle-btn px-6 py-2.5"
          />
          {!isAnnual ? (
            <span className="pricing-plans__billing-offer pointer-events-none absolute -top-2 right-0 translate-x-[42%] inline-flex items-center rounded-full border border-blue-400/25 bg-[#111827] px-2 py-0.5 text-[9px] font-semibold uppercase tracking-[0.14em] text-blue-300 shadow-[0_10px_22px_-18px_rgba(59,130,246,0.7)]">
              {PLUS_YEARLY_SAVINGS_LABEL}
            </span>
          ) : null}
        </div>
      </div>
      {billingError ? (
        <p className="pricing-plans__error text-xs text-red-500">{billingError}</p>
      ) : null}

      <div className="pricing-plans__header flex items-center justify-between">
        <h2 className="pricing-plans__section-title text-sm font-medium text-muted-foreground">Individual Plans</h2>
      </div>

      <div className="pricing-plans__grid grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const price = isAnnual ? plan.annual : plan.monthly;
          const isCurrent = currentPlanKey != null && plan.key === currentPlanKey;
          const showPopular = Boolean(plan.highlight && isAnnual && plan.key === "plus");
          const popularLabel = PLUS_YEARLY_SAVINGS_LABEL;
          const useHighlightedCta = showPopular && !isCurrent;
          const cardTone = isCurrent
            ? "border-primary/55 bg-card/70 ring-1 ring-primary/25 shadow-[0_30px_60px_-45px_rgba(0,0,0,0.55)]"
            : plan.highlight
              ? "border-border/80 bg-card/70 shadow-[0_26px_55px_-46px_rgba(0,0,0,0.55)]"
              : "border-border/80 bg-card/60 shadow-[0_26px_55px_-46px_rgba(0,0,0,0.55)]";
          const planToneClass = isCurrent
            ? "pricing-plan-card--current"
            : plan.highlight
              ? "pricing-plan-card--highlight"
              : "";

          const shouldDisableCurrentCheckout = isCurrent && !plan.cta.href;
          const ctaClassName = useHighlightedCta
            ? "!bg-foreground !text-background hover:!bg-foreground/90 hover:!text-background !border-transparent"
            : "";
          const ctaBaseClassName = "pricing-plan-card__cta w-full max-w-[220px] self-center rounded-full px-7";

          return (
            <div
              key={plan.key}
              className={`pricing-plan-card relative flex flex-col overflow-visible rounded-2xl border p-7 micro ${cardTone} ${planToneClass}`}
              aria-current={isCurrent ? "true" : undefined}
            >
              {showPopular ? (
                <div className="pricing-plan-card__popular absolute left-1/2 top-0 z-20 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white/15 bg-zinc-950 px-3.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-blue-400 shadow-[0_10px_30px_-18px_rgba(0,0,0,0.8)]">
                  {popularLabel}
                </div>
              ) : null}
              <div aria-hidden="true" className="pricing-plan-card__tone pointer-events-none absolute inset-0">
                <div className="pricing-plan-card__tone-gradient absolute inset-0 bg-gradient-to-b from-white/6 via-white/2 to-transparent opacity-70" />
              </div>

              <div className="relative flex flex-1 flex-col">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="pricing-plan-card__name text-2xl font-semibold tracking-tight text-foreground">{plan.name}</p>
                      {plan.key === "plus" ? (
                        <span className="pricing-plan-card__recommended text-sm font-semibold text-[#ff8a00]">
                          Recommended
                        </span>
                      ) : null}
                    </div>
                    <p className="pricing-plan-card__price mt-1 text-2xl font-semibold tracking-tight text-foreground">{price.top}</p>
                    {price.bottom ? (
                      <p className="pricing-plan-card__price-note mt-1 text-sm text-muted-foreground">{price.bottom}</p>
                    ) : (
                      <p className="pricing-plan-card__price-note mt-1 text-sm text-muted-foreground">&nbsp;</p>
                    )}
                  </div>
                </div>

                <div className="mt-6">
                  <p className="pricing-plan-card__includes text-sm font-medium text-muted-foreground">Includes:</p>
                  <ul className="pricing-plan-card__features mt-4 space-y-3 text-sm text-muted-foreground">
                    {plan.features.map((item) => {
                      const trimmed = String(item || "").trim();
                      const isHeader = trimmed.endsWith(":");
                      return (
                        <li key={item} className="pricing-plan-card__feature flex gap-2">
                          <span className="pricing-plan-card__feature-icon mt-0.5 text-foreground/80">
                            <Check className="h-4 w-4" />
                          </span>
                          <span className={isHeader ? "pricing-plan-card__feature-text pricing-plan-card__feature-text--header font-medium text-foreground/85" : "pricing-plan-card__feature-text min-w-0"}>
                            {isHeader ? trimmed : item}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>

                <div className="mt-auto pt-8">
                {plan.cta.href ? (
                  <Button
                    asChild
                    size="lg"
                    variant={plan.cta.variant}
                    className={ctaBaseClassName}
                  >
                    <Link href={plan.cta.href}>{plan.cta.label}</Link>
                  </Button>
                ) : (
                  <Button
                    variant={isCurrent ? "outline" : plan.cta.variant}
                    size="lg"
                    className={`${ctaBaseClassName} ${ctaClassName}`}
                    disabled={activePlanRequest !== null || shouldDisableCurrentCheckout}
                    onMouseEnter={() => {
                      void ensureRazorpayCheckoutScript().catch(() => {});
                    }}
                    onFocus={() => {
                      void ensureRazorpayCheckoutScript().catch(() => {});
                    }}
                    onClick={() => {
                      if (shouldDisableCurrentCheckout) return;
                      void startCheckout(plan.key);
                    }}
                  >
                    {activePlanRequest === plan.key ? <CheckoutButtonLoadingLabel /> : isCurrent ? "Current plan" : plan.cta.label}
                  </Button>
                )}

                {plan.footerNote ?? null}
                </div>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
