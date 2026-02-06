begin;

-- Template analytics
alter table if exists public.marketplace_templates
  add column if not exists views_count bigint not null default 0,
  add column if not exists downloads_count bigint not null default 0;

create index if not exists idx_marketplace_templates_views_count
  on public.marketplace_templates (views_count);

create index if not exists idx_marketplace_templates_downloads_count
  on public.marketplace_templates (downloads_count);

-- Component analytics
alter table if exists public.components_library
  add column if not exists views_count bigint not null default 0,
  add column if not exists downloads_count bigint not null default 0;

create index if not exists idx_components_library_views_count
  on public.components_library (views_count);

create index if not exists idx_components_library_downloads_count
  on public.components_library (downloads_count);

-- Atomic counters for server-side analytics (called via service-role RPC).
create or replace function public.increment_marketplace_template_views(p_slug text)
returns bigint
language sql
as $$
  with updated as (
    update public.marketplace_templates
    set views_count = coalesce(views_count, 0) + 1
    where slug = p_slug and is_public = true
    returning views_count
  )
  select views_count from updated limit 1;
$$;

create or replace function public.increment_marketplace_template_downloads(p_slug text)
returns bigint
language sql
as $$
  with updated as (
    update public.marketplace_templates
    set downloads_count = coalesce(downloads_count, 0) + 1
    where slug = p_slug and is_public = true
    returning downloads_count
  )
  select downloads_count from updated limit 1;
$$;

create or replace function public.increment_component_views(p_slug text)
returns bigint
language sql
as $$
  with updated as (
    update public.components_library
    set views_count = coalesce(views_count, 0) + 1
    where slug = p_slug and is_public = true
    returning views_count
  )
  select views_count from updated limit 1;
$$;

create or replace function public.increment_component_downloads(p_slug text)
returns bigint
language sql
as $$
  with updated as (
    update public.components_library
    set downloads_count = coalesce(downloads_count, 0) + 1
    where slug = p_slug and is_public = true
    returning downloads_count
  )
  select downloads_count from updated limit 1;
$$;

commit;

