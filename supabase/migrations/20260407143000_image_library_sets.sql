-- =============================================
-- MIGRATION: Grouped Image Library Sets
-- - Lets multiple uploaded image assets belong to one browsable image set
-- - Keeps existing images as singleton sets
-- =============================================

alter table public.image_library_assets
  add column if not exists set_id uuid,
  add column if not exists set_title text,
  add column if not exists set_description text,
  add column if not exists set_position integer not null default 0;

update public.image_library_assets
set
  set_id = coalesce(set_id, id),
  set_title = coalesce(set_title, title),
  set_description = coalesce(set_description, description),
  set_position = coalesce(set_position, 0)
where set_id is null
  or set_title is null
  or set_position is null;

alter table public.image_library_assets
  alter column set_id set not null,
  alter column set_id set default gen_random_uuid();

create index if not exists idx_image_library_assets_set_id
  on public.image_library_assets(set_id);

create index if not exists idx_image_library_assets_set_position
  on public.image_library_assets(set_id, set_position, created_at);

create or replace view public.image_library_sets as
with ranked_assets as (
  select
    assets.*,
    row_number() over (
      partition by assets.set_id
      order by assets.created_at asc, assets.set_position asc, assets.id asc
    ) as set_rank,
    min(assets.created_at) over (partition by assets.set_id) as set_created_at,
    max(assets.updated_at) over (partition by assets.set_id) as set_updated_at,
    count(*) over (partition by assets.set_id)::integer as set_variant_count
  from public.image_library_assets assets
)
select
  ranked_assets.set_id,
  coalesce(
    nullif(ranked_assets.set_title, ''),
    nullif(ranked_assets.title, ''),
    'image'
  ) as title,
  coalesce(
    nullif(ranked_assets.set_description, ''),
    nullif(ranked_assets.description, '')
  ) as description,
  coalesce(ranked_assets.tags, '{}'::text[]) as tags,
  ranked_assets.set_created_at as created_at,
  ranked_assets.set_updated_at as updated_at,
  ranked_assets.set_variant_count as variant_count
from ranked_assets
where ranked_assets.set_rank = 1;
