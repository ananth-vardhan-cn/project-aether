-- =============================================
-- MIGRATION: Generation response cache
-- - Stores exact-match generation outputs for fast reuse
-- - Supports hit counters and TTL expiration
-- =============================================

create table if not exists public.generation_cache (
  cache_key text primary key,
  user_id uuid not null references public.profiles(id) on delete cascade,
  task_type text not null default 'app_generation' check (task_type in ('app_generation')),
  provider text not null check (provider in ('gemini', 'anthropic', 'openai')),
  model_id text not null,
  response_payload jsonb not null,
  token_count integer not null default 0 check (token_count >= 0),
  hit_count integer not null default 0 check (hit_count >= 0),
  last_hit_at timestamptz,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_generation_cache_user_expires
  on public.generation_cache (user_id, expires_at desc);

create index if not exists idx_generation_cache_expires
  on public.generation_cache (expires_at);

drop trigger if exists update_generation_cache_updated_at on public.generation_cache;
create trigger update_generation_cache_updated_at
  before update on public.generation_cache
  for each row execute function public.update_updated_at_column();

alter table public.generation_cache enable row level security;

drop policy if exists "Users can view own generation cache" on public.generation_cache;
create policy "Users can view own generation cache"
  on public.generation_cache for select
  using (auth.uid() = user_id);
