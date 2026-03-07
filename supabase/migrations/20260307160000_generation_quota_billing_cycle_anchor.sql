-- =============================================
-- MIGRATION: Align generation quota resets to subscription billing anchors
-- - Store current billing period start on profiles
-- - Bucket paid-plan usage by subscription anniversary day instead of UTC month start
-- - Preserve current in-flight usage during the transition
-- =============================================

alter table public.profiles
  add column if not exists billing_current_period_start timestamptz;

update public.profiles
set billing_current_period_start = case
  when billing_current_period_end is null then billing_current_period_start
  when billing_current_period_end > now() + interval '45 days' then billing_current_period_end - interval '1 year'
  else billing_current_period_end - interval '1 month'
end
where billing_current_period_start is null
  and billing_current_period_end is not null;

create or replace function public.resolve_generation_usage_period_start(
  p_subscription_tier text,
  p_subscription_status text,
  p_billing_current_period_start timestamptz,
  p_billing_current_period_end timestamptz,
  p_now timestamptz default now()
)
returns date
language plpgsql
stable
as $$
declare
  plan_tier text;
  monthly_limit integer;
  daily_limit integer;
  now_utc timestamp without time zone := timezone('utc', p_now);
  anchor_utc timestamp without time zone;
  end_utc timestamp without time zone;
  anchor_day integer;
  anchor_time time without time zone;
  candidate_month_start date;
  candidate_date date;
  candidate_ts timestamp without time zone;
  prev_month_start date;
  days_in_candidate_month integer;
begin
  select q.plan_tier, q.monthly_limit, q.daily_limit
  into plan_tier, monthly_limit, daily_limit
  from public.resolve_generation_quota(p_subscription_tier, p_subscription_status) as q;

  if plan_tier = 'free' then
    return date_trunc('month', now_utc)::date;
  end if;

  if p_billing_current_period_start is not null then
    anchor_utc := timezone('utc', p_billing_current_period_start);
  end if;

  if p_billing_current_period_end is not null then
    end_utc := timezone('utc', p_billing_current_period_end);
  end if;

  if anchor_utc is null and end_utc is not null then
    if end_utc > now_utc + interval '45 days' then
      anchor_utc := timezone('utc', p_billing_current_period_end - interval '1 year');
    else
      anchor_utc := timezone('utc', p_billing_current_period_end - interval '1 month');
    end if;
  end if;

  if anchor_utc is null then
    return date_trunc('month', now_utc)::date;
  end if;

  anchor_day := extract(day from anchor_utc)::integer;
  anchor_time := anchor_utc::time;
  candidate_month_start := date_trunc('month', now_utc)::date;
  days_in_candidate_month := extract(day from ((candidate_month_start + interval '1 month - 1 day')::date))::integer;
  candidate_date := make_date(
    extract(year from candidate_month_start)::integer,
    extract(month from candidate_month_start)::integer,
    least(anchor_day, days_in_candidate_month)
  );
  candidate_ts := candidate_date::timestamp + anchor_time;

  if now_utc < candidate_ts then
    prev_month_start := date_trunc('month', now_utc - interval '1 month')::date;
    days_in_candidate_month := extract(day from ((prev_month_start + interval '1 month - 1 day')::date))::integer;
    candidate_date := make_date(
      extract(year from prev_month_start)::integer,
      extract(month from prev_month_start)::integer,
      least(anchor_day, days_in_candidate_month)
    );
  end if;

  return candidate_date;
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
  billing_current_period_start timestamptz;
  billing_current_period_end timestamptz;
  plan_tier text := 'free';
  monthly_limit integer := 2;
  monthly_used integer := 0;
  usage_period_start date := date_trunc('month', now() at time zone 'utc')::date;
