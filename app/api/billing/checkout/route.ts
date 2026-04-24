import { NextResponse } from "next/server";

import {
  getProviderPlanId,
  getRazorpayKeyId,
  isBillingConfigured,
  isBillingCurrency,
  isBillingInterval,
  isPaidPlan,
  normalizeBillingCurrency,
  normalizePlanTier,
  razorpayRequest,
} from "@/lib/billing";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";

type CheckoutRequestBody = {
  plan?: string;
  interval?: string;
  currency?: string;
};

type RazorpaySubscriptionEntity = {
  id?: string;
  short_url?: string;
};

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

export async function POST(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const payload = (await request.json().catch(() => ({}))) as CheckoutRequestBody;
    const requestedPlan = asString(payload.plan).toLowerCase();
    const requestedInterval = asString(payload.interval).toLowerCase();
    const requestedCurrency = asString(payload.currency).toLowerCase();

    if (!isPaidPlan(requestedPlan)) {
      return NextResponse.json({ error: "Invalid plan." }, { status: 400 });
    }
    const canonicalPlan = normalizePlanTier(requestedPlan);
    if (canonicalPlan !== "pro" && canonicalPlan !== "plus" && canonicalPlan !== "ultra") {
      return NextResponse.json({ error: "Invalid plan." }, { status: 400 });
    }
    if (!isBillingInterval(requestedInterval)) {
      return NextResponse.json({ error: "Invalid billing interval." }, { status: 400 });
    }
    if (requestedCurrency && !isBillingCurrency(requestedCurrency)) {
      return NextResponse.json({ error: "Invalid billing currency." }, { status: 400 });
    }
    const billingCurrency = normalizeBillingCurrency(requestedCurrency);

    if (!isBillingConfigured()) {
      return NextResponse.json({ error: "Razorpay billing is not configured." }, { status: 500 });
    }

    const providerPlanId = getProviderPlanId(canonicalPlan, requestedInterval, billingCurrency);
    if (!providerPlanId) {
      return NextResponse.json(
        { error: `Plan is not configured for ${canonicalPlan} (${requestedInterval}, ${billingCurrency.toUpperCase()}) on Razorpay.` },
        { status: 500 }
      );
    }

    const admin = getSupabaseAdminClient();
    const profileResult = await admin
      .from("profiles")
      .select("billing_customer_id")
      .eq("id", user.id)
      .maybeSingle();
    if (profileResult.error) {
      const message = asString(profileResult.error.message).toLowerCase();
      if (message.includes("billing_customer_id")) {
        return NextResponse.json(
          { error: "Billing schema is not deployed yet. Apply latest Supabase migrations first." },
          { status: 500 }
        );
      }
      throw new Error(profileResult.error.message || "Unable to read billing profile.");
    }

    const profile = (profileResult.data || {}) as Record<string, unknown>;
    const existingCustomerId = asString(profile.billing_customer_id);

    const razorpaySubscription = await razorpayRequest<RazorpaySubscriptionEntity>("/v1/subscriptions", {
      method: "POST",
      data: {
        plan_id: providerPlanId,
        quantity: 1,
        total_count: requestedInterval === "annual" ? 10 : 120,
        customer_notify: 1,
        notes: {
          supabase_user_id: user.id,
          plan_tier: canonicalPlan,
          billing_interval: requestedInterval,
          billing_currency: billingCurrency,
          app: "aether",
        },
      },
    });

    const subscriptionId = asString(razorpaySubscription.id);
    const checkoutUrl = asString(razorpaySubscription.short_url);
    if (!subscriptionId || !checkoutUrl) {
      throw new Error("Razorpay did not return a usable subscription checkout link.");
    }

    const persistRazorpaySession = await admin
      .from("profiles")
      .update({
        billing_provider: "razorpay",
        billing_customer_id: existingCustomerId || null,
        billing_subscription_id: subscriptionId,
        billing_price_id: providerPlanId,
      })
      .eq("id", user.id);
    if (persistRazorpaySession.error) {
      throw new Error(persistRazorpaySession.error.message || "Unable to persist Razorpay billing session.");
    }

    return NextResponse.json({
      checkoutUrl,
      sessionId: subscriptionId,
      provider: "razorpay",
      currency: billingCurrency,
      razorpay: {
        keyId: getRazorpayKeyId(),
        subscriptionId,
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to create checkout session.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : message || "Unable to create checkout session." },
      { status: unauthorized ? 401 : 400 }
    );
  }
}
