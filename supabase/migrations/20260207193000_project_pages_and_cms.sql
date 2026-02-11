-- =============================================
-- MIGRATION: Aura-style pages + CMS foundation
-- - Adds normalized project pages table
-- - Adds CMS collections/fields/items/invites tables
-- - Adds RLS, slug normalization, default CMS fields
-- - Enforces per-project page limits (free=2, pro=100)
-- =============================================

-- Helpers
create or replace function public.normalize_slug_text(input text)
returns text
language plpgsql
immutable
as $$
declare
  value text;
begin
  value := lower(trim(coalesce(input, '')));
  value := regexp_replace(value, '\s+', '-', 'g');
  value := regexp_replace(value, '[^a-z0-9/_:\-]', '', 'g');
  value := regexp_replace(value, '-{2,}', '-', 'g');
  value := regexp_replace(value, '/{2,}', '/', 'g');
  value := trim(both '-' from value);
  return nullif(value, '');
end;
$$;

create or replace function public.normalize_field_key(input text)
returns text
language plpgsql
immutable
as $$
declare
  value text;
begin
  value := lower(trim(coalesce(input, '')));
  value := regexp_replace(value, '\s+', '_', 'g');
  value := regexp_replace(value, '[^a-z0-9_]', '', 'g');
  value := regexp_replace(value, '_{2,}', '_', 'g');
  value := trim(both '_' from value);
  return nullif(value, '');
end;
$$;

-- CMS collections
create table if not exists public.cms_collections (
  id uuid default gen_random_uuid() primary key,
  project_id uuid references public.projects(id) on delete cascade not null,
  name text not null,
  slug text not null,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(project_id, slug)
);

create index if not exists idx_cms_collections_project_id
  on public.cms_collections(project_id);

-- CMS field definitions
create table if not exists public.cms_fields (
  id uuid default gen_random_uuid() primary key,
  collection_id uuid references public.cms_collections(id) on delete cascade not null,
  name text not null,
  slug text not null,
  field_type text not null check (field_type in ('text','richtext','image','number','date','url','boolean','select','icon','link')),
  options jsonb not null default '{}'::jsonb,
  is_required boolean not null default false,
  sort_order integer not null default 0,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(collection_id, slug)
);

create index if not exists idx_cms_fields_collection_id
  on public.cms_fields(collection_id, sort_order);

-- CMS content entries
create table if not exists public.cms_items (
  id uuid default gen_random_uuid() primary key,
  collection_id uuid references public.cms_collections(id) on delete cascade not null,
  data jsonb not null default '{}'::jsonb,
  is_published boolean not null default false,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null
);

create index if not exists idx_cms_items_collection_id
  on public.cms_items(collection_id);

create index if not exists idx_cms_items_collection_published
  on public.cms_items(collection_id, is_published);

-- CMS collaborator invites (kept simple for v1)
create table if not exists public.cms_invites (
  id uuid default gen_random_uuid() primary key,
  project_id uuid references public.projects(id) on delete cascade not null,
  email text not null,
  role text not null default 'editor' check (role in ('editor','viewer')),
  invited_by uuid references public.profiles(id) on delete set null,
  status text not null default 'pending' check (status in ('pending','accepted','revoked')),
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(project_id, email)
);

create index if not exists idx_cms_invites_project_id
  on public.cms_invites(project_id);

-- Project pages (Aura-equivalent of chats table)
create table if not exists public.project_pages (
  id uuid default gen_random_uuid() primary key,
  project_id uuid references public.projects(id) on delete cascade not null,
  name text not null default 'Page',
  page_slug text not null,
  code text not null default '',
  sort_order integer not null default 0,
  is_dynamic_page boolean not null default false,
  cms_collection_id uuid references public.cms_collections(id) on delete set null,
  image_320w text,
  image_800w text,
  image_1600w text,
  seo_cms_title_field text,
  seo_cms_description_field text,
  seo_cms_keywords_field text,
  seo_cms_image_field text,
  created_at timestamptz default now() not null,
  updated_at timestamptz default now() not null,
  unique(project_id, page_slug)
);

create index if not exists idx_project_pages_project_id
  on public.project_pages(project_id, sort_order, updated_at desc);

create index if not exists idx_project_pages_collection
  on public.project_pages(cms_collection_id);

