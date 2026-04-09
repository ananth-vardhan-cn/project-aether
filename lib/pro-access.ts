import 'server-only';

import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import {
  getAllowedModelIdsForPlan,
  isPaidPlanTierActive,
  normalizePlanTier,
  resolveEffectivePlanTier,
} from "@/shared/plan-model-policy";

const MONTHLY_LIMITS: Record<string, number> = {
  free: 2,
  pro: 100,
  plus: 220,
  ultra: 480,
  elite: 480,
};

export type UserEntitlements = {
  subscriptionTier: string;
  subscriptionStatus: string;
  isPro: boolean;
  planTier: string;
  emailVerified: boolean;
  allowedModelIds: string[];
  monthlyLimit: number;
  monthlyUsed: number;
  monthlyRemaining: number;
  usageResetAt: string | null;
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

function startOfUtcMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function addUtcMonthsKeepingAnchor(anchor: Date, months: number) {
  const targetMonthStart = new Date(
    Date.UTC(
      anchor.getUTCFullYear(),
      anchor.getUTCMonth() + months,
      1,
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds()
    )
  );
  const daysInTargetMonth = new Date(
    Date.UTC(targetMonthStart.getUTCFullYear(), targetMonthStart.getUTCMonth() + 1, 0)
  ).getUTCDate();

  return new Date(
    Date.UTC(
      targetMonthStart.getUTCFullYear(),
      targetMonthStart.getUTCMonth(),
      Math.min(anchor.getUTCDate(), daysInTargetMonth),
      anchor.getUTCHours(),
      anchor.getUTCMinutes(),
      anchor.getUTCSeconds(),
      anchor.getUTCMilliseconds()
    )
  );
}

function parseIsoDateTime(value: unknown) {
  const normalized = asString(value).trim();
  if (!normalized) return null;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function deriveApproximateAnchorDate(periodEnd: Date, now: Date) {
  const monthsBack = periodEnd.getTime() - now.getTime() > 45 * 24 * 60 * 60 * 1000 ? -12 : -1;
  return addUtcMonthsKeepingAnchor(periodEnd, monthsBack);
}

function resolveUsageWindow(
  subscriptionTier: string,
  subscriptionStatus: string,
  billingCurrentPeriodStart: unknown,
  billingCurrentPeriodEnd: unknown,
  now = new Date()
) {
  const planTier = resolvePlanTier(subscriptionTier, subscriptionStatus);
  if (planTier === "free") {
    const periodStart = startOfUtcMonth(now);
    return {
      periodStart,
      usageResetAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    };
  }

  const periodEnd = parseIsoDateTime(billingCurrentPeriodEnd);
  const anchor =
    parseIsoDateTime(billingCurrentPeriodStart) ||
    (periodEnd ? deriveApproximateAnchorDate(periodEnd, now) : null);

  if (!anchor) {
    const periodStart = startOfUtcMonth(now);
    return {
      periodStart,
      usageResetAt: new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1)),
    };
  }

  let periodStart = anchor;
  let usageResetAt = addUtcMonthsKeepingAnchor(anchor, 1);
  while (usageResetAt.getTime() <= now.getTime()) {
    periodStart = usageResetAt;
    usageResetAt = addUtcMonthsKeepingAnchor(usageResetAt, 1);
  }

  return { periodStart, usageResetAt };
}

function buildFallbackEntitlements(
  subscriptionTier: string,
  subscriptionStatus: string,
  emailVerified?: boolean
): UserEntitlements {
  const planTier = resolvePlanTier(subscriptionTier, subscriptionStatus);
  const resolvedEmailVerified =
    typeof emailVerified === "boolean" ? emailVerified : planTier === "free" ? false : true;
  const monthlyLimit = MONTHLY_LIMITS[planTier] ?? MONTHLY_LIMITS.free;
  const now = new Date();
  const { usageResetAt } = resolveUsageWindow(subscriptionTier, subscriptionStatus, null, null, now);
  const monthlyRemaining = planTier === "free" && !resolvedEmailVerified ? 0 : monthlyLimit;
  return {
    subscriptionTier,
    subscriptionStatus,
    isPro: isPaidPlanTierActive(subscriptionTier, subscriptionStatus),
    planTier,
    emailVerified: resolvedEmailVerified,
    allowedModelIds: resolveAllowedModelIds(planTier),
    monthlyLimit,
    monthlyUsed: 0,
    monthlyRemaining,
    usageResetAt: usageResetAt?.toISOString() ?? null,
  };
}

export async function getUserEntitlements(userId: string): Promise<UserEntitlements> {
  const admin = getSupabaseAdminClient();
  try {
    const { data, error } = await admin
      .from("profiles")
      .select("subscription_tier,subscription_status,billing_current_period_start,billing_current_period_end")
      .eq("id", userId)
      .maybeSingle();
    if (error) {
      const msg = String((error as { message?: unknown }).message || "").toLowerCase();
      if (msg.includes("subscription_tier") || msg.includes("subscription_status")) {
        return buildFallbackEntitlements("free", "inactive");
      }
      throw error;
    }

    const subscriptionTier = normalizePlanTier(
      asString((data as Record<string, unknown> | null)?.["subscription_tier"]).toLowerCase() || "free"
    );
    const subscriptionStatus =
      asString((data as Record<string, unknown> | null)?.["subscription_status"]).toLowerCase() || "inactive";
    const planTier = resolvePlanTier(subscriptionTier, subscriptionStatus);
    let emailVerified = planTier === "free" ? false : true;
    try {
      const { data: authData, error: authError } = await admin.auth.admin.getUserById(userId);
      if (!authError && authData?.user) {
        emailVerified = Boolean(authData.user.email_confirmed_at || authData.user.confirmed_at);
      }
    } catch {
      emailVerified = planTier === "free" ? false : true;
    }

    const fallback = buildFallbackEntitlements(subscriptionTier, subscriptionStatus, emailVerified);
    const row = (data as Record<string, unknown> | null) ?? null;
    const { periodStart, usageResetAt } = resolveUsageWindow(
      subscriptionTier,
      subscriptionStatus,
      row?.["billing_current_period_start"],
      row?.["billing_current_period_end"]
    );
    const periodStartKey = periodStart.toISOString().slice(0, 10);

    const monthlyUsageQuery = admin
      .from("generation_usage")
      .select("usage_count")
      .eq("user_id", userId)
      .eq("period_type", "month")
      .eq("period_start", periodStartKey)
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
    const monthlyRemaining = fallback.planTier === "free" && !emailVerified
      ? 0
      : Math.max(fallback.monthlyLimit - monthlyUsed, 0);

    return {
      ...fallback,
      monthlyUsed,
      monthlyRemaining,
      usageResetAt: usageResetAt?.toISOString() ?? null,
    };
  } catch {
    return buildFallbackEntitlements("free", "inactive");
  }
}

