-- =============================================
-- MIGRATION: Pro/Paid gating fields (Aether)
-- - Adds subscription fields to profiles
-- - Adds premium + paid metadata to marketplace tables
-- - Makes storage buckets private (served via signed URLs)
-- =============================================

-- Profiles: subscription state (kept simple for now; Stripe can update later)
alter table public.profiles
  add column if not exists subscription_tier text not null default 'free';

alter table public.profiles
  add column if not exists subscription_status text not null default 'inactive';

-- Marketplace templates: pro + paid metadata
alter table public.marketplace_templates
  add column if not exists premium boolean not null default false;

alter table public.marketplace_templates
  add column if not exists price_cents integer;

alter table public.marketplace_templates
  add column if not exists purchase_url text;

create index if not exists idx_marketplace_templates_premium
  on public.marketplace_templates(premium);

create index if not exists idx_marketplace_templates_price_cents
  on public.marketplace_templates(price_cents);

-- Components library: ensure pro + paid metadata exists (older DBs may be missing premium)
alter table public.components_library
  add column if not exists premium boolean not null default false;

alter table public.components_library
  add column if not exists price_cents integer;

alter table public.components_library
  add column if not exists purchase_url text;

create index if not exists idx_components_library_premium
  on public.components_library(premium);

create index if not exists idx_components_library_price_cents
  on public.components_library(price_cents);

-- Storage buckets should be private for real access-control.
update storage.buckets
  set public = false
  where id in ('marketplace', 'components');