-- Slug normalizers
create or replace function public.normalize_cms_collection_slug()
returns trigger
language plpgsql
as $$
begin
  new.slug := coalesce(
    public.normalize_slug_text(new.slug),
    public.normalize_slug_text(new.name),
    'collection'
  );
  return new;
end;
$$;

create or replace function public.normalize_cms_field_slug()
returns trigger
language plpgsql
as $$
begin
  new.slug := coalesce(
    public.normalize_field_key(new.slug),
    public.normalize_field_key(new.name),
    'field'
  );
  return new;
end;
$$;

create or replace function public.normalize_project_page_slug()
returns trigger
language plpgsql
as $$
begin
  new.page_slug := coalesce(
    public.normalize_slug_text(new.page_slug),
    public.normalize_slug_text(new.name),
    'home'
  );
  return new;
end;
$$;

drop trigger if exists normalize_cms_collection_slug_trigger on public.cms_collections;
create trigger normalize_cms_collection_slug_trigger
  before insert or update on public.cms_collections
  for each row execute function public.normalize_cms_collection_slug();

drop trigger if exists normalize_cms_field_slug_trigger on public.cms_fields;
create trigger normalize_cms_field_slug_trigger
  before insert or update on public.cms_fields
  for each row execute function public.normalize_cms_field_slug();

drop trigger if exists normalize_project_page_slug_trigger on public.project_pages;
create trigger normalize_project_page_slug_trigger
  before insert or update on public.project_pages
  for each row execute function public.normalize_project_page_slug();

-- Auto-create default CMS fields for each collection
create or replace function public.create_default_cms_fields()
returns trigger
language plpgsql
as $$
begin
  insert into public.cms_fields (collection_id, name, slug, field_type, options, is_required, sort_order)
  values
    (new.id, 'Title', 'title', 'text', '{}'::jsonb, true, 0),
    (new.id, 'Slug', 'slug', 'text', '{}'::jsonb, true, 1),
    (new.id, 'Image', 'image', 'image', '{}'::jsonb, false, 2),
    (new.id, 'Text', 'text', 'text', '{}'::jsonb, false, 3)
  on conflict (collection_id, slug) do nothing;

  return new;
end;
$$;

drop trigger if exists create_default_cms_fields_trigger on public.cms_collections;
create trigger create_default_cms_fields_trigger
  after insert on public.cms_collections
  for each row execute function public.create_default_cms_fields();

-- Page limit enforcement (100 pages per project)
create or replace function public.enforce_project_page_limit()
returns trigger
language plpgsql
as $$
declare
  page_limit integer := 100;
  page_count integer;
begin
  select count(*)
  into page_count
  from public.project_pages pp
  where pp.project_id = new.project_id;

  if page_count >= page_limit then
    raise exception 'Project page limit reached (%).', page_limit;
  end if;

  return new;
end;
$$;

drop trigger if exists enforce_project_page_limit_trigger on public.project_pages;
create trigger enforce_project_page_limit_trigger
  before insert on public.project_pages
  for each row execute function public.enforce_project_page_limit();

-- Updated-at triggers
drop trigger if exists update_cms_collections_updated_at on public.cms_collections;
create trigger update_cms_collections_updated_at
  before update on public.cms_collections
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_cms_fields_updated_at on public.cms_fields;
create trigger update_cms_fields_updated_at
  before update on public.cms_fields
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_cms_items_updated_at on public.cms_items;
create trigger update_cms_items_updated_at
  before update on public.cms_items
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_cms_invites_updated_at on public.cms_invites;
create trigger update_cms_invites_updated_at
  before update on public.cms_invites
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_project_pages_updated_at on public.project_pages;
create trigger update_project_pages_updated_at
  before update on public.project_pages
  for each row execute function public.update_updated_at_column();

-- RLS
alter table public.cms_collections enable row level security;
alter table public.cms_fields enable row level security;
alter table public.cms_items enable row level security;
alter table public.cms_invites enable row level security;
alter table public.project_pages enable row level security;

-- cms_collections policies
drop policy if exists "Users can view own cms collections" on public.cms_collections;
create policy "Users can view own cms collections"
  on public.cms_collections for select
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
    or project_id in (select id from public.projects where is_public = true)
  );

