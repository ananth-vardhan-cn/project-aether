-- =============================================
-- MIGRATION: Component background video asset metadata
-- - Stores uploaded background videos/posters alongside components
-- - Preserves existing UnicornStudio background presets
-- - Hardens trusted storage-path metadata against client-side updates
-- =============================================

alter table if exists public.components_library
  add column if not exists background_kind text,
  add column if not exists background_video_path text,
  add column if not exists background_poster_path text,
  add column if not exists background_video_mime_type text,
  add column if not exists background_video_file_name text;

update public.components_library
set background_kind = 'unicornstudio'
where category = 'background'
  and unicornstudio_project_id is not null
  and coalesce(background_kind, '') = '';

create index if not exists idx_components_library_bg_video_public_updated_desc
  on public.components_library(updated_at desc)
  where is_public = true
    and category = 'background'
    and background_video_path is not null;

revoke update (
  created_by,
  slug,
  code_path,
  thumbnail_path,
  background_video_path,
  background_poster_path
)
  on public.components_library
  from authenticated;

revoke update (
  created_by,
  slug,
  code_path,
  thumbnail_path,
  background_video_path,
  background_poster_path
)
  on public.components_library
  from anon;
