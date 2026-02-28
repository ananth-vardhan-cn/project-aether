#!/usr/bin/env node
/**
 * Bootstraps Stripe Products + recurring Prices for Badger subscriptions.
 *
 * Why: Stripe Checkout needs Price IDs (price_...). If you don't want to click
 * around the dashboard, run this with STRIPE_SECRET_KEY set and it will create
 * (or reuse) prices and print env vars to paste into `.env.local` / deployment.
 *
 * Usage:
 *   STRIPE_SECRET_KEY=sk_test_... node scripts/stripe-bootstrap-prices.mjs
 *
 * Optional:
 *   --currency usd
 *   --dry-run
 */

const args = new Set(process.argv.slice(2));
const dryRun = args.has("--dry-run");
const currencyArgIndex = process.argv.findIndex((v) => v === "--currency");
const currency =
  currencyArgIndex >= 0 ? String(process.argv[currencyArgIndex + 1] || "usd").toLowerCase() : "usd";

function asString(value) {
  return typeof value === "string" ? value.trim() : value == null ? "" : String(value).trim();
}

function requireEnv(name) {
  const value = asString(process.env[name]);
  if (!value) {
    console.error(`Missing required env var: ${name}`);
    process.exit(1);
  }
  return value;
}

function encodeForm(data) {
  const form = new URLSearchParams();
  for (const [key, value] of Object.entries(data)) {
    if (value === undefined || value === null) continue;
    form.set(key, String(value));
  }
  return form.toString();
}

async function stripeRequest(path, { method = "GET", data } = {}) {
  const apiKey = requireEnv("STRIPE_SECRET_KEY");
  const url = `https://api.stripe.com${path}`;
  const headers = {
    Authorization: `Bearer ${apiKey}`,
  };

  const init = { method, headers };
  if (data && method !== "GET") {
    init.body = encodeForm(data);
    headers["Content-Type"] = "application/x-www-form-urlencoded";
  }

  if (dryRun) {
    return { dryRun: true, url, method, data };
  }

  const res = await fetch(url, init);
  const text = await res.text();
  let payload = null;
  try {
    payload = text ? JSON.parse(text) : null;
  } catch {
    payload = null;
  }
  if (!res.ok) {
    const message =
      asString(payload?.error?.message) || `Stripe request failed (${res.status})`;
    throw new Error(message);
  }
  return payload || {};
}

async function listAll(path, { limit = 100 } = {}) {
  const out = [];
  let startingAfter = null;
  for (let page = 0; page < 20; page += 1) {
    const qs = new URLSearchParams();
    qs.set("limit", String(limit));
    if (startingAfter) qs.set("starting_after", startingAfter);
    const payload = await stripeRequest(`${path}?${qs.toString()}`, { method: "GET" });
    const data = Array.isArray(payload.data) ? payload.data : [];
    out.push(...data);
    if (!payload.has_more || !data.length) break;
    startingAfter = data[data.length - 1]?.id || null;
    if (!startingAfter) break;
  }
  return out;
}

async function getOrCreateProduct({ planTier, name }) {
  const products = await listAll("/v1/products");
  const existing = products.find((p) => {
    if (!p || p.active === false) return false;
    const md = p.metadata || {};
    return md.app === "aether" && md.plan_tier === planTier;
  });
  if (existing?.id) return existing;

  return stripeRequest("/v1/products", {
    method: "POST",
    data: {
      name,
      "metadata[app]": "aether",
      "metadata[plan_tier]": planTier,
    },
  });
}

async function getOrCreatePrice({ lookupKey, productId, unitAmount, interval, planTier }) {
  const query = new URLSearchParams();
  query.append("lookup_keys[]", lookupKey);
  query.set("limit", "1");
  const existingList = await stripeRequest(`/v1/prices?${query.toString()}`, { method: "GET" });
  const existing = Array.isArray(existingList.data) ? existingList.data[0] : null;
  if (existing?.id) return existing;

  return stripeRequest("/v1/prices", {
    method: "POST",
    data: {
      currency,
      unit_amount: unitAmount,
      product: productId,
      lookup_key: lookupKey,
      "recurring[interval]": interval,
      "metadata[app]": "aether",
      "metadata[plan_tier]": planTier,
      "metadata[billing_interval]": interval === "month" ? "monthly" : "annual",
    },
  });
}

const PLAN_MATRIX = [
  { tier: "pro", name: "Badger Pro", monthly: 2000, annual: 20000 },
  { tier: "max", name: "Badger Max", monthly: 4000, annual: 40000 },
  { tier: "ultra", name: "Badger Ultra", monthly: 10000, annual: 100000 },
];

async function main() {
  const apiKey = requireEnv("STRIPE_SECRET_KEY");
  const mode = apiKey.startsWith("sk_live_") ? "LIVE" : apiKey.startsWith("sk_test_") ? "TEST" : "UNKNOWN";

  console.log(`\n== Stripe bootstrap (${mode}) ==`);
  console.log(`currency: ${currency}`);
  if (dryRun) console.log("mode: dry-run (no Stripe writes)\n");

  const results = [];
  for (const plan of PLAN_MATRIX) {
    const product = await getOrCreateProduct({ planTier: plan.tier, name: plan.name });
    const productId = asString(product.id);
    if (!productId) throw new Error(`Missing product id for ${plan.tier}`);

    const monthlyKey = `aether_${plan.tier}_monthly`;
    const annualKey = `aether_${plan.tier}_annual`;

    const monthly = await getOrCreatePrice({
      lookupKey: monthlyKey,
      productId,
      unitAmount: plan.monthly,
      interval: "month",
      planTier: plan.tier,
    });
    const annual = await getOrCreatePrice({
      lookupKey: annualKey,
      productId,
      unitAmount: plan.annual,
      interval: "year",
      planTier: plan.tier,
    });

    results.push({
      tier: plan.tier,
      monthly: asString(monthly.id),
      annual: asString(annual.id),
    });
  }

  console.log("\n== Paste these env vars ==");
  for (const row of results) {
    console.log(`STRIPE_PRICE_${row.tier.toUpperCase()}_MONTHLY=${row.monthly}`);
    console.log(`STRIPE_PRICE_${row.tier.toUpperCase()}_ANNUAL=${row.annual}`);
  }
  console.log("\nNext: restart the app and use the provider picker to select Stripe.\n");
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
