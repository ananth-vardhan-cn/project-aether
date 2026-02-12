-- =============================================
-- MIGRATION: Backfill project_pages from projects.files
-- - Migrates legacy HTML files[] entries into project_pages
-- - Keeps existing project_pages rows intact
-- - Caps imported pages to 100 per project
-- - Ensures one fallback "home" page per project
-- =============================================

with legacy_html_files as (
  select
    p.id as project_id,
    f.ordinality::integer as file_position,
    coalesce(f.value->>'name', '') as file_name,
    coalesce(f.value->>'content', '') as file_content
  from public.projects p
  cross join lateral jsonb_array_elements(
    case
      when jsonb_typeof(p.files) = 'array' then p.files
      else '[]'::jsonb
    end
  ) with ordinality as f(value, ordinality)
),
normalized_files as (
  select
    project_id,
    file_position,
    file_name,
    file_content,
    case
      when lower(trim(file_name)) in ('index.html', 'index.htm') then 'home'
      else coalesce(
        public.normalize_slug_text(
          regexp_replace(lower(trim(file_name)), '\.(html|htm)$', '', 'g')
        ),
        'home'
      )
    end as page_slug
  from legacy_html_files
  where lower(trim(file_name)) ~ '\.(html|htm)$'
),
deduped_files as (
  select
    project_id,
    page_slug,
    min(file_position) as first_position,
    (array_agg(file_name order by file_position))[1] as first_file_name,
    (array_agg(file_content order by file_position))[1] as first_file_content
  from normalized_files
  group by project_id, page_slug
),
ordered_pages as (
  select
    project_id,
    page_slug,
    first_file_name,
    first_file_content,
    row_number() over (
      partition by project_id
      order by first_position asc, page_slug asc
    ) as page_rank
  from deduped_files
),
rows_to_insert as (
  select
    project_id,
    case
      when page_slug = 'home' then 'Home'
      else initcap(replace(replace(replace(page_slug, '-', ' '), '_', ' '), '/', ' '))
    end as name,
    page_slug,
    first_file_content as code,
    (page_rank - 1) as sort_order
  from ordered_pages
  where page_rank <= 100
)
insert into public.project_pages (
  project_id,
  name,
  page_slug,
  code,
  sort_order,
  is_dynamic_page
)
select
  r.project_id,
  r.name,
  r.page_slug,
  r.code,
  r.sort_order,
  false
from rows_to_insert r
where not exists (
  select 1
  from public.project_pages pp
  where pp.project_id = r.project_id
    and pp.page_slug = r.page_slug
)
on conflict (project_id, page_slug) do nothing;

-- Fallback: if a project still has no project_pages row, seed "home" from preview_code.
insert into public.project_pages (
  project_id,
  name,
  page_slug,
  code,
  sort_order,
  is_dynamic_page
)
select
  p.id as project_id,
  'Home' as name,
  'home' as page_slug,
  coalesce(p.preview_code, '') as code,
  0 as sort_order,
  false as is_dynamic_page
from public.projects p
where not exists (
  select 1
  from public.project_pages pp
  where pp.project_id = p.id
)
on conflict (project_id, page_slug) do nothing;
