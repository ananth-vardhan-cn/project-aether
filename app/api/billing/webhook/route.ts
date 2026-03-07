import { NextResponse } from "next/server";
import crypto from "node:crypto";

import {
  type BillingProvider,
  findPlanByProviderPlanId,
  getBillingProvider,
  getRazorpayWebhookSecret,
  getStripeWebhookSecret,
  normalizePlanTier,
  normalizeRazorpaySubscriptionState,
  normalizeStripeSubscriptionState,
  stripeRequest,
  verifyRazorpayWebhookSignature,
  verifyStripeWebhookSignature,
} from "@/lib/billing";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

type StripeEvent<T = unknown> = {
  id?: string;
  type?: string;
  data?: {
    object?: T;
  };
};

type StripeCheckoutSession = {
  mode?: string;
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
      price?: {
        id?: string;
      };
      plan?: {
        id?: string;
      };
    }>;
  };
};

type RazorpayEvent = {
  event?: string;
  payload?: {
    subscription?: {
      entity?: RazorpaySubscription;
    };
  };
};

type RazorpaySubscription = {
  id?: string;
  status?: string;
  plan_id?: string;
  customer_id?: string;
  current_start?: number;
  current_end?: number;
  notes?: Record<string, unknown>;
};

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function coerceStripeEntityId(value: unknown) {
  if (typeof value === "string") return value.trim();
  if (!value || typeof value !== "object") return "";
  const row = value as { id?: unknown };
  return asString(row.id);
}

function isDuplicateEventError(error: unknown) {
  const row = (error || {}) as { code?: unknown; message?: unknown };
  return String(row.code || "") === "23505" || String(row.message || "").toLowerCase().includes("duplicate");
}

function isMissingColumnOrTableError(error: unknown, pattern: string) {
  const message = String((error as { message?: unknown })?.message || "").toLowerCase();
  return message.includes(pattern.toLowerCase());
}

function toIsoDateTimeFromUnixSeconds(value: unknown) {
  const seconds = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
}

function resolveWebhookProvider(request: Request): BillingProvider {
  const stripeSignature = asString(request.headers.get("stripe-signature"));
  const razorpaySignature = asString(request.headers.get("x-razorpay-signature"));
  if (razorpaySignature) return "razorpay";
  if (stripeSignature) return "stripe";
  return getBillingProvider();
}

function getWebhookSignatureHeader(request: Request, provider: BillingProvider) {
  return provider === "razorpay"
    ? asString(request.headers.get("x-razorpay-signature"))
    : asString(request.headers.get("stripe-signature"));
}

function getWebhookEventId(request: Request, provider: BillingProvider, body: string, eventType: string) {
  if (provider === "razorpay") {
    const headerId = asString(request.headers.get("x-razorpay-event-id"));
    if (headerId) return headerId;
  }
  const genericHeaderId = asString(request.headers.get("x-event-id"));
  if (genericHeaderId) return genericHeaderId;
  return `${provider}:${eventType}:${crypto.createHash("sha256").update(body, "utf8").digest("hex")}`;
}

async function persistWebhookReceipt(provider: BillingProvider, eventId: string, eventType: string, payload: unknown) {
  const admin = getSupabaseAdminClient();
  const insertResult = await admin
    .from("billing_webhook_events")
    .insert({
      provider,
      event_id: eventId,
      event_type: eventType,
      payload,
      processed_at: null,
    });

  if (insertResult.error) {
    if (isDuplicateEventError(insertResult.error)) {
      return { alreadyProcessed: true };
    }
    if (isMissingColumnOrTableError(insertResult.error, "billing_webhook_events")) {
      return { alreadyProcessed: false };
    }
    throw new Error(insertResult.error.message || "Unable to persist webhook event.");
  }
  return { alreadyProcessed: false };
}

async function markWebhookProcessed(provider: BillingProvider, eventId: string, profileId?: string | null) {
  const admin = getSupabaseAdminClient();
  const update = await admin
    .from("billing_webhook_events")
    .update({
      processed_at: new Date().toISOString(),
      profile_id: profileId || null,
    })
    .eq("provider", provider)
    .eq("event_id", eventId);

  if (update.error && !isMissingColumnOrTableError(update.error, "billing_webhook_events")) {
    throw new Error(update.error.message || "Unable to mark webhook processed.");
  }
}

async function resolveUserIdByCustomerId(customerId: string) {
  if (!customerId) return null;
  const admin = getSupabaseAdminClient();
  const profile = await admin
    .from("profiles")
    .select("id")
    .eq("billing_customer_id", customerId)
    .maybeSingle();
  if (profile.error) {
    if (isMissingColumnOrTableError(profile.error, "billing_customer_id")) return null;
    throw new Error(profile.error.message || "Unable to resolve billing customer.");
  }
  return asString((profile.data as Record<string, unknown> | null)?.id) || null;
}

