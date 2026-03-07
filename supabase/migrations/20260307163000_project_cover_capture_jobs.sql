-- =============================================
-- MIGRATION: Async project cover capture jobs
-- - Durable screenshot jobs for project cover generation
-- - Designed for Cloud Run/Playwright workers with idempotent starts
-- =============================================

create table if not exists public.project_cover_capture_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  page_slug text not null default 'home',
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed', 'cancelled')),
  source_signature text not null,
  request_payload jsonb not null default '{}'::jsonb,
  result_payload jsonb,
  thumbnail_path text,
  original_image_path text,
  error_message text,
  retry_count integer not null default 0 check (retry_count >= 0),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_cover_capture_jobs_signature_length
    check (char_length(source_signature) >= 8 and char_length(source_signature) <= 160)
);

create index if not exists idx_project_cover_capture_jobs_user_created
  on public.project_cover_capture_jobs (user_id, created_at desc);

create index if not exists idx_project_cover_capture_jobs_project_created
  on public.project_cover_capture_jobs (project_id, created_at desc);

create index if not exists idx_project_cover_capture_jobs_status_created
  on public.project_cover_capture_jobs (status, created_at desc);

create index if not exists idx_project_cover_capture_jobs_project_page_signature
  on public.project_cover_capture_jobs (project_id, page_slug, source_signature, created_at desc);

drop trigger if exists normalize_project_cover_capture_jobs_page_slug on public.project_cover_capture_jobs;
create or replace function public.normalize_project_cover_capture_job_page_slug()
returns trigger
language plpgsql
as $$
begin
  new.page_slug := coalesce(public.normalize_slug_text(new.page_slug), 'home');
  return new;
end;
$$;

create trigger normalize_project_cover_capture_jobs_page_slug
  before insert or update on public.project_cover_capture_jobs
  for each row execute function public.normalize_project_cover_capture_job_page_slug();

drop trigger if exists update_project_cover_capture_jobs_updated_at on public.project_cover_capture_jobs;
create trigger update_project_cover_capture_jobs_updated_at
  before update on public.project_cover_capture_jobs
  for each row execute function public.update_updated_at_column();

alter table public.project_cover_capture_jobs enable row level security;

drop policy if exists "Users can view own project cover capture jobs" on public.project_cover_capture_jobs;
create policy "Users can view own project cover capture jobs"
  on public.project_cover_capture_jobs for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own project cover capture jobs" on public.project_cover_capture_jobs;
create policy "Users can insert own project cover capture jobs"
  on public.project_cover_capture_jobs for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own project cover capture jobs" on public.project_cover_capture_jobs;
create policy "Users can update own project cover capture jobs"
  on public.project_cover_capture_jobs for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "Users can delete own project cover capture jobs" on public.project_cover_capture_jobs;
create policy "Users can delete own project cover capture jobs"
  on public.project_cover_capture_jobs for delete
  using (auth.uid() = user_id);

create or replace function public.start_project_cover_capture_job(
  p_user_id uuid,
  p_project_id uuid,
  p_page_slug text,
  p_source_signature text,
  p_request_payload jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  caller_id uuid := auth.uid();
  normalized_page_slug text := coalesce(public.normalize_slug_text(p_page_slug), 'home');
  normalized_signature text := trim(coalesce(p_source_signature, ''));
  normalized_payload jsonb := coalesce(p_request_payload, '{}'::jsonb);
  owner_id uuid;
  existing_job public.project_cover_capture_jobs;
  job_row public.project_cover_capture_jobs;
begin
  if p_user_id is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_REQUEST', 'message', 'user_id is required.');
  end if;

  if p_project_id is null then
    return jsonb_build_object('ok', false, 'code', 'BAD_REQUEST', 'message', 'project_id is required.');
  end if;

  if normalized_signature = '' then
    return jsonb_build_object('ok', false, 'code', 'BAD_REQUEST', 'message', 'source_signature is required.');
  end if;

  if caller_id is not null and caller_id <> p_user_id then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Unauthorized.');
  end if;

  select p.user_id
  into owner_id
  from public.projects p
  where p.id = p_project_id;

  if not found or owner_id is null then
    return jsonb_build_object('ok', false, 'code', 'NOT_FOUND', 'message', 'Project not found.');
  end if;

  if owner_id <> p_user_id then
    return jsonb_build_object('ok', false, 'code', 'UNAUTHORIZED', 'message', 'Unauthorized.');
  end if;

  perform pg_advisory_xact_lock(hashtext(p_project_id::text || ':' || normalized_page_slug));

  select *
  into existing_job
  from public.project_cover_capture_jobs
  where project_id = p_project_id
    and user_id = p_user_id
    and page_slug = normalized_page_slug
    and source_signature = normalized_signature
    and status in ('pending', 'running', 'completed')
  order by
    case status
      when 'completed' then 0
      when 'running' then 1
      else 2
    end,
    created_at desc
  limit 1;

  if found then
    return jsonb_build_object(
      'ok', true,
      'deduped', true,
      'job', to_jsonb(existing_job)
    );
  end if;

  insert into public.project_cover_capture_jobs (
    user_id,
    project_id,
    page_slug,
    status,
    source_signature,
    request_payload,
    retry_count,
    error_message,
    started_at,
    completed_at
  ) values (
    p_user_id,
    p_project_id,
    normalized_page_slug,
    'pending',
    normalized_signature,
    normalized_payload,
    0,
    null,
    null,
    null
  )
  returning * into job_row;

  return jsonb_build_object(
    'ok', true,
    'deduped', false,
    'job', to_jsonb(job_row)
  );
end;
$$;

revoke all on function public.start_project_cover_capture_job(uuid, uuid, text, text, jsonb) from public;
grant execute on function public.start_project_cover_capture_job(uuid, uuid, text, text, jsonb) to authenticated;
grant execute on function public.start_project_cover_capture_job(uuid, uuid, text, text, jsonb) to service_role;
