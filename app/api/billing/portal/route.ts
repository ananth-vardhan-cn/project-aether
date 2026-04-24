import { NextResponse } from "next/server";

import {
  findPlanByProviderPlanId,
  normalizePlanTier,
  normalizeRazorpaySubscriptionState,
  razorpayRequest,
} from "@/lib/billing";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";

type RazorpaySubscriptionEntity = {
  id?: string;
  status?: string;
  plan_id?: string;
  current_start?: number;
  current_end?: number;
  notes?: Record<string, unknown>;
  has_scheduled_changes?: boolean;
  schedule_change_at?: string;
};

type RazorpayPlanEntity = {
  id?: string;
  period?: string;
  interval?: number;
  item?: {
    name?: string;
    amount?: number;
    currency?: string;
  };
};

type RazorpayInvoiceEntity = {
  id?: string;
  payment_id?: string;
  status?: string;
  paid_at?: number;
  date?: number;
  created_at?: number;
};

type RazorpayListResponse<T> = {
  items?: T[];
};

type RazorpayPaymentEntity = {
  id?: string;
  method?: string;
  card?: {
    last4?: string;
    network?: string;
    type?: string;
  };
};

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function asNumber(value: unknown) {
  const parsed = typeof value === "number" ? value : Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toIsoDateTimeFromUnixSeconds(value: unknown) {
  const seconds = asNumber(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return null;
  return new Date(seconds * 1000).toISOString();
}

function normalizePlanLabel(value: unknown) {
  const tier = normalizePlanTier(value);
  if (tier === "free") return "Hobby";
  if (tier === "plus") return "Plus";
  if (tier === "elite" || tier === "ultra") return "Ultra";
  return "Pro";
}

function formatInterval(plan: RazorpayPlanEntity | null) {
  const period = asString(plan?.period).toLowerCase();
  if (period === "yearly") return "Yearly";
  if (period === "monthly") return "Monthly";
  return period ? period.charAt(0).toUpperCase() + period.slice(1) : null;
}

function formatAmount(plan: RazorpayPlanEntity | null) {
  const amount = asNumber(plan?.item?.amount);
  const currency = asString(plan?.item?.currency).toUpperCase();
  if (!amount || !currency) return null;
  const majorAmount = amount / 100;
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency,
      maximumFractionDigits: Number.isInteger(majorAmount) ? 0 : 2,
    }).format(majorAmount);
  } catch {
    return `${currency} ${majorAmount.toLocaleString("en-US")}`;
  }
}

function getMostRecentPaidInvoice(invoices: RazorpayInvoiceEntity[]) {
  return [...invoices]
    .filter((invoice) => asString(invoice.payment_id))
    .sort((left, right) => {
      const leftTime = asNumber(left.paid_at || left.date || left.created_at);
      const rightTime = asNumber(right.paid_at || right.date || right.created_at);
      return rightTime - leftTime;
    })[0] || null;
}

function summarizePaymentMethod(payment: RazorpayPaymentEntity | null) {
  const method = asString(payment?.method).toLowerCase();
  if (!method) return null;

  if (method === "card") {
    const last4 = asString(payment?.card?.last4);
    const network = asString(payment?.card?.network);
    const type = asString(payment?.card?.type);
    return {
      type: "card",
      label: `${network || "Card"}${type ? ` ${type}` : ""}`.trim(),
      last4: last4 || null,
      display: last4 ? `Card ending ${last4}` : "Card",
    };
  }

  if (method === "upi") {
    return {
      type: "upi",
      label: "UPI",
      last4: null,
      display: "UPI",
    };
  }

  return {
    type: method,
    label: method.toUpperCase(),
    last4: null,
    display: method.toUpperCase(),
  };
}

async function getProfileBilling(userId: string) {
  const admin = getSupabaseAdminClient();
  const result = await admin
    .from("profiles")
    .select(
      "subscription_tier,subscription_status,billing_provider,billing_subscription_id,billing_price_id,billing_current_period_start,billing_current_period_end"
    )
    .eq("id", userId)
    .maybeSingle();

  if (result.error) {
    throw new Error(result.error.message || "Unable to load billing profile.");
  }

  return (result.data || {}) as Record<string, unknown>;
}

async function getRazorpaySubscription(subscriptionId: string) {
  return razorpayRequest<RazorpaySubscriptionEntity>(
    `/v1/subscriptions/${encodeURIComponent(subscriptionId)}`,
    { method: "GET" }
  );
}

