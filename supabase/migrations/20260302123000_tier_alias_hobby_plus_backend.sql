-- =============================================
-- MIGRATION: Tier naming alignment (hobby/plus)
-- - Canonical paid tiers become: pro, plus, ultra, elite
-- - Legacy aliases are supported: max -> plus, hobby -> free
-- =============================================

update public.profiles
set subscription_tier = 'plus'
where lower(coalesce(subscription_tier, '')) = 'max';

update public.profiles
set subscription_tier = 'free'
where lower(coalesce(subscription_tier, '')) = 'hobby';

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
      monthly_limit := 120;
      daily_limit := null;
    when 'plus' then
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

create or replace function public.resolve_generation_job_limits(
  p_subscription_tier text,
  p_subscription_status text
)
returns table (
  plan_tier text,
  max_concurrent integer,
  start_rate_per_minute integer
)
language plpgsql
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
  start_rate_per_minute := 10;

  case tier
    when 'pro' then max_concurrent := 2;
    when 'plus' then max_concurrent := 3;
    when 'ultra' then max_concurrent := 4;
    when 'elite' then max_concurrent := 5;
    else max_concurrent := 1;
  end case;

  return next;
end;
$$;

create or replace function public.enforce_project_page_limit()
returns trigger
language plpgsql
as $$
declare
  page_limit integer := 2;
  page_count integer := 0;
  owner_subscription_tier text := 'free';
  owner_subscription_status text := 'inactive';
begin
  select
    lower(coalesce(pr.subscription_tier, 'free')),
    lower(coalesce(pr.subscription_status, 'inactive'))
  into owner_subscription_tier, owner_subscription_status
  from public.projects p
  left join public.profiles pr on pr.id = p.user_id
  where p.id = new.project_id;

  if owner_subscription_tier = 'hobby' then
    owner_subscription_tier := 'free';
  elsif owner_subscription_tier = 'max' then
    owner_subscription_tier := 'plus';
  end if;

  if owner_subscription_status = 'active'
     and owner_subscription_tier in ('pro', 'plus', 'ultra', 'elite') then
    page_limit := 100;
  end if;

  select count(*)
  into page_count
  from public.project_pages pp
  where pp.project_id = new.project_id;

  if page_count >= page_limit then
    raise exception 'Project page limit reached (%).', page_limit;
  end if;

  return new;
end;
$$;

revoke all on function public.resolve_generation_quota(text, text) from public;
revoke all on function public.resolve_generation_job_limits(text, text) from public;
grant execute on function public.resolve_generation_quota(text, text) to service_role;
grant execute on function public.resolve_generation_job_limits(text, text) to service_role;
