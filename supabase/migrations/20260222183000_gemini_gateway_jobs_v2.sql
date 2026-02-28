-- =============================================
-- MIGRATION: Gemini gateway v2 job table
-- - Dedicated job table for the Gemini-only gateway (v2)
-- - Includes lease + heartbeat fields for safe retries and scalability
-- =============================================

create table if not exists public.gemini_generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed', 'cancelled')),
  model_id text not null default '',
  request_payload jsonb not null default '{}'::jsonb,
  result_payload jsonb,
  error_message text,
  retry_count integer not null default 0 check (retry_count >= 0),
  credit_consumed boolean not null default false,
  started_at timestamptz,
  completed_at timestamptz,
  heartbeat_at timestamptz,
  lease_owner text,
  lease_expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_gemini_generation_jobs_user_created
  on public.gemini_generation_jobs (user_id, created_at desc);

create index if not exists idx_gemini_generation_jobs_status_created
  on public.gemini_generation_jobs (status, created_at desc);

create index if not exists idx_gemini_generation_jobs_status_lease
  on public.gemini_generation_jobs (status, lease_expires_at);

drop trigger if exists update_gemini_generation_jobs_updated_at on public.gemini_generation_jobs;
create trigger update_gemini_generation_jobs_updated_at
  before update on public.gemini_generation_jobs
  for each row execute function public.update_updated_at_column();

alter table public.gemini_generation_jobs enable row level security;

drop policy if exists "Users can view own gemini generation jobs" on public.gemini_generation_jobs;
create policy "Users can view own gemini generation jobs"
  on public.gemini_generation_jobs for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own gemini generation jobs" on public.gemini_generation_jobs;
create policy "Users can insert own gemini generation jobs"
  on public.gemini_generation_jobs for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own gemini generation jobs" on public.gemini_generation_jobs;
create policy "Users can update own gemini generation jobs"
  on public.gemini_generation_jobs for update
  using (auth.uid() = user_id);

drop policy if exists "Users can delete own gemini generation jobs" on public.gemini_generation_jobs;
create policy "Users can delete own gemini generation jobs"
  on public.gemini_generation_jobs for delete
  using (auth.uid() = user_id);

