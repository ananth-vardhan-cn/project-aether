-- Add project thumbnail support (stored in Supabase Storage).

alter table if exists public.projects
  add column if not exists thumbnail_path text;

