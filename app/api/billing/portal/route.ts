import { NextResponse } from "next/server";

import { getBillingProvider, resolveAppUrl, stripeRequest } from "@/lib/billing";
import { getSupabaseAdminClient, requireSupabaseUser } from "@/lib/supabase-admin";

type StripePortalSession = {
  url?: string;
};

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

export async function POST(request: Request) {
  try {
    const provider = getBillingProvider();
    if (provider === "razorpay") {
      return NextResponse.json(
        {
          error: "Self-serve billing portal is not available for Razorpay yet. Contact support for subscription changes.",
        },
        { status: 400 }
      );
    }

    const user = await requireSupabaseUser(request);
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
      throw new Error(profileResult.error.message || "Unable to load billing profile.");
    }

    const customerId = asString((profileResult.data as Record<string, unknown> | null)?.billing_customer_id);
    if (!customerId) {
      return NextResponse.json(
        { error: "No billing customer found. Start a subscription first." },
        { status: 400 }
      );
    }

    const portalSession = await stripeRequest<StripePortalSession>("/v1/billing_portal/sessions", {
      method: "POST",
      data: {
        customer: customerId,
        return_url: resolveAppUrl(request, "/pricing"),
      },
    });

    const portalUrl = asString(portalSession.url);
    if (!portalUrl) {
      throw new Error("Stripe did not return a billing portal URL.");
    }

    return NextResponse.json({ portalUrl, provider });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : "Unable to create billing portal session.";
    const unauthorized = message.toLowerCase().includes("unauthorized");
    return NextResponse.json(
      { error: unauthorized ? "Unauthorized." : message || "Unable to create billing portal session." },
      { status: unauthorized ? 401 : 400 }
    );
  }
}
