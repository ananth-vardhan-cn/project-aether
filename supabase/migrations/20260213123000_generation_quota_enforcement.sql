-- =============================================
-- MIGRATION: Generation quota enforcement
-- - Stores daily/monthly usage counters
-- - Resolves quota by subscription tier
-- - Provides atomic credit consumption for AI generation
-- =============================================

create table if not exists public.generation_usage (
  user_id uuid not null references public.profiles(id) on delete cascade,
  period_type text not null check (period_type in ('day', 'month')),
  period_start date not null,
  usage_count integer not null default 0 check (usage_count >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (user_id, period_type, period_start)
);

create index if not exists idx_generation_usage_period_lookup
  on public.generation_usage (period_type, period_start desc);

alter table public.generation_usage enable row level security;

drop policy if exists "Users can view own generation usage" on public.generation_usage;
create policy "Users can view own generation usage"
  on public.generation_usage for select
  using (auth.uid() = user_id);

create or replace function public.resolve_generation_quota(
  p_subscription_tier text,
  p_subscription_status text
)
returns table (
  plan_tier text,
  monthly_limit integer,
  daily_limit integer
)
language plpgsql
stable
as $$
declare
  tier text := lower(coalesce(p_subscription_tier, 'free'));
  status text := lower(coalesce(p_subscription_status, 'inactive'));
begin
  if status <> 'active' or tier not in ('pro', 'max', 'ultra', 'elite') then
    tier := 'free';
  end if;

  plan_tier := tier;
  case tier
    when 'pro' then
      monthly_limit := 120;
      daily_limit := null;
    when 'max' then
      monthly_limit := 240;
      daily_limit := null;
    when 'ultra' then
      monthly_limit := 560;
      daily_limit := null;
    when 'elite' then
      monthly_limit := 560;
      daily_limit := null;
    else
      monthly_limit := 10;
      daily_limit := 3;
  end case;

  return next;
end;
$$;

create or replace function public.get_generation_quota_status(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  subscription_tier text := 'free';
  subscription_status text := 'inactive';
  plan_tier text := 'free';
  monthly_limit integer := 10;
  daily_limit integer := 3;
  monthly_used integer := 0;
  daily_used integer := 0;
  month_start date := date_trunc('month', now() at time zone 'utc')::date;
  day_start date := (now() at time zone 'utc')::date;
begin
  if p_user_id is null then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'unauthenticated'
    );
  end if;

  select
    lower(coalesce(p.subscription_tier, 'free')),
    lower(coalesce(p.subscription_status, 'inactive'))
  into subscription_tier, subscription_status
  from public.profiles p
  where p.id = p_user_id;

  select q.plan_tier, q.monthly_limit, q.daily_limit
  into plan_tier, monthly_limit, daily_limit
  from public.resolve_generation_quota(subscription_tier, subscription_status) as q;

  select gu.usage_count
  into monthly_used
  from public.generation_usage gu
  where gu.user_id = p_user_id
    and gu.period_type = 'month'
    and gu.period_start = month_start;
  monthly_used := coalesce(monthly_used, 0);

  if daily_limit is not null then
    select gu.usage_count
    into daily_used
    from public.generation_usage gu
    where gu.user_id = p_user_id
      and gu.period_type = 'day'
      and gu.period_start = day_start;
    daily_used := coalesce(daily_used, 0);
  else
    daily_used := 0;
  end if;

  return jsonb_build_object(
    'allowed', true,
    'subscription_tier', subscription_tier,
    'subscription_status', subscription_status,
    'plan_tier', plan_tier,
    'monthly_limit', monthly_limit,
    'monthly_used', monthly_used,
    'monthly_remaining', greatest(monthly_limit - monthly_used, 0),
    'daily_limit', daily_limit,
    'daily_used', daily_used,
    'daily_remaining', case when daily_limit is null then null else greatest(daily_limit - daily_used, 0) end
  );
end;
$$;

create or replace function public.consume_generation_credit(p_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  subscription_tier text := 'free';
  subscription_status text := 'inactive';
  plan_tier text := 'free';
  monthly_limit integer := 10;
  daily_limit integer := 3;
  monthly_used integer := 0;
  daily_used integer := 0;
  month_start date := date_trunc('month', now() at time zone 'utc')::date;
  day_start date := (now() at time zone 'utc')::date;
begin
  if p_user_id is null then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'unauthenticated'
    );
  end if;

  perform pg_advisory_xact_lock(hashtext(p_user_id::text));

  select
    lower(coalesce(p.subscription_tier, 'free')),
    lower(coalesce(p.subscription_status, 'inactive'))
  into subscription_tier, subscription_status
  from public.profiles p
  where p.id = p_user_id;

  select q.plan_tier, q.monthly_limit, q.daily_limit
  into plan_tier, monthly_limit, daily_limit
  from public.resolve_generation_quota(subscription_tier, subscription_status) as q;

  select gu.usage_count
  into monthly_used
  from public.generation_usage gu
  where gu.user_id = p_user_id
    and gu.period_type = 'month'
    and gu.period_start = month_start;
  monthly_used := coalesce(monthly_used, 0);

  if daily_limit is not null then
    select gu.usage_count
    into daily_used
    from public.generation_usage gu
    where gu.user_id = p_user_id
      and gu.period_type = 'day'
      and gu.period_start = day_start;
    daily_used := coalesce(daily_used, 0);
  else
    daily_used := 0;
  end if;

  if monthly_used >= monthly_limit then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'monthly_limit_reached',
      'subscription_tier', subscription_tier,
      'subscription_status', subscription_status,
      'plan_tier', plan_tier,
      'monthly_limit', monthly_limit,
      'monthly_used', monthly_used,
      'monthly_remaining', 0,
      'daily_limit', daily_limit,
      'daily_used', daily_used,
      'daily_remaining', case when daily_limit is null then null else greatest(daily_limit - daily_used, 0) end
    );
  end if;

  if daily_limit is not null and daily_used >= daily_limit then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'daily_limit_reached',
      'subscription_tier', subscription_tier,
      'subscription_status', subscription_status,
      'plan_tier', plan_tier,
      'monthly_limit', monthly_limit,
      'monthly_used', monthly_used,
      'monthly_remaining', greatest(monthly_limit - monthly_used, 0),
      'daily_limit', daily_limit,
      'daily_used', daily_used,
      'daily_remaining', 0
    );
  end if;

  insert into public.generation_usage (user_id, period_type, period_start, usage_count, created_at, updated_at)
  values (p_user_id, 'month', month_start, 1, now(), now())
  on conflict (user_id, period_type, period_start)
  do update set
    usage_count = public.generation_usage.usage_count + 1,
    updated_at = now();
  monthly_used := monthly_used + 1;

  if daily_limit is not null then
    insert into public.generation_usage (user_id, period_type, period_start, usage_count, created_at, updated_at)
    values (p_user_id, 'day', day_start, 1, now(), now())
    on conflict (user_id, period_type, period_start)
    do update set
      usage_count = public.generation_usage.usage_count + 1,
      updated_at = now();
    daily_used := daily_used + 1;
  else
    daily_used := 0;
  end if;

  return jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'subscription_tier', subscription_tier,
    'subscription_status', subscription_status,
    'plan_tier', plan_tier,
    'monthly_limit', monthly_limit,
    'monthly_used', monthly_used,
    'monthly_remaining', greatest(monthly_limit - monthly_used, 0),
    'daily_limit', daily_limit,
    'daily_used', daily_used,
    'daily_remaining', case when daily_limit is null then null else greatest(daily_limit - daily_used, 0) end
  );
end;
$$;

revoke all on function public.resolve_generation_quota(text, text) from public;
revoke all on function public.get_generation_quota_status(uuid) from public;
revoke all on function public.consume_generation_credit(uuid) from public;

grant execute on function public.resolve_generation_quota(text, text) to service_role;
grant execute on function public.get_generation_quota_status(uuid) to service_role;
grant execute on function public.consume_generation_credit(uuid) to service_role;
