-- =============================================
-- MIGRATION: Stripe billing foundation
-- - Adds billing linkage fields on profiles
-- - Adds webhook receipt table for idempotent processing
-- =============================================

alter table public.profiles
  add column if not exists billing_provider text not null default 'none';

alter table public.profiles
  add column if not exists billing_customer_id text;

alter table public.profiles
  add column if not exists billing_subscription_id text;

alter table public.profiles
  add column if not exists billing_price_id text;

alter table public.profiles
  add column if not exists billing_current_period_end timestamptz;

create unique index if not exists idx_profiles_billing_customer_id
  on public.profiles (billing_customer_id)
  where billing_customer_id is not null;

create unique index if not exists idx_profiles_billing_subscription_id
  on public.profiles (billing_subscription_id)
  where billing_subscription_id is not null;

create index if not exists idx_profiles_subscription_state
  on public.profiles (subscription_status, subscription_tier);

create table if not exists public.billing_webhook_events (
  provider text not null default 'stripe',
  event_id text not null,
  event_type text not null,
  profile_id uuid references public.profiles(id) on delete set null,
  payload jsonb not null default '{}'::jsonb,
  error_text text,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  primary key (provider, event_id)
);

create index if not exists idx_billing_webhook_events_received_at
  on public.billing_webhook_events (received_at desc);

create index if not exists idx_billing_webhook_events_profile_id
  on public.billing_webhook_events (profile_id)
  where profile_id is not null;

alter table public.billing_webhook_events enable row level security;

revoke all on public.billing_webhook_events from anon;
revoke all on public.billing_webhook_events from authenticated;
