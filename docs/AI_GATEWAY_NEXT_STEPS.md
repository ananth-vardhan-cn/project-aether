# AI Gateway: Next Steps (Defer Until Beta)

This repo's AI generation is currently stabilized on:
- `supabase/functions/generate-app` (BYOK multi-provider generation)
- `supabase/functions/generate-app-job` (job orchestration with realtime + polling fallback in client)

This file captures the **non-urgent hardening work** we intentionally deferred during active development so we can return later without re-discovering decisions.

## Deferred hardening checklist

### 1) UI: rate-limit/concurrency UX
- When gateway returns `RATE_LIMITED` or `CONCURRENCY_LIMIT`:
  - Disable Generate button temporarily.
  - Show a countdown (e.g. retry in ~60s) and a clear explanation.
  - Avoid automatic retries for these errors.

### 2) DB: job table hygiene
- Add a safe cleanup path for `public.generation_jobs`:
  - Purge old rows (e.g. > 30 days) via:
    - a scheduled job (preferred), or
    - an admin-only RPC invoked periodically.
- Keep cleanup separate from the request path (low risk).

### 3) CORS: production origin lock-down
- Configure `AETHER_ALLOWED_ORIGINS` (or `CORS_ALLOWED_ORIGINS`) for real domains.
- Remove or restrict localhost defaults in production deployments.

### 4) JWT verification at the platform layer
- Currently functions are deployed with `--no-verify-jwt` but enforce auth in code.
- For production, redeploy without `--no-verify-jwt` after confirming:
  - frontend always sends `Authorization: Bearer <access_token>`
  - no unauthenticated clients rely on the endpoints

### 5) Reduce surface area (optional)
- If product is Gemini-only:
  - Hide Claude/OpenAI in UI.
  - Reject non-gemini providers server-side.

## Notes / recent fixes worth keeping
- `generate-app` now requires auth (401 `AUTH_REQUIRED` when missing/invalid).
- `start_generation_job()` enforces:
  - per-tier concurrency caps
  - 10 starts/min/user
  - idempotency for identical active requests
  - stale pending/running cleanup to avoid phantom in-progress blocks
- `generate-app-job` has a heartbeat bumping `generation_jobs.updated_at` while running.

