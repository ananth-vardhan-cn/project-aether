import { NextResponse } from "next/server";

import {
  findPlanByProviderPlanId,
  normalizePlanTier,
  normalizeStripeSubscriptionState,
  stripeRequest,
} from "@/lib/billing";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type SyncRequestBody = {
  sessionId?: string;
  provider?: string;
};

type StripeCheckoutSession = {
  id?: string;
  mode?: string;
  status?: string;
  payment_status?: string;
  customer?: unknown;
  subscription?: unknown;
  client_reference_id?: string;
  metadata?: Record<string, unknown>;
};

type StripeSubscription = {
  id?: string;
  customer?: unknown;
  status?: string;
  current_period_start?: number;
  current_period_end?: number;
  metadata?: Record<string, unknown>;
  items?: {
    data?: Array<{
      price?: { id?: string };
      plan?: { id?: string };
    }>;
  };
};

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function coerceStripeEntityId(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object") return "";
  const row = value as { id?: unknown };
  return asString(row.id);
}

function normalizeStripeTier(subscription: StripeSubscription, fallback = "free") {
  const metadataTier = normalizePlanTier(subscription.metadata?.plan_tier);
  if (metadataTier !== "free") return metadataTier;

  const priceId =
    asString(subscription.items?.data?.[0]?.price?.id) ||
    asString(subscription.items?.data?.[0]?.plan?.id);
  const mappedPlan = priceId ? findPlanByProviderPlanId("stripe", priceId) : null;
  if (mappedPlan) return mappedPlan;

  return normalizePlanTier(fallback);
}

function toIsoDateTimeFromUnixSeconds(value: unknown) {
  const seconds = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
}

export async function POST(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const payload = (await request.json().catch(() => ({}))) as SyncRequestBody;
    const provider = asString(payload.provider).toLowerCase() || "stripe";
    if (provider !== "stripe") {
      return NextResponse.json({ error: "Sync is only supported for Stripe." }, { status: 400 });
    }

    const sessionId = asString(payload.sessionId);
    if (!sessionId || !sessionId.startsWith("cs_")) {
      return NextResponse.json({ error: "Invalid Stripe session id." }, { status: 400 });
    }

    const session = await stripeRequest<StripeCheckoutSession>(
      `/v1/checkout/sessions/${encodeURIComponent(sessionId)}?expand[]=subscription&expand[]=subscription.items.data.price`,
      { method: "GET" }
    );

    if (asString(session.mode).toLowerCase() !== "subscription") {
      return NextResponse.json({ synced: false, reason: "not_subscription" }, { status: 200 });
    }

    const admin = getSupabaseAdminClient();
    const profileResult = await admin
      .from("profiles")
      .select("billing_customer_id,subscription_tier")
      .eq("id", user.id)
      .maybeSingle();

    if (profileResult.error) {
      throw new Error(profileResult.error.message || "Unable to load billing profile.");
    }

    const profileCustomerId = asString(
      (profileResult.data as Record<string, unknown> | null)?.billing_customer_id
    );

    const sessionUserId =
      asString(session.metadata?.supabase_user_id) || asString(session.client_reference_id);
    if (sessionUserId && sessionUserId !== user.id) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    const sessionCustomerId = coerceStripeEntityId(session.customer);
    if (!sessionUserId) {
      if (!profileCustomerId || !sessionCustomerId || profileCustomerId !== sessionCustomerId) {
        return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
      }
    } else if (profileCustomerId && sessionCustomerId && profileCustomerId !== sessionCustomerId) {
      return NextResponse.json({ error: "Unauthorized." }, { status: 403 });
    }

    const subscriptionId = coerceStripeEntityId(session.subscription);
    let subscription: StripeSubscription | null =
      session.subscription && typeof session.subscription === "object"
        ? (session.subscription as StripeSubscription)
        : null;

    if (!subscription && subscriptionId) {
      subscription = await stripeRequest<StripeSubscription>(
        `/v1/subscriptions/${encodeURIComponent(subscriptionId)}?expand[]=items.data.price`,
        { method: "GET" }
      );
    }

    if (!subscription) {
      return NextResponse.json({ synced: false, reason: "missing_subscription" }, { status: 200 });
    }

    const customerId = coerceStripeEntityId(subscription.customer) || coerceStripeEntityId(session.customer);
    const stripeState = normalizeStripeSubscriptionState(subscription.status);
    const currentPriceId =
      asString(subscription.items?.data?.[0]?.price?.id) ||
      asString(subscription.items?.data?.[0]?.plan?.id);
    const currentPeriodStart = toIsoDateTimeFromUnixSeconds(subscription.current_period_start);
    const currentPeriodEnd = toIsoDateTimeFromUnixSeconds(subscription.current_period_end);

    const existingTier =
      asString((profileResult.data as Record<string, unknown> | null)?.subscription_tier) || "free";

    const requestedTier = normalizeStripeTier(subscription, existingTier);
    const effectiveTier = stripeState === "active" ? requestedTier : "free";
    const effectiveStatus = stripeState === "active" ? "active" : "inactive";
    const resetPlan = effectiveStatus !== "active";

    const updateResult = await admin
      .from("profiles")
      .update({
        billing_provider: "stripe",
        billing_customer_id: customerId || null,
        billing_subscription_id: resetPlan ? null : asString(subscription.id) || null,
        billing_price_id: resetPlan ? null : currentPriceId || null,
        billing_current_period_start: resetPlan ? null : currentPeriodStart,
        billing_current_period_end: resetPlan ? null : currentPeriodEnd,
        subscription_tier: effectiveTier,
        subscription_status: effectiveStatus,
      })
      .eq("id", user.id);

    if (updateResult.error) {
      const message = asString(updateResult.error.message).toLowerCase();
      const schemaMissing =
        message.includes("billing_customer_id") ||
        message.includes("billing_price_id") ||
        message.includes("billing_current_period_start") ||
        message.includes("subscription_tier") ||
        message.includes("subscription_status");
      if (!schemaMissing) {
        throw new Error(updateResult.error.message || "Unable to sync subscription.");
      }
    }

    return NextResponse.json(
      {
        synced: true,
        active: effectiveStatus === "active",
        tier: effectiveTier,
        provider: "stripe",
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to sync billing.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : message || "Unable to sync billing." },
      { status: unauthorized ? 401 : 400 }
    );
  }
}