begin
  if p_user_id is null then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'unauthenticated'
    );
  end if;

  select
    lower(coalesce(p.subscription_tier, 'free')),
    lower(coalesce(p.subscription_status, 'inactive')),
    p.billing_current_period_start,
    p.billing_current_period_end
  into subscription_tier, subscription_status, billing_current_period_start, billing_current_period_end
  from public.profiles p
  where p.id = p_user_id;

  subscription_tier := coalesce(subscription_tier, 'free');
  subscription_status := coalesce(subscription_status, 'inactive');

  select q.plan_tier, q.monthly_limit
  into plan_tier, monthly_limit
  from public.resolve_generation_quota(subscription_tier, subscription_status) as q;

  usage_period_start := public.resolve_generation_usage_period_start(
    subscription_tier,
    subscription_status,
    billing_current_period_start,
    billing_current_period_end
  );

  select gu.usage_count
  into monthly_used
  from public.generation_usage gu
  where gu.user_id = p_user_id
    and gu.period_type = 'month'
    and gu.period_start = usage_period_start;
  monthly_used := coalesce(monthly_used, 0);

  return jsonb_build_object(
    'allowed', true,
    'subscription_tier', subscription_tier,
    'subscription_status', subscription_status,
    'plan_tier', plan_tier,
    'monthly_limit', monthly_limit,
    'monthly_used', monthly_used,
    'monthly_remaining', greatest(monthly_limit - monthly_used, 0),
    'period_start', usage_period_start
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
  billing_current_period_start timestamptz;
  billing_current_period_end timestamptz;
  plan_tier text := 'free';
  monthly_limit integer := 2;
  monthly_used integer := 0;
  usage_period_start date := date_trunc('month', now() at time zone 'utc')::date;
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
    lower(coalesce(p.subscription_status, 'inactive')),
    p.billing_current_period_start,
    p.billing_current_period_end
  into subscription_tier, subscription_status, billing_current_period_start, billing_current_period_end
  from public.profiles p
  where p.id = p_user_id;

  subscription_tier := coalesce(subscription_tier, 'free');
  subscription_status := coalesce(subscription_status, 'inactive');

  select q.plan_tier, q.monthly_limit
  into plan_tier, monthly_limit
  from public.resolve_generation_quota(subscription_tier, subscription_status) as q;

  usage_period_start := public.resolve_generation_usage_period_start(
    subscription_tier,
    subscription_status,
    billing_current_period_start,
    billing_current_period_end
  );

  select gu.usage_count
  into monthly_used
  from public.generation_usage gu
  where gu.user_id = p_user_id
    and gu.period_type = 'month'
    and gu.period_start = usage_period_start;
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
      'monthly_remaining', 0,
      'period_start', usage_period_start
    );
  end if;

  insert into public.generation_usage (user_id, period_type, period_start, usage_count, created_at, updated_at)
  values (p_user_id, 'month', usage_period_start, 1, now(), now())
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
    'monthly_remaining', greatest(monthly_limit - monthly_used, 0),
    'period_start', usage_period_start
  );
end;
$$;

with paid_cycles as (
  select
    p.id as user_id,
    public.resolve_generation_usage_period_start(
      lower(coalesce(p.subscription_tier, 'free')),
      lower(coalesce(p.subscription_status, 'inactive')),
      p.billing_current_period_start,
      p.billing_current_period_end
    ) as usage_period_start
  from public.profiles p
  where lower(coalesce(p.subscription_status, 'inactive')) = 'active'
    and lower(coalesce(p.subscription_tier, 'free')) in ('pro', 'plus', 'ultra', 'elite', 'max')
),
calendar_month_usage as (
  select gu.user_id, gu.usage_count
  from public.generation_usage gu
  where gu.period_type = 'month'
    and gu.period_start = date_trunc('month', now() at time zone 'utc')::date
)
insert into public.generation_usage (user_id, period_type, period_start, usage_count, created_at, updated_at)
select
  pc.user_id,
  'month',
  pc.usage_period_start,
  cmu.usage_count,
  now(),
  now()
from paid_cycles pc
join calendar_month_usage cmu on cmu.user_id = pc.user_id
where pc.usage_period_start is not null
  and pc.usage_period_start <> date_trunc('month', now() at time zone 'utc')::date
  and cmu.usage_count > 0
on conflict (user_id, period_type, period_start)
do update set
  usage_count = greatest(public.generation_usage.usage_count, excluded.usage_count),
  updated_at = now();

revoke update (billing_current_period_start) on public.profiles from authenticated;
revoke update (billing_current_period_start) on public.profiles from anon;

revoke all on function public.resolve_generation_usage_period_start(text, text, timestamptz, timestamptz, timestamptz) from public;
revoke all on function public.get_generation_quota_status(uuid) from public;
revoke all on function public.consume_generation_credit(uuid) from public;

grant execute on function public.resolve_generation_usage_period_start(text, text, timestamptz, timestamptz, timestamptz) to service_role;
grant execute on function public.get_generation_quota_status(uuid) to service_role;
grant execute on function public.consume_generation_credit(uuid) to service_role;
