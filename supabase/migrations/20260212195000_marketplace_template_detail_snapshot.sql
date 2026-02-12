alter table if exists public.marketplace_templates
  add column if not exists detail_snapshot jsonb not null default '{}'::jsonb;
