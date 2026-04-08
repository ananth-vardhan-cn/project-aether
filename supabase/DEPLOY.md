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

## Configure Gemini Credentials (Supabase secrets)

Set the app-managed Gemini key used by `generate-app`:
```bash
supabase secrets set AETHER_GEMINI_API_KEY=your-gemini-key
```

Legacy env names still accepted by the function are `AETHER_HOSTED_GEMINI_API_KEY`, `GEMINI_API_KEY`, and `GOOGLE_API_KEY`.

## Provider Rollout

Badger generation is app-managed and Gemini-only. Users do not configure separate model credentials in the product.

Optional frontend env:

```bash
NEXT_PUBLIC_AETHER_USE_GENERATION_JOBS=true
```

## Billing (Razorpay)

The app uses Razorpay subscription billing with webhook sync to `profiles.subscription_*`.

Required Razorpay env vars:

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

Webhook endpoint:

```bash
POST /api/billing/webhook
```

Recommended local test relay:

```bash
ngrok http 3000
```

Checkout and billing management endpoints:

```bash
POST /api/billing/checkout
POST /api/billing/portal
```

`/api/billing/portal` currently returns a contact-support response because Razorpay self-serve billing management is not implemented yet.

`/api/billing/checkout` requires `Authorization: Bearer <supabase_access_token>`.
`/api/billing/portal` currently returns a static contact-support response without auth.

## Smoke Test

1. Restart app dev server.
2. Sign in and run a generation.
3. Verify edge logs in Supabase Dashboard.
4. (Optional) Send `dryRun: true` to `generate-app` and confirm the response includes `hasApiKey: true`.

## Troubleshooting

- `AUTH_REQUIRED`: user must be signed in for `app_generation`.
- `API_KEY_MISSING`: app-managed Gemini credential is not configured on the server.
- `INVALID_API_KEY`: app-managed Gemini credential was rejected by Gemini.
- `MODEL_NOT_ALLOWED`: enable/update plan model policy or pick an allowed model.
