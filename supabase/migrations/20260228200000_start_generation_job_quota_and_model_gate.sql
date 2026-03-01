-- =============================================
-- MIGRATION: Enforce generation quota + Gemini-only models at job start
-- - Consumes monthly generation credits atomically when starting a job (non-deduped).
-- - Rejects non-Gemini providers and unknown model IDs server-side.
-- - Keeps idempotency + stale cleanup + concurrency/rate enforcement.
-- =============================================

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
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_REQUEST', 'message', 'user_id is required.');
  end if;

  -- Serialize checks per user to keep enforcement consistent under concurrency.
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

  -- Provider/model gating.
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

  -- Clear stale jobs for this user so they don't block new generations.
  update public.generation_jobs
    set status = 'failed',
        error_message = coalesce(error_message, 'Job cleared as stale (pending).'),
        completed_at = now_ts
  where user_id = p_user_id
    and status = 'pending'
    and created_at < now_ts - interval '2 minutes';

  -- Running jobs should usually complete well before an hour; treat very old running jobs as stale.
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

  -- Idempotency: if an identical job is already active, return it instead of creating a new one.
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
      'message', 'Too many generations started. Please slow down and try again.',
      'plan_tier', plan_tier,
      'max_concurrent', max_concurrent,
      'start_rate_per_minute', start_rate_per_minute,
      'starts_last_minute', starts_last_minute
    );
  end if;

  -- Consume quota only once we're sure the job will be created (not deduped and not blocked by limits).
  quota := public.consume_generation_credit(p_user_id);
  if coalesce(quota->>'allowed', 'false') <> 'true' then
    quota_reason := coalesce(quota->>'reason', 'generation_quota_exceeded');
    quota_message := case
      when quota_reason = 'monthly_limit_reached' then 'Monthly prompt limit reached.'
      when quota_reason = 'daily_limit_reached' then 'Daily prompt limit reached.'
      else 'Generation quota exceeded.'
    end;

    return jsonb_build_object(
      'ok', false,
      'code', 'GENERATION_QUOTA_EXCEEDED',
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
    'job', to_jsonb(job_row)
  );
end;
$$;
