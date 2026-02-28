import "server-only";

import { getSupabaseAdminClient } from "@/lib/supabase-admin";
import { resolvePaidTier } from "@/lib/paid-tier";

export type PublicCreatorProfile = {
  id: string;
  fullName?: string;
  avatarUrl?: string;
  paidTier?: string;
  bio?: string;
  website?: string;
  location?: string;
  createdAt?: string;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function toProfile(row: Record<string, unknown>): PublicCreatorProfile {
  return {
    id: asString(row["id"]),
    fullName: asString(row["full_name"]).trim() || undefined,
    avatarUrl: asString(row["avatar_url"]).trim() || undefined,
    paidTier: resolvePaidTier(row["subscription_tier"], row["subscription_status"]) || undefined,
    bio: asString(row["bio"]).trim() || undefined,
    website: asString(row["website"]).trim() || undefined,
    location: asString(row["location"]).trim() || undefined,
    createdAt: asString(row["created_at"]).trim() || undefined,
  };
}

export async function getPublicCreatorProfileById(
  creatorId: string
): Promise<PublicCreatorProfile | null> {
  const admin = getSupabaseAdminClient();
  const normalizedId = String(creatorId || "").trim();
  if (!normalizedId) return null;

  const withDetails = await admin
    .from("profiles")
    .select("id,full_name,avatar_url,subscription_tier,subscription_status,bio,website,location,created_at")
    .eq("id", normalizedId)
    .maybeSingle();

  if (!withDetails.error) {
    const row = (withDetails.data || null) as Record<string, unknown> | null;
    return row ? toProfile(row) : null;
  }

  const fallback = await admin
    .from("profiles")
    .select("id,full_name,avatar_url,created_at")
    .eq("id", normalizedId)
    .maybeSingle();
  if (fallback.error) return null;
  const row = (fallback.data || null) as Record<string, unknown> | null;
  return row ? toProfile(row) : null;
}
