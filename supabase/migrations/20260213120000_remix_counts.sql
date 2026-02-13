begin;

-- Template analytics: remixes
alter table if exists public.marketplace_templates
  add column if not exists remixes_count bigint not null default 0;

-- Seed remixes from existing download counter where no remix count exists yet.
update public.marketplace_templates
set remixes_count = coalesce(downloads_count, 0)
where coalesce(remixes_count, 0) = 0;

create index if not exists idx_marketplace_templates_remixes_count
  on public.marketplace_templates (remixes_count);

-- Component analytics: remixes
alter table if exists public.components_library
  add column if not exists remixes_count bigint not null default 0;

-- Seed remixes from existing download counter where no remix count exists yet.
update public.components_library
set remixes_count = coalesce(downloads_count, 0)
where coalesce(remixes_count, 0) = 0;

create index if not exists idx_components_library_remixes_count
  on public.components_library (remixes_count);

-- Atomic counters for server-side analytics.
create or replace function public.increment_marketplace_template_remixes(p_slug text)
returns bigint
language sql
as $$
  with updated as (
    update public.marketplace_templates
    set remixes_count = coalesce(remixes_count, 0) + 1
    where slug = p_slug and is_public = true
    returning remixes_count
  )
  select remixes_count from updated limit 1;
$$;

create or replace function public.increment_component_remixes(p_slug text)
returns bigint
language sql
as $$
  with updated as (
    update public.components_library
    set remixes_count = coalesce(remixes_count, 0) + 1
    where slug = p_slug and is_public = true
    returning remixes_count
  )
  select remixes_count from updated limit 1;
$$;

commit;
