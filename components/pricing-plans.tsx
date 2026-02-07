"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";

type Billing = "monthly" | "annual";

type Plan = {
  key: "free" | "pro" | "max" | "ultra";
  name: string;
  blurb: string;
  badge?: string;
  highlight?: boolean;
  monthly: { top: string; bottom?: string };
  annual: { top: string; bottom?: string };
  features: string[];
  cta: { label: string; href?: string; variant: "default" | "outline"; disabled?: boolean };
  footerNote?: ReactNode;
};

export function PricingPlans() {
  const [billing, setBilling] = useState<Billing>("annual");
  const isAnnual = billing === "annual";

  const plans = useMemo<Plan[]>(
    () => [
      {
        key: "free",
        name: "Free",
        blurb: "All AI models with daily limits",
        monthly: { top: "$0" },
        annual: { top: "$0" },
        features: ["10 monthly AI prompts (3 daily prompts)", "2 pages per project", "Personal use only"],
        cta: { label: "Get Started", href: "/studio", variant: "outline" },
      },
      {
        key: "pro",
        name: "Pro",
        blurb: "Higher limits & premium features",
        badge: "Most popular",
        highlight: true,
        monthly: { top: "$20/mo", bottom: "Billed monthly" },
        annual: { top: "$16.67/mo", bottom: "Billed annually ($200)" },
        features: [
          "Everything in Free, plus:",
          "120 monthly AI prompts (100+20 bonus)",
          "100 pages per project",
          "Custom domain",
          "Commercial use",
          "Export HTML files and Figma",
          "Pro Templates/Components",
          "Private Share & Subdomains",
        ],
        cta: { label: "Upgrade to Pro", variant: "default", disabled: true },
        footerNote: (
          <p className="text-center text-xs text-muted-foreground">
            Payments aren&apos;t wired yet. For now, set{" "}
            <code className="rounded bg-muted px-1 py-0.5">
              profiles.subscription_status=active
            </code>{" "}
            and{" "}
            <code className="rounded bg-muted px-1 py-0.5">
              profiles.subscription_tier=pro
            </code>
            .
          </p>
        ),
      },
      {
        key: "max",
        name: "Max",
        blurb: "Maximum for power users",
        monthly: { top: "$40/mo", bottom: "Billed monthly" },
        annual: { top: "$33.33/mo", bottom: "Billed annually ($400)" },
        features: ["Everything in Pro, plus:", "240 monthly AI prompts (200+40 bonus)", "Access to new features", "All Pro features"],
        cta: { label: "Upgrade to Max", variant: "outline", disabled: true },
      },
      {
        key: "ultra",
        name: "Ultra",
        blurb: "Ultra plan for teams",
        monthly: { top: "$100/mo", bottom: "Billed monthly" },
        annual: { top: "$83.33/mo", bottom: "Billed annually ($1000)" },
        features: ["Everything in Max, plus:", "560 monthly AI prompts (500+60 bonus)", "Priority support", "All Max features"],
        cta: { label: "Upgrade to Ultra", variant: "outline", disabled: true },
      },
    ],
    []
  );

  return (
    <div className="mt-10">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 rounded-full border border-border bg-card p-1 shadow-sm">
          <button
            type="button"
            onClick={() => setBilling("monthly")}
            className={`rounded-full px-4 py-2 text-xs font-semibold micro ${
              billing === "monthly"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setBilling("annual")}
            className={`rounded-full px-4 py-2 text-xs font-semibold micro ${
              billing === "annual"
                ? "bg-foreground text-background"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            Annual
          </button>
        </div>
        <div className="text-xs text-muted-foreground">{isAnnual ? "Save 17%" : "\u00A0"}</div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((plan) => {
          const price = isAnnual ? plan.annual : plan.monthly;
          return (
            <div
              key={plan.key}
              className={`relative rounded-2xl border bg-card p-6 shadow-sm ${
                plan.highlight ? "border-primary/40 ring-1 ring-primary/20" : "border-border"
              } ${plan.badge ? "pt-12" : ""}`}
            >
              {plan.badge ? (
                <div className="absolute right-4 top-4 rounded-full bg-primary/10 px-3 py-1 text-[11px] font-semibold text-primary">
                  {plan.badge}
                </div>
              ) : null}

              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-foreground">{plan.name}</p>
                  <p className="mt-1 text-xs text-muted-foreground">{plan.blurb}</p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-semibold text-foreground">{price.top}</p>
                  {price.bottom ? (
                    <p className="mt-1 text-[11px] text-muted-foreground">{price.bottom}</p>
                  ) : null}
                </div>
              </div>

              <ul className="mt-6 space-y-2 text-sm text-muted-foreground">
                {plan.features.map((item) => (
                  <li key={item}>- {item}</li>
                ))}
              </ul>

              <div className="mt-6 space-y-2">
                {plan.cta.href ? (
                  <Button asChild variant={plan.cta.variant} className="w-full rounded-full">
                    <Link href={plan.cta.href}>{plan.cta.label}</Link>
                  </Button>
                ) : (
                  <Button
                    variant={plan.cta.variant}
                    className="w-full rounded-full"
                    disabled={Boolean(plan.cta.disabled)}
                  >
                    {plan.cta.label}
                  </Button>
                )}

                {plan.footerNote ?? null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