drop policy if exists "Users can insert own cms collections" on public.cms_collections;
create policy "Users can insert own cms collections"
  on public.cms_collections for insert
  with check (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

drop policy if exists "Users can update own cms collections" on public.cms_collections;
create policy "Users can update own cms collections"
  on public.cms_collections for update
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

drop policy if exists "Users can delete own cms collections" on public.cms_collections;
create policy "Users can delete own cms collections"
  on public.cms_collections for delete
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

-- cms_fields policies
drop policy if exists "Users can view own cms fields" on public.cms_fields;
create policy "Users can view own cms fields"
  on public.cms_fields for select
  using (
    collection_id in (
      select cc.id
      from public.cms_collections cc
      join public.projects p on p.id = cc.project_id
      where p.user_id = auth.uid() or p.is_public = true
    )
  );

drop policy if exists "Users can insert own cms fields" on public.cms_fields;
create policy "Users can insert own cms fields"
  on public.cms_fields for insert
  with check (
    collection_id in (
      select cc.id
      from public.cms_collections cc
      join public.projects p on p.id = cc.project_id
      where p.user_id = auth.uid()
    )
  );

drop policy if exists "Users can update own cms fields" on public.cms_fields;
create policy "Users can update own cms fields"
  on public.cms_fields for update
  using (
    collection_id in (
      select cc.id
      from public.cms_collections cc
      join public.projects p on p.id = cc.project_id
      where p.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete own cms fields" on public.cms_fields;
create policy "Users can delete own cms fields"
  on public.cms_fields for delete
  using (
    collection_id in (
      select cc.id
      from public.cms_collections cc
      join public.projects p on p.id = cc.project_id
      where p.user_id = auth.uid()
    )
  );

-- cms_items policies
drop policy if exists "Users can view own cms items" on public.cms_items;
create policy "Users can view own cms items"
  on public.cms_items for select
  using (
    collection_id in (
      select cc.id
      from public.cms_collections cc
      join public.projects p on p.id = cc.project_id
      where p.user_id = auth.uid() or p.is_public = true
    )
  );

drop policy if exists "Users can insert own cms items" on public.cms_items;
create policy "Users can insert own cms items"
  on public.cms_items for insert
  with check (
    collection_id in (
      select cc.id
      from public.cms_collections cc
      join public.projects p on p.id = cc.project_id
      where p.user_id = auth.uid()
    )
  );

drop policy if exists "Users can update own cms items" on public.cms_items;
create policy "Users can update own cms items"
  on public.cms_items for update
  using (
    collection_id in (
      select cc.id
      from public.cms_collections cc
      join public.projects p on p.id = cc.project_id
      where p.user_id = auth.uid()
    )
  );

drop policy if exists "Users can delete own cms items" on public.cms_items;
create policy "Users can delete own cms items"
  on public.cms_items for delete
  using (
    collection_id in (
      select cc.id
      from public.cms_collections cc
      join public.projects p on p.id = cc.project_id
      where p.user_id = auth.uid()
    )
  );

-- cms_invites policies
drop policy if exists "Users can view own cms invites" on public.cms_invites;
create policy "Users can view own cms invites"
  on public.cms_invites for select
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

drop policy if exists "Users can insert own cms invites" on public.cms_invites;
create policy "Users can insert own cms invites"
  on public.cms_invites for insert
  with check (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

drop policy if exists "Users can update own cms invites" on public.cms_invites;
create policy "Users can update own cms invites"
  on public.cms_invites for update
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

drop policy if exists "Users can delete own cms invites" on public.cms_invites;
create policy "Users can delete own cms invites"
  on public.cms_invites for delete
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

-- project_pages policies
drop policy if exists "Users can view own project pages" on public.project_pages;
create policy "Users can view own project pages"
  on public.project_pages for select
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
    or project_id in (select id from public.projects where is_public = true)
  );

drop policy if exists "Users can insert own project pages" on public.project_pages;
create policy "Users can insert own project pages"
  on public.project_pages for insert
  with check (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

drop policy if exists "Users can update own project pages" on public.project_pages;
create policy "Users can update own project pages"
  on public.project_pages for update
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
  );

drop policy if exists "Users can delete own project pages" on public.project_pages;
create policy "Users can delete own project pages"
  on public.project_pages for delete
  using (
    project_id in (select id from public.projects where user_id = auth.uid())
  );
