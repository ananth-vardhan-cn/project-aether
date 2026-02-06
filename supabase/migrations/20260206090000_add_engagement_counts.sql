-- Add engagement counters for sorting and lightweight analytics.

alter table public.components_library
  add column if not exists views_count bigint not null default 0,
  add column if not exists downloads_count bigint not null default 0;

create index if not exists idx_components_library_views_count
  on public.components_library (views_count desc);
create index if not exists idx_components_library_downloads_count
  on public.components_library (downloads_count desc);
create index if not exists idx_components_library_created_at
  on public.components_library (created_at desc);

alter table public.marketplace_templates
  add column if not exists views_count bigint not null default 0,
  add column if not exists downloads_count bigint not null default 0;

create index if not exists idx_marketplace_templates_views_count
  on public.marketplace_templates (views_count desc);
create index if not exists idx_marketplace_templates_downloads_count
  on public.marketplace_templates (downloads_count desc);
create index if not exists idx_marketplace_templates_created_at
  on public.marketplace_templates (created_at desc);

-- Atomic increments (Aura-style), called from server routes.
create or replace function public.increment_component_views(p_slug text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count bigint;
begin
  update public.components_library
    set views_count = views_count + 1
    where slug = p_slug
    returning views_count into next_count;
  return coalesce(next_count, 0);
end;
$$;

create or replace function public.increment_component_downloads(p_slug text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count bigint;
begin
  update public.components_library
    set downloads_count = downloads_count + 1
    where slug = p_slug
    returning downloads_count into next_count;
  return coalesce(next_count, 0);
end;
$$;

create or replace function public.increment_marketplace_template_views(p_slug text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count bigint;
begin
  update public.marketplace_templates
    set views_count = views_count + 1
    where slug = p_slug
    returning views_count into next_count;
  return coalesce(next_count, 0);
end;
$$;

create or replace function public.increment_marketplace_template_downloads(p_slug text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  next_count bigint;
begin
  update public.marketplace_templates
    set downloads_count = downloads_count + 1
    where slug = p_slug
    returning downloads_count into next_count;
  return coalesce(next_count, 0);
end;
$$;

revoke all on function public.increment_component_views(text) from public;
revoke all on function public.increment_component_downloads(text) from public;
revoke all on function public.increment_marketplace_template_views(text) from public;
revoke all on function public.increment_marketplace_template_downloads(text) from public;

grant execute on function public.increment_component_views(text) to anon, authenticated;
grant execute on function public.increment_component_downloads(text) to anon, authenticated;
grant execute on function public.increment_marketplace_template_views(text) to anon, authenticated;
grant execute on function public.increment_marketplace_template_downloads(text) to anon, authenticated;

