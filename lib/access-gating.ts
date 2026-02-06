import 'server-only';

import { requireSupabaseUser, getSupabaseAdminClient } from "@/lib/supabase-admin";
import { getUserEntitlements } from "@/lib/pro-access";

export class AccessError extends Error {
  status: number;
  payload: Record<string, unknown>;

  constructor(status: number, message: string, payload?: Record<string, unknown>) {
    super(message);
    this.status = status;
    this.payload = { error: message, ...(payload || {}) };
  }
}

type GateMeta = {
  premium: boolean;
  priceCents: number | null;
  purchaseUrl: string | null;
};

function asString(value: unknown) {
  return typeof value === "string" ? value : value == null ? "" : String(value);
}

function asNullableString(value: unknown) {
  const s = asString(value).trim();
  return s ? s : null;
}

function asNullableNumber(value: unknown) {
  if (value == null) return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export async function getMarketplaceTemplateGate(slug: string): Promise<GateMeta | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("marketplace_templates")
    .select("premium,price_cents,purchase_url")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    const msg = asString((error as { message?: unknown }).message).toLowerCase();
    if (msg.includes("premium") || msg.includes("price_cents") || msg.includes("purchase_url")) {
      return { premium: false, priceCents: null, purchaseUrl: null };
    }
    throw error;
  }
  if (!data) return null;
  return {
    premium: Boolean((data as Record<string, unknown>)["premium"]),
    priceCents: asNullableNumber((data as Record<string, unknown>)["price_cents"]),
    purchaseUrl: asNullableString((data as Record<string, unknown>)["purchase_url"]),
  };
}

export async function getComponentGate(slug: string): Promise<GateMeta | null> {
  const admin = getSupabaseAdminClient();
  const { data, error } = await admin
    .from("components_library")
    .select("premium,price_cents,purchase_url")
    .eq("slug", slug)
    .maybeSingle();

  if (error) {
    const msg = asString((error as { message?: unknown }).message).toLowerCase();
    if (msg.includes("premium") || msg.includes("price_cents") || msg.includes("purchase_url")) {
      return { premium: false, priceCents: null, purchaseUrl: null };
    }
    throw error;
  }
  if (!data) return null;
  return {
    premium: Boolean((data as Record<string, unknown>)["premium"]),
    priceCents: asNullableNumber((data as Record<string, unknown>)["price_cents"]),
    purchaseUrl: asNullableString((data as Record<string, unknown>)["purchase_url"]),
  };
}

export async function enforceGate(request: Request, gate: GateMeta) {
  const isPaid = Boolean(gate.purchaseUrl) || gate.priceCents != null;
  if (isPaid) {
    throw new AccessError(402, "This item is paid.", {
      purchaseUrl: gate.purchaseUrl,
      priceCents: gate.priceCents,
    });
  }

  if (!gate.premium) return;

  let userId: string;
  try {
    const user = await requireSupabaseUser(request);
    userId = user.id;
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unauthorized.";
    throw new AccessError(401, message);
  }

  const entitlements = await getUserEntitlements(userId);
  if (!entitlements.isPro) {
    throw new AccessError(403, "Pro subscription required.");
  }
}

