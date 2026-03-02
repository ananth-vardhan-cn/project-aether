"use client";

import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

import { useAuth } from "@/aether/hooks/useAuth";

export type Entitlements = {
  subscriptionTier: string;
  subscriptionStatus: string;
  isPro: boolean;
};

type CheckoutSyncState = "idle" | "processing" | "confirmed" | "timeout" | "cancelled";

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

function isPaidEntitlements(value: Entitlements | null) {
  if (!value) return false;
  if (value.isPro) return true;
  const tier = String(value.subscriptionTier || "").toLowerCase();
  const status = String(value.subscriptionStatus || "").toLowerCase();
  return status === "active" && ["pro", "plus", "max", "ultra", "elite"].includes(tier);
}

export function PricingStatus({
  onEntitlements,
  hideUI,
}: {
  onEntitlements?: (value: Entitlements | null) => void;
  hideUI?: boolean;
}) {
  const { session, user } = useAuth();
  const searchParams = useSearchParams();
  const checkoutStatus = String(searchParams.get("status") || "").trim().toLowerCase();
  const checkoutProvider = String(searchParams.get("provider") || "").trim().toLowerCase();
  const checkoutSessionId = String(searchParams.get("session_id") || "").trim();
  const shouldPollForActivation = checkoutStatus === "processing" || checkoutStatus === "success";
  const shouldAttemptStripeSync = shouldPollForActivation && checkoutProvider === "stripe" && Boolean(checkoutSessionId);

  const [status, setStatus] = useState<Entitlements | null>(null);
  const [loading, setLoading] = useState(false);
  const [syncState, setSyncState] = useState<CheckoutSyncState>(checkoutStatus === "cancelled" ? "cancelled" : "idle");

  useEffect(() => {
    let active = true;
    setStatus(null);
    setSyncState(checkoutStatus === "cancelled" ? "cancelled" : "idle");

    if (!session?.access_token) {
      onEntitlements?.(null);
      return;
    }

    const loadEntitlements = async () => {
      const res = await fetch("/api/entitlements", {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: "no-store",
      });
      const body = (await res.json().catch(() => null)) as null | {
        entitlements?: Entitlements;
      };
      if (!res.ok || !body?.entitlements) return null;
      return body.entitlements;
    };

    const run = async () => {
      setLoading(true);
      try {
        if (shouldPollForActivation) {
          setSyncState("processing");
          let stripeSyncAttempts = 0;
          const maxStripeSyncAttempts = 3;
          const maxAttempts = 12;
          for (let attempt = 0; attempt < maxAttempts; attempt++) {
            if (shouldAttemptStripeSync && stripeSyncAttempts < maxStripeSyncAttempts) {
              stripeSyncAttempts += 1;
              try {
                await fetch("/api/billing/sync", {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${session.access_token}`,
                  },
                  body: JSON.stringify({
                    provider: "stripe",
                    sessionId: checkoutSessionId,
                  }),
                  cache: "no-store",
                });
              } catch {
                // Ignore sync failures and fall back to polling entitlements (webhook-driven).
              }
            }

            const entitlements = await loadEntitlements();
            if (!active) return;

            if (entitlements) {
              setStatus(entitlements);
              onEntitlements?.(entitlements);
              if (isPaidEntitlements(entitlements)) {
                setSyncState("confirmed");
                return;
              }
            }

            if (attempt < maxAttempts - 1) {
              await wait(2500);
              if (!active) return;
            }
          }

          setSyncState("timeout");
          return;
        }

        const entitlements = await loadEntitlements();
        if (!active) return;
        if (entitlements) {
          setStatus(entitlements);
          onEntitlements?.(entitlements);
        } else {
          onEntitlements?.(null);
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [checkoutStatus, session?.access_token, shouldPollForActivation, shouldAttemptStripeSync, checkoutSessionId, onEntitlements]);

  if (hideUI) return null;

  if (!user) {
    return (
      <div className="mt-2 space-y-2">
        {syncState === "cancelled" ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Checkout was cancelled. Your plan remains unchanged.
          </div>
        ) : null}
        <div className="text-xs text-muted-foreground">Sign in to see your current plan.</div>
      </div>
    );
  }

  const showStatusUnavailable = !status && !shouldPollForActivation;

  if (loading && !status) {
    return (
      <div className="mt-2 space-y-2">
        {syncState === "processing" ? (
          <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
            Activating your plan... this can take a few seconds.
          </div>
        ) : null}
        <div className="text-xs text-muted-foreground">Checking your plan...</div>
      </div>
    );
  }

  if (showStatusUnavailable) {
    return (
      <div className="mt-2 text-xs text-muted-foreground">
        Plan status unavailable.
      </div>
    );
  }

  const tier = String(status?.subscriptionTier || "").trim().toLowerCase() || "free";
  const statusLabel = String(status?.subscriptionStatus || "").trim().toLowerCase() || "inactive";
  const displayTier = tier === "elite"
    ? "ultra"
    : tier === "max"
      ? "plus"
      : tier === "free"
        ? "hobby"
        : tier;
  const isActive = statusLabel === "active" || statusLabel === "trialing";
  const headline = isActive ? `Current plan: ${displayTier}` : "Current plan: hobby";

  return (
    <div className="mt-2 space-y-2">
      {syncState === "processing" ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-800">
          Activating your plan... this can take a few seconds.
        </div>
      ) : null}
      {syncState === "confirmed" ? (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
          Payment received and plan activated.
        </div>
      ) : null}
      {syncState === "timeout" ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Payment was received but activation is taking longer than expected. Refresh in a moment.
        </div>
      ) : null}
      {syncState === "cancelled" ? (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
          Checkout was cancelled. Your plan remains unchanged.
        </div>
      ) : null}

      {status ? (
        <div className="rounded-2xl border border-border bg-card px-4 py-3">
          <p className="text-sm font-semibold text-foreground">{headline}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            {isActive ? `Status: ${statusLabel}` : "Status: inactive"}
          </p>
        </div>
      ) : null}
    </div>
  );
}
