-- =============================================
-- MIGRATION: Marketplace template media derivatives
-- - Store original paths separately from optimized card thumbs.
-- =============================================

alter table if exists public.marketplace_templates
  add column if not exists cover_original_path text,
  add column if not exists screenshot_original_paths text[];

-- Prevent authenticated/anon roles from mutating trusted storage metadata directly.
revoke update (cover_original_path, screenshot_original_paths)
  on public.marketplace_templates
  from authenticated;
revoke update (cover_original_path, screenshot_original_paths)
  on public.marketplace_templates
  from anon;

