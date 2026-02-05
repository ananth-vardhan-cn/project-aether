"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/aether/hooks/useAuth";

type Entitlements = {
  subscriptionTier: string;
  subscriptionStatus: string;
  isPro: boolean;
};

export function PricingStatus() {
  const { session, user } = useAuth();
  const [status, setStatus] = useState<Entitlements | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let active = true;
    setStatus(null);

    if (!session?.access_token) return;

    const run = async () => {
      setLoading(true);
      try {
        const res = await fetch("/api/entitlements", {
          headers: { Authorization: `Bearer ${session.access_token}` },
          cache: "no-store",
        });
        const body = (await res.json().catch(() => null)) as null | {
          entitlements?: Entitlements;
        };
        if (!res.ok || !body?.entitlements) return;
        if (!active) return;
        setStatus(body.entitlements);
      } finally {
        if (active) setLoading(false);
      }
    };

    void run();
    return () => {
      active = false;
    };
  }, [session?.access_token]);

  if (!user) {
    return (
      <div className="mt-2 text-xs text-muted-foreground">
        Sign in to see your current plan.
      </div>
    );
  }

  if (loading && !status) {
    return (
      <div className="mt-2 text-xs text-muted-foreground">
        Checking your plan…
      </div>
    );
  }

  if (!status) {
    return (
      <div className="mt-2 text-xs text-muted-foreground">
        Plan status unavailable.
      </div>
    );
  }

  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
      <span className="rounded-full bg-muted px-2 py-1">
        Tier: {status.subscriptionTier || "free"}
      </span>
      <span className="rounded-full bg-muted px-2 py-1">
        Status: {status.subscriptionStatus || "inactive"}
      </span>
      {status.isPro ? (
        <span className="rounded-full bg-primary/10 px-2 py-1 text-primary">
          Pro active
        </span>
      ) : (
        <span className="rounded-full bg-muted px-2 py-1">Free</span>
      )}
    </div>
  );
}

