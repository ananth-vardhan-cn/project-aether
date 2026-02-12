-- Aura-style publish metadata for Studio flow

alter table if exists public.projects
  add column if not exists publish_slug text,
  add column if not exists publish_custom_domain text,
  add column if not exists publish_settings jsonb not null default '{}'::jsonb;

create unique index if not exists idx_projects_publish_slug_unique
  on public.projects (lower(publish_slug))
  where publish_slug is not null;

alter table if exists public.marketplace_templates
  add column if not exists source_project_id uuid references public.projects(id) on delete set null,
  add column if not exists rich_description text,
  add column if not exists is_private boolean not null default false,
  add column if not exists include_watermark boolean not null default true,
  add column if not exists share_source_code boolean not null default true,
  add column if not exists publish_slug text,
  add column if not exists seo jsonb not null default '{}'::jsonb,
  add column if not exists seo_page_slug text,
  add column if not exists favicon_path text;

create index if not exists idx_marketplace_templates_source_project_id
  on public.marketplace_templates(source_project_id);
