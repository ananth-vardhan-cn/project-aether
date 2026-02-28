-- =============================================
-- MIGRATION: Trigram search indexes
-- Purpose:
-- - Keep marketplace/components search fast as tables grow
-- - Index-only change; no behavior changes
-- =============================================

create extension if not exists pg_trgm with schema extensions;

-- Marketplace templates search (q=...): name/description/author substring matches.
create index if not exists idx_marketplace_templates_public_name_trgm
  on public.marketplace_templates
  using gin (name extensions.gin_trgm_ops)
  where is_public = true;

create index if not exists idx_marketplace_templates_public_description_trgm
  on public.marketplace_templates
  using gin (description extensions.gin_trgm_ops)
  where is_public = true;

create index if not exists idx_marketplace_templates_public_author_trgm
  on public.marketplace_templates
  using gin (author extensions.gin_trgm_ops)
  where is_public = true;

-- Components search (q=...): title/description substring matches.
create index if not exists idx_components_library_public_title_trgm
  on public.components_library
  using gin (title extensions.gin_trgm_ops)
  where is_public = true;

create index if not exists idx_components_library_public_description_trgm
  on public.components_library
  using gin (description extensions.gin_trgm_ops)
  where is_public = true;
