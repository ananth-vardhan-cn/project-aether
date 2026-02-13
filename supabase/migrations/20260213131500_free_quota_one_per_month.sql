-- =============================================
-- MIGRATION: Set free generation quota to 1/month
-- - Updates quota resolver function
-- - Resets current day/month usage rows for free-tier users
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
      monthly_limit := 1;
      daily_limit := 1;
  end case;

  return next;
end;
$$;

-- Reset current period usage for free-tier users so new limits apply cleanly.
delete from public.generation_usage gu
using public.profiles p
where p.id = gu.user_id
  and (
    lower(coalesce(p.subscription_status, 'inactive')) <> 'active'
    or lower(coalesce(p.subscription_tier, 'free')) not in ('pro', 'max', 'ultra', 'elite')
  )
  and (
    (gu.period_type = 'month' and gu.period_start = date_trunc('month', now() at time zone 'utc')::date)
    or
    (gu.period_type = 'day' and gu.period_start = (now() at time zone 'utc')::date)
  );
