import { NextResponse } from "next/server";

import {
  type BillingProvider,
  getBillingProvider,
  getProviderPlanId,
  getRazorpayKeyId,
  isBillingProviderConfigured,
  isBillingInterval,
  isPaidPlan,
  normalizePlanTier,
  razorpayRequest,
  resolveAppUrl,
  stripeRequest,
} from "@/lib/billing";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";

type CheckoutRequestBody = {
  plan?: string;
  interval?: string;
  provider?: string;
};

type StripeCheckoutSession = {
  id?: string;
  url?: string;
};

type StripeCustomerEntity = {
  id?: string;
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

function asBillingProvider(value: unknown): BillingProvider | null {
  const normalized = asString(value).toLowerCase();
  if (normalized === "stripe" || normalized === "razorpay") return normalized;
  return null;
}

export async function POST(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const payload = (await request.json().catch(() => ({}))) as CheckoutRequestBody;
    const requestedPlan = asString(payload.plan).toLowerCase();
    const requestedInterval = asString(payload.interval).toLowerCase();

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

    const overrideAllowed = process.env.BILLING_PROVIDER_ALLOW_OVERRIDE === "true" || process.env.NODE_ENV !== "production";
    const requestedProviderOverride = asBillingProvider(payload.provider);
    const resolvedProvider = getBillingProvider();
    const provider: BillingProvider = requestedProviderOverride && overrideAllowed ? requestedProviderOverride : resolvedProvider;

    if (requestedProviderOverride && !overrideAllowed) {
      return NextResponse.json({ error: "Billing provider override is not allowed." }, { status: 403 });
    }

    if (provider !== resolvedProvider && !isBillingProviderConfigured(provider)) {
      return NextResponse.json({ error: `Billing provider ${provider} is not configured.` }, { status: 500 });
    }

    const providerPlanId = getProviderPlanId(provider, canonicalPlan, requestedInterval);
    if (!providerPlanId) {
      return NextResponse.json(
        { error: `Plan is not configured for ${canonicalPlan} (${requestedInterval}) on ${provider}.` },
        { status: 500 }
      );
    }

    const admin = getSupabaseAdminClient();
    const profileResult = await admin
      .from("profiles")
      .select("billing_customer_id, email, full_name")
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

    const successUrl = `${resolveAppUrl(request, "/pricing")}?status=success&provider=${provider}&session_id={CHECKOUT_SESSION_ID}`;
    const cancelUrl = `${resolveAppUrl(request, "/pricing")}?status=cancelled&provider=${provider}`;

    if (provider === "stripe") {
      let customerId = existingCustomerId;
      if (!customerId || !customerId.startsWith("cus_")) {
        const customer = await stripeRequest<StripeCustomerEntity>("/v1/customers", {
          method: "POST",
          data: {
            email: asString(profile.email) || user.email || undefined,
            name: asString(profile.full_name) || undefined,
            "metadata[supabase_user_id]": user.id,
          },
        });
        customerId = asString(customer.id);
        if (!customerId) throw new Error("Unable to create Stripe customer.");
      }

      const persistStripeCustomer = await admin
        .from("profiles")
        .update({
          billing_provider: "stripe",
          billing_customer_id: customerId,
          billing_price_id: providerPlanId,
        })
        .eq("id", user.id);
      if (persistStripeCustomer.error) {
        throw new Error(persistStripeCustomer.error.message || "Unable to persist Stripe billing customer.");
      }

      const session = await stripeRequest<StripeCheckoutSession>("/v1/checkout/sessions", {
        method: "POST",
        data: {
          mode: "subscription",
          customer: customerId,
          "line_items[0][price]": providerPlanId,
          "line_items[0][quantity]": 1,
          success_url: successUrl,
          cancel_url: cancelUrl,
          allow_promotion_codes: true,
          client_reference_id: user.id,
          "metadata[supabase_user_id]": user.id,
          "metadata[plan_tier]": canonicalPlan,
          "metadata[billing_interval]": requestedInterval,
          "subscription_data[metadata][supabase_user_id]": user.id,
          "subscription_data[metadata][plan_tier]": canonicalPlan,
        },
        idempotencyKey: `checkout:${user.id}:${canonicalPlan}:${requestedInterval}`,
      });

      const checkoutUrl = asString(session.url);
      if (!checkoutUrl) {
        throw new Error("Stripe did not return a checkout URL.");
      }

      return NextResponse.json({
        checkoutUrl,
        sessionId: asString(session.id),
        provider,
      });
    }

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
        billing_customer_id: existingCustomerId.startsWith("cust_") ? existingCustomerId : null,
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
      provider,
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
