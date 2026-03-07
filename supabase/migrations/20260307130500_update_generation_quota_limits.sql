-- =============================================
-- MIGRATION: Align generation quotas with pricing refresh
-- - Pro: 100/month
-- - Plus: 220/month
-- - Ultra/Elite: 480/month
-- - Free remains 2/month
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
  if tier = 'hobby' then
    tier := 'free';
  elsif tier = 'max' then
    tier := 'plus';
  end if;

  if status <> 'active' or tier not in ('pro', 'plus', 'ultra', 'elite') then
    tier := 'free';
  end if;

  plan_tier := tier;
  case tier
    when 'pro' then
      monthly_limit := 100;
      daily_limit := null;
    when 'plus' then
      monthly_limit := 220;
      daily_limit := null;
    when 'ultra' then
      monthly_limit := 480;
      daily_limit := null;
    when 'elite' then
      monthly_limit := 480;
      daily_limit := null;
    else
      monthly_limit := 2;
      daily_limit := null;
  end case;

  return next;
end;
$$;

revoke all on function public.resolve_generation_quota(text, text) from public;
grant execute on function public.resolve_generation_quota(text, text) to service_role;
