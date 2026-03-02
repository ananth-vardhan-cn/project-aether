-- =============================================
-- MIGRATION: Free quota 2/month + remove daily quota fields
-- - Free tier is 2 generations per month
-- - Quota status/consumption payloads are monthly-only
-- =============================================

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
      monthly_limit := 2;
      daily_limit := null;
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
  monthly_limit integer := 2;
  monthly_used integer := 0;
  month_start date := date_trunc('month', now() at time zone 'utc')::date;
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

  subscription_tier := coalesce(subscription_tier, 'free');
  subscription_status := coalesce(subscription_status, 'inactive');

  select q.plan_tier, q.monthly_limit
  into plan_tier, monthly_limit
  from public.resolve_generation_quota(subscription_tier, subscription_status) as q;

  select gu.usage_count
  into monthly_used
  from public.generation_usage gu
  where gu.user_id = p_user_id
    and gu.period_type = 'month'
    and gu.period_start = month_start;
  monthly_used := coalesce(monthly_used, 0);

  return jsonb_build_object(
    'allowed', true,
    'subscription_tier', subscription_tier,
    'subscription_status', subscription_status,
    'plan_tier', plan_tier,
    'monthly_limit', monthly_limit,
    'monthly_used', monthly_used,
    'monthly_remaining', greatest(monthly_limit - monthly_used, 0)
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
  monthly_limit integer := 2;
  monthly_used integer := 0;
  month_start date := date_trunc('month', now() at time zone 'utc')::date;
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

  subscription_tier := coalesce(subscription_tier, 'free');
  subscription_status := coalesce(subscription_status, 'inactive');

  select q.plan_tier, q.monthly_limit
  into plan_tier, monthly_limit
  from public.resolve_generation_quota(subscription_tier, subscription_status) as q;

  select gu.usage_count
  into monthly_used
  from public.generation_usage gu
  where gu.user_id = p_user_id
    and gu.period_type = 'month'
    and gu.period_start = month_start;
  monthly_used := coalesce(monthly_used, 0);

  if monthly_used >= monthly_limit then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'monthly_limit_reached',
      'subscription_tier', subscription_tier,
      'subscription_status', subscription_status,
      'plan_tier', plan_tier,
      'monthly_limit', monthly_limit,
      'monthly_used', monthly_used,
      'monthly_remaining', 0
    );
  end if;

  insert into public.generation_usage (user_id, period_type, period_start, usage_count, created_at, updated_at)
  values (p_user_id, 'month', month_start, 1, now(), now())
  on conflict (user_id, period_type, period_start)
  do update set
    usage_count = public.generation_usage.usage_count + 1,
    updated_at = now();

  monthly_used := monthly_used + 1;

  return jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'subscription_tier', subscription_tier,
    'subscription_status', subscription_status,
    'plan_tier', plan_tier,
    'monthly_limit', monthly_limit,
    'monthly_used', monthly_used,
    'monthly_remaining', greatest(monthly_limit - monthly_used, 0)
  );
end;
$$;

delete from public.generation_usage
where period_type = 'day';

revoke all on function public.resolve_generation_quota(text, text) from public;
revoke all on function public.get_generation_quota_status(uuid) from public;
revoke all on function public.consume_generation_credit(uuid) from public;

grant execute on function public.resolve_generation_quota(text, text) to service_role;
grant execute on function public.get_generation_quota_status(uuid) to service_role;
grant execute on function public.consume_generation_credit(uuid) to service_role;
