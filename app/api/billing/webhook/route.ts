import { NextResponse } from "next/server";
import crypto from "node:crypto";

import {
  findPlanByProviderPlanId,
  getRazorpayWebhookSecret,
  normalizePlanTier,
  normalizeRazorpaySubscriptionState,
  verifyRazorpayWebhookSignature,
} from "@/lib/billing";
import { captureServerPostHogEvent } from "@/lib/posthog-server";
import { getSupabaseAdminClient } from "@/lib/supabase-admin";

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

function getWebhookEventId(request: Request, body: string, eventType: string) {
  const headerId = asString(request.headers.get("x-razorpay-event-id"));
  if (headerId) return headerId;
  const genericHeaderId = asString(request.headers.get("x-event-id"));
  if (genericHeaderId) return genericHeaderId;
  return `razorpay:${eventType}:${crypto.createHash("sha256").update(body, "utf8").digest("hex")}`;
}

async function persistWebhookReceipt(eventId: string, eventType: string, payload: unknown) {
  const admin = getSupabaseAdminClient();
  const insertResult = await admin
    .from("billing_webhook_events")
    .insert({
      provider: "razorpay",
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

async function markWebhookProcessed(eventId: string, profileId?: string | null) {
  const admin = getSupabaseAdminClient();
  const update = await admin
    .from("billing_webhook_events")
    .update({
      processed_at: new Date().toISOString(),
      profile_id: profileId || null,
    })
    .eq("provider", "razorpay")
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

function normalizeRazorpayTier(subscription: RazorpaySubscription, fallback = "free") {
  const notesTier = normalizePlanTier(subscription.notes?.plan_tier);
  if (notesTier !== "free") return notesTier;

  const planId = asString(subscription.plan_id);
  const mappedPlan = planId ? findPlanByProviderPlanId(planId) : null;
  if (mappedPlan) return mappedPlan;

  return normalizePlanTier(fallback);
}

function getBillingLifecycleEventName(eventType: string) {
  switch (eventType) {
    case "subscription.activated":
      return "subscription_activated";
    case "subscription.charged":
      return "subscription_renewed";
    case "subscription.cancelled":
      return "subscription_cancelled";
    case "subscription.completed":
      return "subscription_completed";
    case "subscription.halted":
      return "subscription_halted";
    case "subscription.paused":
      return "subscription_paused";
    case "subscription.resumed":
      return "subscription_resumed";
    default:
      return "";
  }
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

async function captureBillingWebhookEvent(args: {
  eventType: string;
  subscription: RazorpaySubscription;
  profileId: string | null;
  webhookEventId: string;
}) {
  const profileId = asString(args.profileId);
  const eventName = getBillingLifecycleEventName(args.eventType);
  if (!profileId || !eventName) return;

  const customerId = asString(args.subscription.customer_id);
  const subscriptionId = asString(args.subscription.id);
  const planId = asString(args.subscription.plan_id);
  const normalizedStatus = normalizeRazorpaySubscriptionState(args.subscription.status);
  const planTier = normalizeRazorpayTier(args.subscription);
  const billingInterval = asString(args.subscription.notes?.billing_interval).toLowerCase() || null;

  await captureServerPostHogEvent({
    distinctId: profileId,
    event: eventName,
    properties: {
      provider: "razorpay",
      profile_id: profileId,
      subscription_id: subscriptionId || null,
      customer_id: customerId || null,
      plan_id: planId || null,
      subscription_tier: planTier,
      subscription_status: normalizedStatus,
      billing_interval: billingInterval,
      webhook_event_type: args.eventType,
      webhook_event_id: args.webhookEventId,
    },
  });
}

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signature = asString(request.headers.get("x-razorpay-signature"));
    const signatureOk = verifyRazorpayWebhookSignature(rawBody, signature, getRazorpayWebhookSecret());

    if (!signatureOk) {
      return NextResponse.json({ error: "Invalid razorpay signature." }, { status: 400 });
    }

    const parsed = JSON.parse(rawBody) as Record<string, unknown>;
    const eventType = asString(parsed.event);
    if (!eventType) {
      return NextResponse.json({ error: "Malformed webhook payload." }, { status: 400 });
    }

    const eventId = getWebhookEventId(request, rawBody, eventType);
    const receipt = await persistWebhookReceipt(eventId, eventType, parsed);
    if (receipt.alreadyProcessed) {
      return NextResponse.json({ received: true, duplicate: true, provider: "razorpay" });
    }

    let profileId: string | null = null;
    const event = parsed as RazorpayEvent;
    const subscription = event.payload?.subscription?.entity;
    if (eventType.startsWith("subscription.") && subscription) {
      profileId = await updateProfileForRazorpaySubscription(subscription, eventType);
    }

    await markWebhookProcessed(eventId, profileId);
    if (eventType.startsWith("subscription.") && subscription) {
      await captureBillingWebhookEvent({
        eventType,
        subscription,
        profileId,
        webhookEventId: eventId,
      });
    }
    return NextResponse.json({ received: true, provider: "razorpay" });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Webhook handling failed.";
    return NextResponse.json({ error: message || "Webhook handling failed." }, { status: 400 });
  }
}