function normalizeStripeTier(subscription: StripeSubscription, fallback = "free") {
  const metadataTier = normalizePlanTier(subscription.metadata?.plan_tier);
  if (metadataTier !== "free") return metadataTier;

  const priceId = asString(subscription.items?.data?.[0]?.price?.id) || asString(subscription.items?.data?.[0]?.plan?.id);
  const mappedPlan = priceId ? findPlanByProviderPlanId("stripe", priceId) : null;
  if (mappedPlan) return mappedPlan;

  return normalizePlanTier(fallback);
}

function normalizeRazorpayTier(subscription: RazorpaySubscription, fallback = "free") {
  const notesTier = normalizePlanTier(subscription.notes?.plan_tier);
  if (notesTier !== "free") return notesTier;

  const planId = asString(subscription.plan_id);
  const mappedPlan = planId ? findPlanByProviderPlanId("razorpay", planId) : null;
  if (mappedPlan) return mappedPlan;

  return normalizePlanTier(fallback);
}

async function updateProfileForStripeCheckoutCompleted(session: StripeCheckoutSession) {
  if (asString(session.mode).toLowerCase() !== "subscription") return null;
  const userId = asString(session.metadata?.supabase_user_id) || asString(session.client_reference_id);
  if (!userId) return null;

  const customerId = coerceStripeEntityId(session.customer);
  const subscriptionId = coerceStripeEntityId(session.subscription);

  const admin = getSupabaseAdminClient();
  const updateResult = await admin
    .from("profiles")
    .update({
      billing_provider: "stripe",
      billing_customer_id: customerId || null,
      billing_subscription_id: subscriptionId || null,
    })
    .eq("id", userId);

  if (updateResult.error) {
    if (isMissingColumnOrTableError(updateResult.error, "billing_customer_id")) return userId;
    throw new Error(updateResult.error.message || "Unable to persist checkout completion.");
  }

  // If the Stripe webhook endpoint is only configured for `checkout.session.completed`,
  // activation would otherwise never happen. Opportunistically sync the subscription now.
  if (subscriptionId) {
    try {
      const subscription = await stripeRequest<StripeSubscription>(
        `/v1/subscriptions/${encodeURIComponent(subscriptionId)}?expand[]=items.data.price`,
        { method: "GET" }
      );
      await updateProfileForStripeSubscription(subscription, "checkout.session.completed");
    } catch {
      // Keep the webhook resilient; subscription updates can still arrive later.
    }
  }

  return userId;
}

async function updateProfileForStripeSubscription(subscription: StripeSubscription, eventType: string) {
  const customerId = coerceStripeEntityId(subscription.customer);
  if (!customerId) return null;

  const metadataUserId = asString(subscription.metadata?.supabase_user_id);
  const userId = metadataUserId || (await resolveUserIdByCustomerId(customerId));
  if (!userId) return null;

  const stripeState = normalizeStripeSubscriptionState(subscription.status);
  const currentPriceId = asString(subscription.items?.data?.[0]?.price?.id) || asString(subscription.items?.data?.[0]?.plan?.id);
  const currentPeriodStart = toIsoDateTimeFromUnixSeconds(subscription.current_period_start);
  const currentPeriodEnd = toIsoDateTimeFromUnixSeconds(subscription.current_period_end);

  const admin = getSupabaseAdminClient();
  const existingProfile = await admin
    .from("profiles")
    .select("subscription_tier")
    .eq("id", userId)
    .maybeSingle();
  if (existingProfile.error && !isMissingColumnOrTableError(existingProfile.error, "subscription_tier")) {
    throw new Error(existingProfile.error.message || "Unable to resolve profile tier.");
  }
  const existingTier = asString((existingProfile.data as Record<string, unknown> | null)?.subscription_tier) || "free";

  const requestedTier = normalizeStripeTier(subscription, existingTier);
  const effectiveTier = stripeState === "active" ? requestedTier : "free";
  const effectiveStatus = stripeState === "active" ? "active" : "inactive";
  const resetPlan = eventType === "customer.subscription.deleted" || effectiveStatus !== "active";

  const updateResult = await admin
    .from("profiles")
    .update({
      billing_provider: "stripe",
      billing_customer_id: customerId,
      billing_subscription_id: resetPlan ? null : asString(subscription.id) || null,
      billing_price_id: resetPlan ? null : currentPriceId || null,
      billing_current_period_start: resetPlan ? null : currentPeriodStart,
      billing_current_period_end: resetPlan ? null : currentPeriodEnd,
      subscription_tier: effectiveTier,
      subscription_status: effectiveStatus,
    })
    .eq("id", userId);

  if (updateResult.error) {
    const schemaMissing =
      isMissingColumnOrTableError(updateResult.error, "billing_customer_id")
      || isMissingColumnOrTableError(updateResult.error, "billing_price_id")
      || isMissingColumnOrTableError(updateResult.error, "billing_current_period_start")
      || isMissingColumnOrTableError(updateResult.error, "subscription_tier")
      || isMissingColumnOrTableError(updateResult.error, "subscription_status");
    if (schemaMissing) return userId;
    throw new Error(updateResult.error.message || "Unable to persist subscription update.");
  }

  return userId;
}

