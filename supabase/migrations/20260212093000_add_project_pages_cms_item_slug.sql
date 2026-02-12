-- Add explicit CMS item slug binding for dynamic project pages.
-- This enables deterministic item selection independent of page slug.

alter table if exists public.project_pages
  add column if not exists cms_item_slug text;

