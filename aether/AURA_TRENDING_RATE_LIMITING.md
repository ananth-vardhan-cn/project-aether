# Aura.build notes: Trending + scale protection

This document summarizes what we could infer from Aura's publicly shipped client bundle (black-box / no bypass), specifically for:

- **Trending** (how it's defined)
- **Rate limiting / scale protection** (what's actually enforced)

## Trending (Aura): how they do it

In their Browse UI, **Trending is a timeframe filter + popularity sort**:

- Filters by `created_at >= now - timeframe` when `time` is set:
  - `3days`, `week`, `month`, `year`
- Orders by `views` **descending** (`order=popular` is essentially "most views")

So their **Trending** is effectively:

> **Most viewed among recently created assets** (not "most viewed in the last 3 days").

## Rate limiting / scale protection (Aura): what they do

There are two different "protection" layers visible in their client code.

### 1) Views tracking (analytics)

- They increment counters via **Postgres RPC calls** from the client, e.g.:
  - `increment_asset_views`
  - `increment_profile_views`
  - `increment_react_project_views`
  - etc.
- No strong client-side throttling/deduping is obvious (e.g., "only once per user per hour").
- With client -> DB RPC, there's no obvious **IP-based** rate limiting at the DB layer (Postgres does not reliably expose client IP for this use).

Conclusion:

> Their view counters look **best-effort** and **likely spoofable**, unless the RPC itself dedupes internally (cannot confirm from downloaded client files alone).

### 2) AI / prompts limiting (real quota enforcement)

- They enforce usage limits by plan/tier (free/pro/max/etc):
  - checks against **daily + monthly** usage counters on the user profile
  - uses Supabase RPCs like `increment_usage_with_reset_check`, `consume_credits`, etc.
- This is "rate limiting" in the **quota** sense (per user / per billing window).
- It's enforced before/around calling Supabase Edge Functions for AI actions.

## If we want our app to match Aura's behavior

- **Trending**: easiest match is exactly what they do:
  - `created_at` timeframe filter + sort by `views_count` / `downloads_count`
- **Scale protection**:
  - Use **quota-based** per-user enforcement for expensive AI actions
  - For view/download analytics, add our own **dedupe + rate limit**, since Aura's client-visible approach doesn't reliably prevent spam

## Easy win (recommended first)

**Trending (timeframe filter + sort by views/downloads)** is the easiest win to implement quickly.

