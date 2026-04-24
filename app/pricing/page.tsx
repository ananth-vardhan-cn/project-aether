import { headers } from "next/headers";

import { PricingView } from "@/components/pricing-view";

export const dynamic = "force-dynamic";

function normalizeCountry(value: string | null) {
  return String(value || "").trim().toUpperCase();
}

export default async function PricingPage() {
  const requestHeaders = await headers();
  const country = normalizeCountry(
    requestHeaders.get("x-vercel-ip-country")
    || requestHeaders.get("cf-ipcountry")
    || requestHeaders.get("x-country-code")
  );
  const billingCurrency = country === "IN" ? "inr" : "usd";

  return (
    <section className="pricing-page relative isolate">
      <div
        aria-hidden="true"
        className="pricing-page__ambient pointer-events-none absolute inset-0 overflow-hidden"
      >
        <div className="pricing-page__orb pricing-page__orb--1 absolute -top-40 left-1/2 h-[460px] w-[920px] -translate-x-1/2 rounded-full bg-foreground/5 blur-3xl" />
        <div className="pricing-page__orb pricing-page__orb--2 absolute -top-24 left-[6%] h-64 w-64 rounded-full bg-primary/8 blur-3xl" />
        <div className="pricing-page__orb pricing-page__orb--3 absolute top-48 right-[-140px] h-[420px] w-[420px] rounded-full bg-primary/6 blur-3xl" />
      </div>

      <div className="pricing-page__content mx-auto w-full max-w-7xl px-4 pb-14 pt-6 sm:px-6 lg:px-8">
        <header className="pricing-page__header flex flex-col items-center text-center">
          <h1 className="pricing-page__title text-5xl font-semibold tracking-tight text-foreground sm:text-6xl">
            Pricing
          </h1>
        </header>

        <div className="pricing-page__view mt-6">
          <PricingView initialCurrency={billingCurrency} />
        </div>
      </div>
    </section>
  );
}
