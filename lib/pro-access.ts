import 'server-only';

import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  getAllowedModelIdsForPlan,
  isPaidPlanTierActive,
  resolveEffectivePlanTier,
} from "@/shared/plan-model-policy";

const MONTHLY_LIMITS: Record<string, number> = {
  free: 1,
  pro: 120,
  max: 240,
  ultra: 560,
  elite: 560,
};

export type UserEntitlements = {
  subscriptionTier: string;
  subscriptionStatus: string;
  isPro: boolean;
  planTier: string;
  allowedModelIds: string[];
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
  return resolveEffectivePlanTier(subscriptionTier, subscriptionStatus);
}

function resolveAllowedModelIds(planTier: string) {
  return getAllowedModelIdsForPlan(planTier);
}

function buildFallbackEntitlements(subscriptionTier: string, subscriptionStatus: string): UserEntitlements {
  const planTier = resolvePlanTier(subscriptionTier, subscriptionStatus);
  const monthlyLimit = MONTHLY_LIMITS[planTier] ?? MONTHLY_LIMITS.free;
  return {
    subscriptionTier,
    subscriptionStatus,
    isPro: isPaidPlanTierActive(subscriptionTier, subscriptionStatus),
    planTier,
    allowedModelIds: resolveAllowedModelIds(planTier),
    monthlyLimit,
    monthlyUsed: 0,
    monthlyRemaining: monthlyLimit,
    dailyLimit: null,
    dailyUsed: 0,
    dailyRemaining: null,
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
    const monthlyUsage = await monthlyUsageQuery;

    const monthlyErrorMessage = String((monthlyUsage.error as { message?: unknown } | null)?.message || "").toLowerCase();
    const schemaMissing = monthlyErrorMessage.includes("generation_usage");
    if (schemaMissing) {
      return fallback;
    }
    if (monthlyUsage.error) throw monthlyUsage.error;

    const monthlyUsed = Math.max(
      0,
      asNumber((monthlyUsage.data as Record<string, unknown> | null)?.["usage_count"])
    );
    const monthlyRemaining = Math.max(fallback.monthlyLimit - monthlyUsed, 0);

    return {
      ...fallback,
      monthlyUsed,
      monthlyRemaining,
      dailyUsed: 0,
      dailyRemaining: null,
    };
  } catch {
    return buildFallbackEntitlements("free", "inactive");
  }
}

