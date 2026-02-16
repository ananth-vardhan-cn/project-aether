-- =============================================
-- MIGRATION: Scalability query indexes
-- Purpose:
-- - Speed up high-frequency list/read paths under load
-- - Improve RLS invite policy lookups
-- - Keep behavior unchanged (index-only hardening)
-- =============================================

-- Projects: user-scoped dashboard reads sorted by recency.
create index if not exists idx_projects_user_updated_desc
  on public.projects(user_id, updated_at desc);

-- CMS collections: per-project listings sorted by recency / created time.
create index if not exists idx_cms_collections_project_updated_desc
  on public.cms_collections(project_id, updated_at desc);

create index if not exists idx_cms_collections_project_created_desc
  on public.cms_collections(project_id, created_at desc);

-- CMS invites: project-scoped lists and invite-based policy checks.
create index if not exists idx_cms_invites_project_created_desc
  on public.cms_invites(project_id, created_at desc);

create index if not exists idx_cms_invites_project_status_email
  on public.cms_invites(project_id, status, lower(email));

-- CMS items: dynamic-page and collection reads (published + recency, and created ordering).
create index if not exists idx_cms_items_collection_updated_desc
  on public.cms_items(collection_id, updated_at desc);

create index if not exists idx_cms_items_collection_created_asc
  on public.cms_items(collection_id, created_at asc);

create index if not exists idx_cms_items_collection_published_updated_desc
  on public.cms_items(collection_id, is_published, updated_at desc);

-- Project pages: template remix/publish reads by project + stable ordering.
create index if not exists idx_project_pages_project_sort_created
  on public.project_pages(project_id, sort_order, created_at asc);

-- Marketplace listings: public feeds, creator pages, and studio publish lookups.
create index if not exists idx_marketplace_templates_public_updated_desc
  on public.marketplace_templates(updated_at desc)
  where is_public = true;

create index if not exists idx_marketplace_templates_public_views_updated_desc
  on public.marketplace_templates(views_count desc, updated_at desc)
  where is_public = true;

create index if not exists idx_marketplace_templates_public_downloads_updated_desc
  on public.marketplace_templates(downloads_count desc, updated_at desc)
  where is_public = true;

create index if not exists idx_marketplace_templates_creator_public_updated_desc
  on public.marketplace_templates(created_by, updated_at desc)
  where is_public = true;

create index if not exists idx_marketplace_templates_creator_private_updated_desc
  on public.marketplace_templates(created_by, updated_at desc)
  where is_private = true;

create index if not exists idx_marketplace_templates_owner_source_updated_desc
  on public.marketplace_templates(created_by, source_project_id, updated_at desc);

-- Components listings: public feeds, creator pages, and background preset browser.
create index if not exists idx_components_library_public_updated_desc
  on public.components_library(updated_at desc)
  where is_public = true;

create index if not exists idx_components_library_public_views_updated_desc
  on public.components_library(views_count desc, updated_at desc)
  where is_public = true;

create index if not exists idx_components_library_public_downloads_updated_desc
  on public.components_library(downloads_count desc, updated_at desc)
  where is_public = true;

create index if not exists idx_components_library_creator_public_updated_desc
  on public.components_library(created_by, updated_at desc)
  where is_public = true;

create index if not exists idx_components_library_category_public_updated_desc
  on public.components_library(category, updated_at desc)
  where is_public = true;

create index if not exists idx_components_library_bg_us_public_updated_desc
  on public.components_library(updated_at desc)
  where is_public = true
    and category = 'background'
    and unicornstudio_project_id is not null;
