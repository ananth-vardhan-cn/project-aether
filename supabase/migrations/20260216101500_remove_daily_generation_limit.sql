-- =============================================
-- MIGRATION: Remove daily generation limits
-- - Keeps quota monthly-only for every plan tier
-- - Free tier remains 1 generation per month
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
      daily_limit := null;
  end case;

  return next;
end;
$$;

-- Daily rows are no longer used once quotas are monthly-only.
delete from public.generation_usage
where period_type = 'day';
