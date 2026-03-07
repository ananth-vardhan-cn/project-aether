alter table if exists public.marketplace_templates
  add column if not exists category text;

alter table if exists public.marketplace_templates
  alter column category set default 'other';

create index if not exists idx_marketplace_templates_category
  on public.marketplace_templates(category);
