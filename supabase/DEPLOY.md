# Supabase Edge Function Deployment

## Prerequisites

1. Install Supabase CLI:
```bash
npm install -g supabase
```
2. Login:
```bash
supabase login
```
3. Link project:
```bash
supabase link --project-ref YOUR_PROJECT_REF
```

## Deploy `generate-app`

From repo root:
```bash
supabase functions deploy generate-app
```

## Configure Provider Credentials (Supabase secrets)

Set the provider keys you want to serve from your app account:
```bash
supabase secrets set GEMINI_API_KEY=your-gemini-key
supabase secrets set ANTHROPIC_API_KEY=your-anthropic-key
supabase secrets set OPENAI_API_KEY=your-openai-key
```

## Provider Mode Rollout

`generate-app` supports 3 backend modes via function secrets:

- `AETHER_PROVIDER_MODE=byok`
- `AETHER_PROVIDER_MODE=hybrid`
- `AETHER_PROVIDER_MODE=app`

Optional backend flags:

- `AETHER_BYOK_FALLBACK_ENABLED=true|false` (default `true`)
- `AETHER_PLAN_MODEL_ENFORCEMENT=true|false` (default `true`)

Set them with:
```bash
supabase secrets set AETHER_PROVIDER_MODE=hybrid
supabase secrets set AETHER_BYOK_FALLBACK_ENABLED=true
supabase secrets set AETHER_PLAN_MODEL_ENFORCEMENT=true
```

## Frontend Environment Flags

Set in `.env.local` (or your hosting env):

```bash
NEXT_PUBLIC_AETHER_PROVIDER_MODE=hybrid
NEXT_PUBLIC_AETHER_APP_MANAGED_PROVIDERS=gemini,anthropic,openai
NEXT_PUBLIC_AETHER_BYOK_MANAGEMENT_ENABLED=true
```

Notes:

- Default mode is `hybrid` when flags are not set.
- Set `NEXT_PUBLIC_AETHER_BYOK_MANAGEMENT_ENABLED=false` to hide API key management UI.
- Keep frontend/backend mode aligned to avoid confusing model availability in the UI.

## Billing (Razorpay Primary, Stripe Fallback)

The app supports provider-switched subscription billing with webhook sync to `profiles.subscription_*`.
Set preferred provider:

```bash
BILLING_PROVIDER=razorpay
```

Razorpay env vars (primary):

```bash
RAZORPAY_KEY_ID=rzp_test_...
RAZORPAY_KEY_SECRET=...
RAZORPAY_WEBHOOK_SECRET=...
RAZORPAY_PLAN_PRO_MONTHLY=plan_...
RAZORPAY_PLAN_PRO_ANNUAL=plan_...
RAZORPAY_PLAN_MAX_MONTHLY=plan_...
RAZORPAY_PLAN_MAX_ANNUAL=plan_...
RAZORPAY_PLAN_ULTRA_MONTHLY=plan_...
RAZORPAY_PLAN_ULTRA_ANNUAL=plan_...
NEXT_PUBLIC_APP_URL=https://your-domain.example
```

Stripe fallback env vars (optional but recommended):

```bash
STRIPE_SECRET_KEY=sk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_PRICE_PRO_MONTHLY=price_...
STRIPE_PRICE_PRO_ANNUAL=price_...
STRIPE_PRICE_MAX_MONTHLY=price_...
STRIPE_PRICE_MAX_ANNUAL=price_...
STRIPE_PRICE_ULTRA_MONTHLY=price_...
STRIPE_PRICE_ULTRA_ANNUAL=price_...
```

Webhook endpoint:

```bash
POST /api/billing/webhook
```

Recommended local test relay:

```bash
stripe listen --forward-to localhost:3000/api/billing/webhook
```

Checkout and billing management endpoints:

```bash
POST /api/billing/checkout
POST /api/billing/portal
```

Both require `Authorization: Bearer <supabase_access_token>`.

## Smoke Test

1. Restart app dev server.
2. Sign in and run a generation.
3. Verify edge logs in Supabase Dashboard.
4. (Optional) Send `dryRun: true` to `generate-app` and confirm response includes `credentialSource`.

## Troubleshooting

- `AUTH_REQUIRED`: user must be signed in for `app_generation`.
- `PROVIDER_CREDENTIALS_MISSING`: selected provider has no usable credential for current mode.
- `MODEL_NOT_ALLOWED`: enable/update plan model policy or pick an allowed model.
