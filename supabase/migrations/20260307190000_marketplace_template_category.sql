alter table if exists public.marketplace_templates
  add column if not exists category text;

alter table if exists public.marketplace_templates
  alter column category set default 'other';

update public.marketplace_templates
set category = 'other'
where category is null;

alter table if exists public.marketplace_templates
  alter column category set not null;

create index if not exists idx_marketplace_templates_category
  on public.marketplace_templates(category);
