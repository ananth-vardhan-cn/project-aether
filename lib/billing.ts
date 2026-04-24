import "server-only";

import crypto from "node:crypto";

export type PaidPlanTier = "pro" | "plus" | "ultra";
export type PaidPlanTierInput = PaidPlanTier | "max";
export type BillingInterval = "monthly" | "annual";
export type BillingCurrency = "usd" | "inr";
export type RazorpaySubscriptionState = "active" | "inactive";

type RazorpayApiErrorBody = {
  error?: {
    code?: string;
    description?: string;
  };
};

const RAZORPAY_PLAN_ENV_KEYS: Record<BillingCurrency, Record<PaidPlanTier, Record<BillingInterval, string[]>>> = {
  usd: {
    pro: {
      monthly: ["RAZORPAY_PLAN_USD_PRO_MONTHLY", "RAZORPAY_PLAN_PRO_MONTHLY"],
      annual: ["RAZORPAY_PLAN_USD_PRO_ANNUAL", "RAZORPAY_PLAN_PRO_ANNUAL"],
    },
    plus: {
      monthly: ["RAZORPAY_PLAN_USD_PLUS_MONTHLY", "RAZORPAY_PLAN_PLUS_MONTHLY", "RAZORPAY_PLAN_MAX_MONTHLY"],
      annual: ["RAZORPAY_PLAN_USD_PLUS_ANNUAL", "RAZORPAY_PLAN_PLUS_ANNUAL", "RAZORPAY_PLAN_MAX_ANNUAL"],
    },
    ultra: {
      monthly: ["RAZORPAY_PLAN_USD_ULTRA_MONTHLY", "RAZORPAY_PLAN_ULTRA_MONTHLY"],
      annual: ["RAZORPAY_PLAN_USD_ULTRA_ANNUAL", "RAZORPAY_PLAN_ULTRA_ANNUAL"],
    },
  },
  inr: {
    pro: {
      monthly: ["RAZORPAY_PLAN_INR_PRO_MONTHLY"],
      annual: ["RAZORPAY_PLAN_INR_PRO_ANNUAL"],
    },
    plus: {
      monthly: ["RAZORPAY_PLAN_INR_PLUS_MONTHLY", "RAZORPAY_PLAN_INR_MAX_MONTHLY"],
      annual: ["RAZORPAY_PLAN_INR_PLUS_ANNUAL", "RAZORPAY_PLAN_INR_MAX_ANNUAL"],
    },
    ultra: {
      monthly: ["RAZORPAY_PLAN_INR_ULTRA_MONTHLY"],
      annual: ["RAZORPAY_PLAN_INR_ULTRA_ANNUAL"],
    },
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

function getRequiredEnv(name: string) {
  const value = asString(process.env[name]);
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export function isBillingConfigured() {
  return hasEnv("RAZORPAY_KEY_ID") && hasEnv("RAZORPAY_KEY_SECRET");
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

export function normalizeBillingCurrency(value: unknown): BillingCurrency {
  const currency = asString(value).toLowerCase();
  return currency === "inr" ? "inr" : "usd";
}

function getPlanEnvKeys(plan: PaidPlanTierInput, interval: BillingInterval, currency: BillingCurrency) {
  const normalizedPlan = normalizePaidPlanTier(plan);
  if (!normalizedPlan) return [];
  return RAZORPAY_PLAN_ENV_KEYS[currency][normalizedPlan][interval];
}

export function getProviderPlanId(plan: PaidPlanTierInput, interval: BillingInterval, currency: BillingCurrency = "usd") {
  const envKeys = getPlanEnvKeys(plan, interval, currency);
  for (const envKey of envKeys) {
    const configured = asString(process.env[envKey]);
    if (configured) return configured;
  }
  return "";
}

export function findPlanByProviderPlanId(planId: string): PaidPlanTier | null {
  const normalized = asString(planId);
  if (!normalized) return null;
  const envMap = RAZORPAY_PLAN_ENV_KEYS;
  for (const currency of Object.keys(envMap) as BillingCurrency[]) {
    for (const plan of Object.keys(envMap[currency]) as PaidPlanTier[]) {
      for (const interval of Object.keys(envMap[currency][plan]) as BillingInterval[]) {
        const envKeys = envMap[currency][plan][interval];
        for (const envKey of envKeys) {
          if (asString(process.env[envKey]) === normalized) return plan;
        }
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

export function isBillingCurrency(value: string): value is BillingCurrency {
  return value === "usd" || value === "inr";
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

function safeTimingEqualHex(leftHex: string, rightHex: string) {
  const left = Buffer.from(leftHex, "hex");
  const right = Buffer.from(rightHex, "hex");
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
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