async function updateProfileForRazorpaySubscription(subscription: RazorpaySubscription, eventType: string) {
  const customerId = asString(subscription.customer_id);
  const metadataUserId = asString(subscription.notes?.supabase_user_id);
  const userId = metadataUserId || (await resolveUserIdByCustomerId(customerId));
  if (!userId) return null;

  const razorpayState = normalizeRazorpaySubscriptionState(subscription.status);
  const currentPlanId = asString(subscription.plan_id);
  const currentPeriodStart = toIsoDateTimeFromUnixSeconds(subscription.current_start);
  const currentPeriodEnd = toIsoDateTimeFromUnixSeconds(subscription.current_end);

  const admin = getSupabaseAdminClient();
  const existingProfile = await admin
    .from("profiles")
    .select("subscription_tier")
    .eq("id", userId)
    .maybeSingle();
  if (existingProfile.error && !isMissingColumnOrTableError(existingProfile.error, "subscription_tier")) {
    throw new Error(existingProfile.error.message || "Unable to resolve profile tier.");
  }
  const existingTier = asString((existingProfile.data as Record<string, unknown> | null)?.subscription_tier) || "free";

  const requestedTier = normalizeRazorpayTier(subscription, existingTier);
  const effectiveTier = razorpayState === "active" ? requestedTier : "free";
  const effectiveStatus = razorpayState === "active" ? "active" : "inactive";
  const resetPlan = eventType === "subscription.cancelled" || eventType === "subscription.completed" || effectiveStatus !== "active";

  const updateResult = await admin
    .from("profiles")
    .update({
      billing_provider: "razorpay",
      billing_customer_id: customerId || null,
      billing_subscription_id: resetPlan ? null : asString(subscription.id) || null,
      billing_price_id: resetPlan ? null : currentPlanId || null,
      billing_current_period_start: resetPlan ? null : currentPeriodStart,
      billing_current_period_end: resetPlan ? null : currentPeriodEnd,
      subscription_tier: effectiveTier,
      subscription_status: effectiveStatus,
    })
    .eq("id", userId);

  if (updateResult.error) {
    const schemaMissing =
      isMissingColumnOrTableError(updateResult.error, "billing_customer_id")
      || isMissingColumnOrTableError(updateResult.error, "billing_price_id")
      || isMissingColumnOrTableError(updateResult.error, "billing_current_period_start")
      || isMissingColumnOrTableError(updateResult.error, "subscription_tier")
      || isMissingColumnOrTableError(updateResult.error, "subscription_status");
    if (schemaMissing) return userId;
    throw new Error(updateResult.error.message || "Unable to persist Razorpay subscription update.");
  }

  return userId;
}

export async function POST(request: Request) {
  try {
    const provider = resolveWebhookProvider(request);
    const rawBody = await request.text();
    const signature = getWebhookSignatureHeader(request, provider);

    let signatureOk = false;
    if (provider === "razorpay") {
      signatureOk = verifyRazorpayWebhookSignature(rawBody, signature, getRazorpayWebhookSecret());
    } else {
      signatureOk = verifyStripeWebhookSignature(rawBody, signature, getStripeWebhookSecret());
    }

    if (!signatureOk) {
      return NextResponse.json({ error: `Invalid ${provider} signature.` }, { status: 400 });
    }

    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const eventType = provider === "razorpay"
      ? asString(parsed.event)
      : asString(parsed.type);
    if (!eventType) {
      return NextResponse.json({ error: "Malformed webhook payload." }, { status: 400 });
    }

    const eventId = provider === "stripe"
      ? asString(parsed.id) || getWebhookEventId(request, provider, rawBody, eventType)
      : getWebhookEventId(request, provider, rawBody, eventType);

    const receipt = await persistWebhookReceipt(provider, eventId, eventType, parsed);
    if (receipt.alreadyProcessed) {
      return NextResponse.json({ received: true, duplicate: true, provider });
    }

    let profileId: string | null = null;
    if (provider === "stripe") {
      const event = parsed as StripeEvent;
      const object = (event.data?.object || {}) as Record<string, unknown>;
      if (eventType === "checkout.session.completed") {
        profileId = await updateProfileForStripeCheckoutCompleted(object as StripeCheckoutSession);
      } else if (
        eventType === "customer.subscription.created"
        || eventType === "customer.subscription.updated"
        || eventType === "customer.subscription.deleted"
        || eventType === "customer.subscription.paused"
        || eventType === "customer.subscription.resumed"
      ) {
        profileId = await updateProfileForStripeSubscription(object as StripeSubscription, eventType);
      }
    } else {
      const event = parsed as RazorpayEvent;
      const subscription = event.payload?.subscription?.entity;
      if (eventType.startsWith("subscription.") && subscription) {
        profileId = await updateProfileForRazorpaySubscription(subscription, eventType);
      }
    }

    await markWebhookProcessed(provider, eventId, profileId);
    return NextResponse.json({ received: true, provider });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Webhook handling failed.";
    return NextResponse.json({ error: message || "Webhook handling failed." }, { status: 400 });
  }
}
