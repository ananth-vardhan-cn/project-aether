"use client";

import { useState } from "react";

import { PricingPlans } from "@/components/pricing-plans";
import { PricingStatus, type Entitlements } from "@/components/pricing-status";

export function PricingView() {
  const [entitlements, setEntitlements] = useState<Entitlements | null>(null);

  return (
    <div className="pricing-view">
      <PricingStatus onEntitlements={setEntitlements} hideUI />
      <PricingPlans
        currentTier={entitlements?.subscriptionTier ?? null}
        currentStatus={entitlements?.subscriptionStatus ?? null}
        isPro={Boolean(entitlements?.isPro)}
      />
    </div>
  );
}
