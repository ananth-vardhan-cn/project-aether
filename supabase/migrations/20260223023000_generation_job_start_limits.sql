-- =============================================
-- MIGRATION: Generation job start limits
-- - Enforces per-user start rate limits (starts/minute)
-- - Enforces per-tier concurrent generation jobs (pending + running)
-- - Uses subscription_tier/subscription_status on profiles
-- =============================================

create index if not exists idx_generation_jobs_user_active
  on public.generation_jobs (user_id)
  where status in ('pending', 'running');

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
  if status <> 'active' or tier not in ('pro', 'max', 'ultra', 'elite') then
    tier := 'free';
  end if;

  plan_tier := tier;
  start_rate_per_minute := 10;

  case tier
    when 'pro' then max_concurrent := 2;
    when 'max' then max_concurrent := 3;
    when 'ultra' then max_concurrent := 4;
    when 'elite' then max_concurrent := 5;
    else max_concurrent := 1;
  end case;

  return next;
end;
$$;

create or replace function public.start_generation_job(
  p_user_id uuid,
  p_provider text,
  p_model_id text,
  p_request_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  subscription_tier text;
  subscription_status text;
  plan_tier text;
  max_concurrent integer;
  start_rate_per_minute integer;
  active_jobs integer;
  starts_last_minute integer;
  job_row public.generation_jobs;
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_REQUEST', 'message', 'user_id is required.');
  end if;

  -- Serialize checks per user to keep enforcement consistent under concurrency.
  perform pg_advisory_xact_lock(hashtext(p_user_id::text));

  select
    lower(coalesce(p.subscription_tier, 'free')),
    lower(coalesce(p.subscription_status, 'inactive'))
  into subscription_tier, subscription_status
  from public.profiles p
  where p.id = p_user_id;

  if not found then
    return jsonb_build_object('ok', false, 'code', 'BAD_REQUEST', 'message', 'Profile not found.');
  end if;

  select l.plan_tier, l.max_concurrent, l.start_rate_per_minute
  into plan_tier, max_concurrent, start_rate_per_minute
  from public.resolve_generation_job_limits(subscription_tier, subscription_status) as l;

  select count(*)
  into active_jobs
  from public.generation_jobs
  where user_id = p_user_id
    and status in ('pending', 'running');

  if active_jobs >= max_concurrent then
    return jsonb_build_object(
      'ok', false,
      'code', 'CONCURRENCY_LIMIT',
      'message', 'Too many concurrent generations. Please wait for an active job to finish.',
      'plan_tier', plan_tier,
      'max_concurrent', max_concurrent,
      'start_rate_per_minute', start_rate_per_minute,
      'active_jobs', active_jobs
    );
  end if;

  select count(*)
  into starts_last_minute
  from public.generation_jobs
  where user_id = p_user_id
    and created_at >= now() - interval '1 minute';

  if starts_last_minute >= start_rate_per_minute then
    return jsonb_build_object(
      'ok', false,
      'code', 'RATE_LIMITED',
      'message', 'Too many generations started. Please slow down and try again.',
      'plan_tier', plan_tier,
      'max_concurrent', max_concurrent,
      'start_rate_per_minute', start_rate_per_minute,
      'starts_last_minute', starts_last_minute
    );
  end if;

  insert into public.generation_jobs (
    user_id,
    status,
    provider,
    model_id,
    request_payload,
    started_at,
    completed_at,
    retry_count,
    error_message
  ) values (
    p_user_id,
    'pending',
    p_provider,
    coalesce(p_model_id, ''),
    coalesce(p_request_payload, '{}'::jsonb),
    null,
    null,
    0,
    null
  )
  returning * into job_row;

  return jsonb_build_object(
    'ok', true,
    'plan_tier', plan_tier,
    'max_concurrent', max_concurrent,
    'start_rate_per_minute', start_rate_per_minute,
    'job', to_jsonb(job_row)
  );
end;
$$;

revoke all on function public.resolve_generation_job_limits(text, text) from public;
revoke all on function public.start_generation_job(uuid, text, text, jsonb) from public;
grant execute on function public.resolve_generation_job_limits(text, text) to service_role;
grant execute on function public.start_generation_job(uuid, text, text, jsonb) to service_role;

