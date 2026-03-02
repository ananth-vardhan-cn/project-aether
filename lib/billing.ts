import "server-only";

import crypto from "node:crypto";

export type PaidPlanTier = "pro" | "plus" | "ultra";
export type PaidPlanTierInput = PaidPlanTier | "max";
export type BillingInterval = "monthly" | "annual";
export type BillingProvider = "razorpay" | "stripe";
export type StripeSubscriptionState = "active" | "inactive";
export type RazorpaySubscriptionState = "active" | "inactive";

type StripeApiErrorBody = {
  error?: {
    message?: string;
    type?: string;
    code?: string;
  };
};

type RazorpayApiErrorBody = {
  error?: {
    code?: string;
    description?: string;
  };
};

const STRIPE_PLAN_ENV_KEYS: Record<PaidPlanTier, Record<BillingInterval, string[]>> = {
  pro: {
    monthly: ["STRIPE_PRICE_PRO_MONTHLY"],
    annual: ["STRIPE_PRICE_PRO_ANNUAL"],
  },
  plus: {
    monthly: ["STRIPE_PRICE_PLUS_MONTHLY", "STRIPE_PRICE_MAX_MONTHLY"],
    annual: ["STRIPE_PRICE_PLUS_ANNUAL", "STRIPE_PRICE_MAX_ANNUAL"],
  },
  ultra: {
    monthly: ["STRIPE_PRICE_ULTRA_MONTHLY"],
    annual: ["STRIPE_PRICE_ULTRA_ANNUAL"],
  },
};

const RAZORPAY_PLAN_ENV_KEYS: Record<PaidPlanTier, Record<BillingInterval, string[]>> = {
  pro: {
    monthly: ["RAZORPAY_PLAN_PRO_MONTHLY"],
    annual: ["RAZORPAY_PLAN_PRO_ANNUAL"],
  },
  plus: {
    monthly: ["RAZORPAY_PLAN_PLUS_MONTHLY", "RAZORPAY_PLAN_MAX_MONTHLY"],
    annual: ["RAZORPAY_PLAN_PLUS_ANNUAL", "RAZORPAY_PLAN_MAX_ANNUAL"],
  },
  ultra: {
    monthly: ["RAZORPAY_PLAN_ULTRA_MONTHLY"],
    annual: ["RAZORPAY_PLAN_ULTRA_ANNUAL"],
  },
};

function asString(value: unknown) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

