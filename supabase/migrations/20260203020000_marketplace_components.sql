-- =============================================
-- MIGRATION: Marketplace + Components (Supabase-backed)
-- Targets: Vercel/serverless scalability (no local FS)
-- =============================================

-- Storage buckets (create in DB so infra is reproducible)
insert into storage.buckets (id, name, public)
values ('marketplace', 'marketplace', true)
on conflict (id) do nothing;

insert into storage.buckets (id, name, public)
values ('components', 'components', true)
on conflict (id) do nothing;

-- Marketplace templates metadata + manifest
create table if not exists public.marketplace_templates (
  id uuid default gen_random_uuid() primary key,
  slug text not null unique,
  name text not null,
  description text,
  author text,

  created_by uuid references public.profiles(id) on delete set null,
  is_public boolean not null default true,

  file_count integer not null default 0,
  size_bytes bigint not null default 0,
  entry_path text,

  -- storage paths (bucket: marketplace)
  zip_path text,
  cover_path text,
  screenshot_paths text[] default '{}'::text[],

  -- manifest shape: { slug, entryPath, files: [{ path, size, extension, type }] }
  manifest jsonb not null default '{}'::jsonb,

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_marketplace_templates_updated_at
  on public.marketplace_templates(updated_at desc);
create index if not exists idx_marketplace_templates_created_by
  on public.marketplace_templates(created_by);

alter table public.marketplace_templates enable row level security;

drop policy if exists "Anyone can view public marketplace templates" on public.marketplace_templates;
create policy "Anyone can view public marketplace templates"
  on public.marketplace_templates for select
  using (is_public = true);

drop policy if exists "Users can create marketplace templates" on public.marketplace_templates;
create policy "Users can create marketplace templates"
  on public.marketplace_templates for insert
  with check (auth.uid() = created_by);

drop policy if exists "Users can update their marketplace templates" on public.marketplace_templates;
create policy "Users can update their marketplace templates"
  on public.marketplace_templates for update
  using (auth.uid() = created_by);

drop policy if exists "Users can delete their marketplace templates" on public.marketplace_templates;
create policy "Users can delete their marketplace templates"
  on public.marketplace_templates for delete
  using (auth.uid() = created_by);

drop trigger if exists update_marketplace_templates_updated_at on public.marketplace_templates;
create trigger update_marketplace_templates_updated_at
  before update on public.marketplace_templates
  for each row execute function public.update_updated_at_column();

-- Components library metadata
create table if not exists public.components_library (
  id uuid default gen_random_uuid() primary key,
  slug text not null unique,
  title text not null,
  description text,
  tags text[] default '{}'::text[],
  category text not null default 'other',
  premium boolean not null default false,
  background text,

  created_by uuid references public.profiles(id) on delete set null,
  is_public boolean not null default true,

  -- storage paths (bucket: components)
  code_path text not null,
  thumbnail_path text not null,

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_components_library_updated_at
  on public.components_library(updated_at desc);
create index if not exists idx_components_library_created_by
  on public.components_library(created_by);
create index if not exists idx_components_library_category
  on public.components_library(category);

alter table public.components_library enable row level security;

drop policy if exists "Anyone can view public components" on public.components_library;
create policy "Anyone can view public components"
  on public.components_library for select
  using (is_public = true);

drop policy if exists "Users can create components" on public.components_library;
create policy "Users can create components"
  on public.components_library for insert
  with check (auth.uid() = created_by);

drop policy if exists "Users can update their components" on public.components_library;
create policy "Users can update their components"
  on public.components_library for update
  using (auth.uid() = created_by);

drop policy if exists "Users can delete their components" on public.components_library;
create policy "Users can delete their components"
  on public.components_library for delete
  using (auth.uid() = created_by);

drop trigger if exists update_components_library_updated_at on public.components_library;
create trigger update_components_library_updated_at
  before update on public.components_library
  for each row execute function public.update_updated_at_column();

