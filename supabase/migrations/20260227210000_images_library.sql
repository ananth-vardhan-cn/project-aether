-- =============================================
-- MIGRATION: Admin-only Images Library
-- - Stores uploaded images in Supabase Storage (private bucket)
-- - Stores metadata in Postgres
-- - RLS enabled with no policies (service-role only)
-- =============================================

-- Storage bucket (private)
insert into storage.buckets (id, name, public)
values ('image-library', 'image-library', false)
on conflict (id) do nothing;

create table if not exists public.image_library_assets (
  id uuid default gen_random_uuid() primary key,
  created_by uuid references public.profiles(id) on delete set null,

  title text not null,
  description text,
  tags text[] default '{}'::text[],

  ratio text,
  width integer,
  height integer,

  original_filename text,
  mime_type text,
  bytes bigint,

  -- Storage object path in bucket: image-library
  storage_path text not null,

  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

create index if not exists idx_image_library_assets_created_at
  on public.image_library_assets(created_at desc);
create index if not exists idx_image_library_assets_created_by
  on public.image_library_assets(created_by);

alter table public.image_library_assets enable row level security;

drop trigger if exists update_image_library_assets_updated_at on public.image_library_assets;
create trigger update_image_library_assets_updated_at
  before update on public.image_library_assets
  for each row execute function public.update_updated_at_column();

