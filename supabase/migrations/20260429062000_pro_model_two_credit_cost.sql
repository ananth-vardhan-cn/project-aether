-- =============================================
-- MIGRATION: Charge Gemini 3.1 Pro as 2 generation credits
-- - Gemini 3 Flash remains 1 credit
-- - Direct generation and queued generation jobs both use the model-aware debit
-- =============================================

create or replace function public.resolve_generation_credit_cost(p_model_id text)
returns integer
language sql
immutable
as $$
  select case
    when btrim(coalesce(p_model_id, '')) in ('gemini-3.1-pro-preview', 'gemini-3-pro-preview') then 2
    else 1
  end;
$$;

create or replace function public.consume_generation_credit_for_model(
  p_user_id uuid,
  p_model_id text
)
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
  monthly_limit integer := 1;
  monthly_used integer := 0;
  usage_period_start date := date_trunc('month', now() at time zone 'utc')::date;
  email_verified boolean := true;
  credit_cost integer := greatest(public.resolve_generation_credit_cost(p_model_id), 1);
begin
  if p_user_id is null then
    return jsonb_build_object('allowed', false, 'reason', 'unauthenticated', 'credit_cost', credit_cost);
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

  email_verified := case
    when plan_tier = 'free' then public.is_generation_email_verified(p_user_id)
    else true
  end;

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

  if plan_tier = 'free' and not email_verified then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'email_not_verified',
      'subscription_tier', subscription_tier,
      'subscription_status', subscription_status,
      'plan_tier', plan_tier,
      'email_verified', false,
      'monthly_limit', monthly_limit,
      'monthly_used', monthly_used,
      'monthly_remaining', 0,
      'credit_cost', credit_cost,
      'period_start', usage_period_start
    );
  end if;

  if monthly_used + credit_cost > monthly_limit then
    return jsonb_build_object(
      'allowed', false,
      'reason', 'monthly_limit_reached',
      'subscription_tier', subscription_tier,
      'subscription_status', subscription_status,
      'plan_tier', plan_tier,
      'email_verified', email_verified,
      'monthly_limit', monthly_limit,
      'monthly_used', monthly_used,
      'monthly_remaining', greatest(monthly_limit - monthly_used, 0),
      'credit_cost', credit_cost,
      'period_start', usage_period_start
    );
  end if;

  insert into public.generation_usage (user_id, period_type, period_start, usage_count, created_at, updated_at)
  values (p_user_id, 'month', usage_period_start, credit_cost, now(), now())
  on conflict (user_id, period_type, period_start)
  do update set
    usage_count = public.generation_usage.usage_count + credit_cost,
    updated_at = now();

  monthly_used := monthly_used + credit_cost;

  return jsonb_build_object(
    'allowed', true,
    'reason', 'ok',
    'subscription_tier', subscription_tier,
    'subscription_status', subscription_status,
    'plan_tier', plan_tier,
    'email_verified', email_verified,
    'monthly_limit', monthly_limit,
    'monthly_used', monthly_used,
    'monthly_remaining', greatest(monthly_limit - monthly_used, 0),
    'credit_cost', credit_cost,
    'period_start', usage_period_start
  );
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
  existing_job public.generation_jobs;
  job_row public.generation_jobs;
  normalized_provider text := lower(coalesce(p_provider, ''));
  normalized_model_id text := btrim(coalesce(p_model_id, ''));
  normalized_payload jsonb := coalesce(p_request_payload, '{}'::jsonb);
  now_ts timestamptz := now();
  quota jsonb;
  quota_reason text;
  quota_message text;
  email_verified boolean := true;
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_REQUEST', 'message', 'user_id is required.');
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_user_id::text, 0));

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

  email_verified := case
    when plan_tier = 'free' then public.is_generation_email_verified(p_user_id)
    else true
  end;

  if plan_tier = 'free' and not email_verified then
    return jsonb_build_object(
      'ok', false,
      'code', 'EMAIL_NOT_VERIFIED',
      'message', 'Verify your email to unlock free credits.',
      'plan_tier', plan_tier
    );
  end if;

  if normalized_provider <> 'gemini' then
    return jsonb_build_object(
      'ok', false,
      'code', 'BAD_REQUEST',
      'message', 'Only Gemini generations are supported right now.',
      'plan_tier', plan_tier
    );
  end if;

  if normalized_model_id = '' then
    return jsonb_build_object(
      'ok', false,
      'code', 'BAD_REQUEST',
      'message', 'modelId is required.',
      'plan_tier', plan_tier
    );
  end if;

  if plan_tier = 'free' then
    if normalized_model_id <> 'gemini-3-flash-preview' then
      return jsonb_build_object(
        'ok', false,
        'code', 'MODEL_NOT_ALLOWED',
        'message', 'This model is not available on the free plan.',
        'plan_tier', plan_tier
      );
    end if;
  else
    if normalized_model_id not in ('gemini-3-flash-preview', 'gemini-3.1-pro-preview') then
      return jsonb_build_object(
        'ok', false,
        'code', 'MODEL_NOT_ALLOWED',
        'message', 'Unsupported model id.',
        'plan_tier', plan_tier
      );
    end if;
  end if;

  update public.generation_jobs
    set status = 'failed',
        error_message = coalesce(error_message, 'Job cleared as stale (pending).'),
        completed_at = now_ts
  where user_id = p_user_id
    and status = 'pending'
    and created_at < now_ts - interval '2 minutes';

  update public.generation_jobs
    set status = 'failed',
        error_message = coalesce(error_message, 'Job cleared as stale (running).'),
        completed_at = now_ts
  where user_id = p_user_id
    and status = 'running'
    and (
      (started_at is null and created_at < now_ts - interval '5 minutes')
      or (started_at is not null and started_at < now_ts - interval '60 minutes')
    );

  select *
  into existing_job
  from public.generation_jobs
  where user_id = p_user_id
    and status in ('pending', 'running')
    and lower(provider) = normalized_provider
    and model_id = normalized_model_id
    and request_payload = normalized_payload
    and created_at >= now_ts - interval '30 seconds'
  order by created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'deduped', true,
      'plan_tier', plan_tier,
      'max_concurrent', max_concurrent,
      'start_rate_per_minute', start_rate_per_minute,
      'job', to_jsonb(existing_job)
    );
  end if;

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
    and created_at >= now_ts - interval '1 minute';

  if starts_last_minute >= start_rate_per_minute then
    return jsonb_build_object(
      'ok', false,
      'code', 'RATE_LIMITED',
      'message', 'Too many generations started too quickly. Please slow down and try again.',
      'plan_tier', plan_tier,
      'max_concurrent', max_concurrent,
      'start_rate_per_minute', start_rate_per_minute,
      'starts_last_minute', starts_last_minute
    );
  end if;

  quota := public.consume_generation_credit_for_model(p_user_id, normalized_model_id);
  if coalesce(quota->>'allowed', 'false') <> 'true' then
    quota_reason := coalesce(quota->>'reason', 'generation_quota_exceeded');
    quota_message := case
      when quota_reason = 'email_not_verified' then 'Verify your email to unlock free credits.'
      when quota_reason = 'monthly_limit_reached' then 'Monthly prompt limit reached.'
      when quota_reason = 'daily_limit_reached' then 'Daily prompt limit reached.'
      else 'Generation quota exceeded.'
    end;

    return jsonb_build_object(
      'ok', false,
      'code', case when quota_reason = 'email_not_verified' then 'EMAIL_NOT_VERIFIED' else 'GENERATION_QUOTA_EXCEEDED' end,
      'message', quota_message,
      'plan_tier', plan_tier,
      'quota', quota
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
    normalized_provider,
    normalized_model_id,
    normalized_payload,
    null,
    null,
    0,
    null
  )
  returning * into job_row;

  return jsonb_build_object(
    'ok', true,
    'deduped', false,
    'plan_tier', plan_tier,
    'max_concurrent', max_concurrent,
    'start_rate_per_minute', start_rate_per_minute,
    'quota', quota,
    'job', to_jsonb(job_row)
  );
end;
$$;

revoke all on function public.resolve_generation_credit_cost(text) from public;
revoke all on function public.consume_generation_credit_for_model(uuid, text) from public;
grant execute on function public.resolve_generation_credit_cost(text) to service_role;
grant execute on function public.consume_generation_credit_for_model(uuid, text) to service_role;
