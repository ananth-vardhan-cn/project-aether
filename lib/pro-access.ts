import 'server-only';

import { getSupabaseAdminClient } from "@/lib/supabase-admin";

const PRO_TIERS = new Set(["pro", "max", "ultra", "elite"]);

export type UserEntitlements = {
  subscriptionTier: string;
  subscriptionStatus: string;
  isPro: boolean;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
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
        return { subscriptionTier: "free", subscriptionStatus: "inactive", isPro: false };
      }
      throw error;
    }

    const subscriptionTier =
      asString((data as Record<string, unknown> | null)?.["subscription_tier"]).toLowerCase() || "free";
    const subscriptionStatus =
      asString((data as Record<string, unknown> | null)?.["subscription_status"]).toLowerCase() || "inactive";
    const isPro = subscriptionStatus === "active" && PRO_TIERS.has(subscriptionTier);
    return { subscriptionTier, subscriptionStatus, isPro };
  } catch {
    return { subscriptionTier: "free", subscriptionStatus: "inactive", isPro: false };
  }
}