async function getRazorpayPlan(planId: string) {
  if (!planId) return null;
  return razorpayRequest<RazorpayPlanEntity>(`/v1/plans/${encodeURIComponent(planId)}`, {
    method: "GET",
  }).catch(() => null);
}

async function getLatestPaymentMethod(subscriptionId: string) {
  const invoices = await razorpayRequest<RazorpayListResponse<RazorpayInvoiceEntity>>(
    `/v1/invoices?subscription_id=${encodeURIComponent(subscriptionId)}&count=10`,
    { method: "GET" }
  ).catch(() => null);

  const paidInvoice = getMostRecentPaidInvoice(invoices?.items || []);
  const paymentId = asString(paidInvoice?.payment_id);
  if (!paymentId) return null;

  const payment = await razorpayRequest<RazorpayPaymentEntity>(
    `/v1/payments/${encodeURIComponent(paymentId)}?expand%5B%5D=card`,
    { method: "GET" }
  ).catch(() => null);

  return summarizePaymentMethod(payment);
}

async function buildBillingSummary(userId: string) {
  const profile = await getProfileBilling(userId);
  const provider = asString(profile.billing_provider);
  const subscriptionId = asString(profile.billing_subscription_id);
  const profilePlanId = asString(profile.billing_price_id);
  const profileTier = asString(profile.subscription_tier).toLowerCase() || "free";
  const profileStatus = asString(profile.subscription_status).toLowerCase() || "inactive";

  if (provider !== "razorpay" || !subscriptionId) {
    return {
      provider: provider || null,
      subscription: null,
      plan: {
        tier: normalizePlanTier(profileTier),
        label: normalizePlanLabel(profileTier),
        status: profileStatus,
      },
      paymentMethod: null,
    };
  }

  const subscription = await getRazorpaySubscription(subscriptionId);
  const planId = asString(subscription.plan_id) || profilePlanId;
  const plan = await getRazorpayPlan(planId);
  const mappedTier = normalizePlanTier(asString(subscription.notes?.plan_tier) || findPlanByProviderPlanId(planId) || profileTier);
  const normalizedStatus = normalizeRazorpaySubscriptionState(subscription.status);
  const paymentMethod = await getLatestPaymentMethod(subscriptionId);

  return {
    provider: "razorpay",
    subscription: {
      id: subscriptionId,
      status: normalizedStatus,
      rawStatus: asString(subscription.status) || profileStatus,
      currentPeriodStart:
        toIsoDateTimeFromUnixSeconds(subscription.current_start)
        || asString(profile.billing_current_period_start)
        || null,
      currentPeriodEnd:
        toIsoDateTimeFromUnixSeconds(subscription.current_end)
        || asString(profile.billing_current_period_end)
        || null,
      cancelAtCycleEnd: Boolean(subscription.has_scheduled_changes && subscription.schedule_change_at === "cycle_end"),
    },
    plan: {
      id: planId || null,
      tier: mappedTier,
      label: normalizePlanLabel(mappedTier),
      status: normalizedStatus,
      interval: formatInterval(plan),
      amount: formatAmount(plan),
      currency: asString(plan?.item?.currency).toUpperCase() || null,
    },
    paymentMethod,
  };
}

export async function GET(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const billing = await buildBillingSummary(user.id);
    return NextResponse.json({ billing }, { headers: { "Cache-Control": "no-store" } });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to load billing.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : message || "Unable to load billing." },
      { status: unauthorized ? 401 : 400 }
    );
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireSupabaseUser(request);
    const profile = await getProfileBilling(user.id);
    const subscriptionId = asString(profile.billing_subscription_id);
    const provider = asString(profile.billing_provider);

    if (provider !== "razorpay" || !subscriptionId) {
      return NextResponse.json({ error: "No active Razorpay subscription found." }, { status: 400 });
    }

    await razorpayRequest<RazorpaySubscriptionEntity>(
      `/v1/subscriptions/${encodeURIComponent(subscriptionId)}/cancel`,
      {
        method: "POST",
        data: { cancel_at_cycle_end: true },
      }
    );

    const billing = await buildBillingSummary(user.id);
    return NextResponse.json({ billing });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to cancel subscription.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : message || "Unable to cancel subscription." },
      { status: unauthorized ? 401 : 400 }
    );
  }
}