async function readResponseJson(response: Response) {
  const text = await response.text();
  try {
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}

function hasEnv(name: string) {
  return Boolean(asString(process.env[name]));
}

function parseBillingProvider(value: unknown): BillingProvider | null {
  const normalized = asString(value).toLowerCase();
  if (normalized === "razorpay" || normalized === "stripe") return normalized;
  return null;
}

function getRequiredEnv(name: string) {
  const value = asString(process.env[name]);
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function isBillingProviderConfigured(provider: BillingProvider) {
  if (provider === "razorpay") {
    return hasEnv("RAZORPAY_KEY_ID") && hasEnv("RAZORPAY_KEY_SECRET");
  }
  return hasEnv("STRIPE_SECRET_KEY");
}

export function getBillingProvider() {
  const preferred = parseBillingProvider(process.env.BILLING_PROVIDER) || "razorpay";
  if (isBillingProviderConfigured(preferred)) return preferred;
  const fallback: BillingProvider = preferred === "razorpay" ? "stripe" : "razorpay";
  if (isBillingProviderConfigured(fallback)) return fallback;
  throw new Error(
    "No billing provider is configured. Set Razorpay (RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET) or Stripe (STRIPE_SECRET_KEY)."
  );
}

function getStripeSecretKey() {
  return getRequiredEnv("STRIPE_SECRET_KEY");
}

export function getStripeWebhookSecret() {
  return getRequiredEnv("STRIPE_WEBHOOK_SECRET");
}

export function getRazorpayKeyId() {
  return getRequiredEnv("RAZORPAY_KEY_ID");
}

function getRazorpayKeySecret() {
  return getRequiredEnv("RAZORPAY_KEY_SECRET");
}

export function getRazorpayWebhookSecret() {
  return getRequiredEnv("RAZORPAY_WEBHOOK_SECRET");
}

function normalizePaidPlanTier(value: unknown): PaidPlanTier | null {
  const tier = asString(value).toLowerCase();
  if (tier === "max") return "plus";
  if (tier === "pro" || tier === "plus" || tier === "ultra") return tier;
  return null;
}

function getPlanEnvKeys(provider: BillingProvider, plan: PaidPlanTierInput, interval: BillingInterval) {
  const normalizedPlan = normalizePaidPlanTier(plan);
  if (!normalizedPlan) return [];
  return provider === "razorpay"
    ? RAZORPAY_PLAN_ENV_KEYS[normalizedPlan][interval]
    : STRIPE_PLAN_ENV_KEYS[normalizedPlan][interval];
}

export function getProviderPlanId(provider: BillingProvider, plan: PaidPlanTierInput, interval: BillingInterval) {
  const envKeys = getPlanEnvKeys(provider, plan, interval);
  for (const envKey of envKeys) {
    const configured = asString(process.env[envKey]);
    if (configured) return configured;
  }
  return "";
}

export function findPlanByProviderPlanId(provider: BillingProvider, planId: string): PaidPlanTier | null {
  const normalized = asString(planId);
  if (!normalized) return null;
  const envMap = provider === "razorpay" ? RAZORPAY_PLAN_ENV_KEYS : STRIPE_PLAN_ENV_KEYS;
  for (const plan of Object.keys(envMap) as PaidPlanTier[]) {
    for (const interval of Object.keys(envMap[plan]) as BillingInterval[]) {
      const envKeys = envMap[plan][interval];
      for (const envKey of envKeys) {
        if (asString(process.env[envKey]) === normalized) return plan;
      }
    }
  }
  return null;
}

export function normalizePlanTier(value: unknown) {
  const tier = asString(value).toLowerCase();
  if (tier === "hobby") return "free";
  if (tier === "max") return "plus";
  if (tier === "pro" || tier === "plus" || tier === "ultra" || tier === "elite") return tier;
  return "free";
}

export function normalizeStripeSubscriptionState(rawStatus: unknown): StripeSubscriptionState {
  const status = asString(rawStatus).toLowerCase();
  if (status === "active" || status === "trialing") return "active";
  return "inactive";
}

export function normalizeRazorpaySubscriptionState(rawStatus: unknown): RazorpaySubscriptionState {
  const status = asString(rawStatus).toLowerCase();
  if (status === "active" || status === "authenticated") return "active";
  return "inactive";
}

export function isPaidPlan(value: string): value is PaidPlanTierInput {
  return value === "pro" || value === "plus" || value === "ultra" || value === "max";
}

export function isBillingInterval(value: string): value is BillingInterval {
  return value === "monthly" || value === "annual";
}

export async function stripeRequest<T>(path: string, init?: {
  method?: "GET" | "POST" | "DELETE";
  data?: Record<string, string | number | boolean | null | undefined>;
  idempotencyKey?: string;
}) {
  const apiKey = getStripeSecretKey();
  const method = init?.method || "POST";
  const url = `https://api.stripe.com${path}`;
  const headers: Record<string, string> = {
    Authorization: `Bearer ${apiKey}`,
  };

  let body: string | undefined;
  if (init?.data) {
    const form = new URLSearchParams();
    for (const [key, value] of Object.entries(init.data)) {
      if (value === undefined || value === null) continue;
      form.set(key, String(value));
    }
    body = form.toString();
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }

  if (init?.idempotencyKey) {
    headers["Idempotency-Key"] = init.idempotencyKey;
  }

  const response = await fetch(url, {
    method,
    headers,
    body,
    cache: "no-store",
  });

  const payload = await readResponseJson(response);

  if (!response.ok) {
    const errBody = (payload || {}) as StripeApiErrorBody;
    const message = asString(errBody.error?.message) || `Stripe request failed (${response.status})`;
    throw new Error(message);
  }

  return (payload || {}) as T;
}

export async function razorpayRequest<T>(path: string, init?: {
  method?: "GET" | "POST";
  data?: Record<string, unknown>;
}) {
  const keyId = getRazorpayKeyId();
  const keySecret = getRazorpayKeySecret();
  const method = init?.method || "POST";
  const url = `https://api.razorpay.com${path}`;
  const headers: Record<string, string> = {
    Authorization: `Basic ${Buffer.from(`${keyId}:${keySecret}`, "utf8").toString("base64")}`,
  };

  let body: string | undefined;
  if (init?.data) {
    body = JSON.stringify(init.data);
    headers["Content-Type"] = "application/json";
  }

  const response = await fetch(url, {
    method,
    headers,
    body,
    cache: "no-store",
  });

  const payload = await readResponseJson(response);

  if (!response.ok) {
    const errBody = (payload || {}) as RazorpayApiErrorBody;
    const message = asString(errBody.error?.description) || `Razorpay request failed (${response.status})`;
    throw new Error(message);
  }

  return (payload || {}) as T;
}

export function resolveAppUrl(request: Request, fallbackPath = "/pricing") {
  const configured = asString(process.env.NEXT_PUBLIC_APP_URL);
  if (configured) {
    try {
      const parsed = new URL(configured);
      return `${parsed.origin}${fallbackPath}`;
    } catch {
      // fall through
    }
  }
  const requestUrl = new URL(request.url);
  return `${requestUrl.origin}${fallbackPath}`;
}

function parseStripeSignatureHeader(header: string) {
  const parts = String(header || "")
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);

  const signatures: string[] = [];
  let timestamp = 0;
  for (const part of parts) {
    const [key, value] = part.split("=", 2);
    if (!key || !value) continue;
    if (key === "t") {
      const parsed = Number(value);
      timestamp = Number.isFinite(parsed) ? parsed : 0;
    } else if (key === "v1") {
      signatures.push(value);
    }
  }

  return { timestamp, signatures };
}

function safeTimingEqualHex(leftHex: string, rightHex: string) {
  const left = Buffer.from(leftHex, "hex");
  const right = Buffer.from(rightHex, "hex");
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

export function verifyStripeWebhookSignature(payload: string, header: string, secret: string) {
  const { timestamp, signatures } = parseStripeSignatureHeader(header);
  if (!timestamp || signatures.length === 0) return false;

  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - timestamp) > 300) return false;

  const signedPayload = `${timestamp}.${payload}`;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(signedPayload, "utf8")
    .digest("hex");

  return signatures.some((sig) => safeTimingEqualHex(sig, expected));
}

export function verifyRazorpayWebhookSignature(payload: string, header: string, secret: string) {
  const provided = asString(header);
  if (!provided) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(payload, "utf8")
    .digest("hex");
  return safeTimingEqualHex(provided, expected);
}
