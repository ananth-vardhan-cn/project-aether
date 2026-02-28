-- =============================================
-- MIGRATION: Generation jobs orchestration table
-- - Adds durable job records for app generation lifecycle
-- - Designed for phased rollout; does not replace generation_sessions
-- =============================================

create table if not exists public.generation_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending', 'running', 'completed', 'failed', 'cancelled')),
  provider text check (provider in ('gemini', 'anthropic', 'openai')),
  model_id text not null default '',
  request_payload jsonb not null default '{}'::jsonb,
  result_payload jsonb,
  error_message text,
  retry_count integer not null default 0 check (retry_count >= 0),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_generation_jobs_user_created
  on public.generation_jobs (user_id, created_at desc);

create index if not exists idx_generation_jobs_status_created
  on public.generation_jobs (status, created_at desc);

drop trigger if exists update_generation_jobs_updated_at on public.generation_jobs;
create trigger update_generation_jobs_updated_at
  before update on public.generation_jobs
  for each row execute function public.update_updated_at_column();

alter table public.generation_jobs enable row level security;

drop policy if exists "Users can view own generation jobs" on public.generation_jobs;
create policy "Users can view own generation jobs"
  on public.generation_jobs for select
  using (auth.uid() = user_id);

drop policy if exists "Users can insert own generation jobs" on public.generation_jobs;
create policy "Users can insert own generation jobs"
  on public.generation_jobs for insert
  with check (auth.uid() = user_id);

drop policy if exists "Users can update own generation jobs" on public.generation_jobs;
create policy "Users can update own generation jobs"
  on public.generation_jobs for update
  using (auth.uid() = user_id);

drop policy if exists "Users can delete own generation jobs" on public.generation_jobs;
create policy "Users can delete own generation jobs"
  on public.generation_jobs for delete
  using (auth.uid() = user_id);
