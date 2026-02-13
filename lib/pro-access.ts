import 'server-only';

import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const PRO_TIERS = new Set(["pro", "max", "ultra", "elite"]);
const MONTHLY_LIMITS: Record<string, number> = {
  free: 1,
  pro: 120,
  max: 240,
  ultra: 560,
  elite: 560,
};
const DAILY_LIMITS: Record<string, number | null> = {
  free: 1,
  pro: null,
  max: null,
  ultra: null,
  elite: null,
};

export type UserEntitlements = {
  subscriptionTier: string;
  subscriptionStatus: string;
  isPro: boolean;
  planTier: string;
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  dailyLimit: number | null;
  dailyUsed: number;
  dailyRemaining: number | null;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function resolvePlanTier(subscriptionTier: string, subscriptionStatus: string) {
  const tier = subscriptionTier.toLowerCase();
  const status = subscriptionStatus.toLowerCase();
  if (status === "active" && PRO_TIERS.has(tier)) return tier;
  return "free";
}

function buildFallbackEntitlements(subscriptionTier: string, subscriptionStatus: string): UserEntitlements {
  const planTier = resolvePlanTier(subscriptionTier, subscriptionStatus);
  const monthlyLimit = MONTHLY_LIMITS[planTier] ?? MONTHLY_LIMITS.free;
  const dailyLimit = DAILY_LIMITS[planTier] ?? DAILY_LIMITS.free;
  return {
    subscriptionTier,
    subscriptionStatus,
    isPro: subscriptionStatus === "active" && PRO_TIERS.has(subscriptionTier),
    planTier,
    monthlyLimit,
    monthlyUsed: 0,
    monthlyRemaining: monthlyLimit,
    dailyLimit,
    dailyUsed: 0,
    dailyRemaining: dailyLimit,
  };
}

export async function getUserEntitlements(userId: string): Promise<UserEntitlements> {
  const admin = getSupabaseAdminClient();
  try {
    const { data, error } = await admin
      .from("profiles")
      .select("subscription_tier,subscription_status")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      const msg = String((error as { message?: unknown }).message || "").toLowerCase();
      if (msg.includes("subscription_tier") || msg.includes("subscription_status")) {
        return buildFallbackEntitlements("free", "inactive");
      }
      throw error;
    }

    const subscriptionTier =
      asString((data as Record<string, unknown> | null)?.["subscription_tier"]).toLowerCase() || "free";
    const subscriptionStatus =
      asString((data as Record<string, unknown> | null)?.["subscription_status"]).toLowerCase() || "inactive";
    const fallback = buildFallbackEntitlements(subscriptionTier, subscriptionStatus);

    const now = new Date();
    const dayStart = now.toISOString().slice(0, 10);
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1))
      .toISOString()
      .slice(0, 10);

    const monthlyUsageQuery = admin
      .from("generation_usage")
      .select("usage_count")
      .eq("user_id", userId)
      .eq("period_type", "month")
      .eq("period_start", monthStart)
      .maybeSingle();
    const dailyUsageQuery =
      fallback.dailyLimit == null
        ? Promise.resolve({ data: null, error: null } as {
            data: Record<string, unknown> | null;
            error: { message?: unknown } | null;
          })
        : admin
            .from("generation_usage")
            .select("usage_count")
            .eq("user_id", userId)
            .eq("period_type", "day")
            .eq("period_start", dayStart)
            .maybeSingle();
    const [monthlyUsage, dailyUsage] = await Promise.all([monthlyUsageQuery, dailyUsageQuery]);

    const monthlyErrorMessage = String((monthlyUsage.error as { message?: unknown } | null)?.message || "").toLowerCase();
    const dailyErrorMessage = String((dailyUsage.error as { message?: unknown } | null)?.message || "").toLowerCase();
    const schemaMissing =
      monthlyErrorMessage.includes("generation_usage") ||
      dailyErrorMessage.includes("generation_usage");
    if (schemaMissing) {
      return fallback;
    }
    if (monthlyUsage.error) throw monthlyUsage.error;
    if (dailyUsage.error) throw dailyUsage.error;

    const monthlyUsed = Math.max(
      0,
      asNumber((monthlyUsage.data as Record<string, unknown> | null)?.["usage_count"])
    );
    const dailyUsed =
      fallback.dailyLimit == null
        ? 0
        : Math.max(0, asNumber((dailyUsage.data as Record<string, unknown> | null)?.["usage_count"]));
    const monthlyRemaining = Math.max(fallback.monthlyLimit - monthlyUsed, 0);
    const dailyRemaining =
      fallback.dailyLimit == null
        ? null
        : Math.max((fallback.dailyLimit ?? 0) - dailyUsed, 0);

    return {
      ...fallback,
      monthlyUsed,
      monthlyRemaining,
      dailyUsed,
      dailyRemaining,
    };
  } catch {
    return buildFallbackEntitlements("free", "inactive");
  }
}

