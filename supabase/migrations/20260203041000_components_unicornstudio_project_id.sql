-- =============================================
-- MIGRATION: Background components optimization
-- Adds derived UnicornStudio project id to avoid N+1 downloads
-- =============================================

alter table public.components_library
  add column if not exists unicornstudio_project_id text;

create index if not exists idx_components_library_unicornstudio_project_id
  on public.components_library(unicornstudio_project_id);

