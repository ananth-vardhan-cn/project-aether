create table if not exists public.project_sites (
  id uuid default gen_random_uuid() primary key,
  project_id uuid not null references public.projects(id) on delete cascade,
  owner_id uuid not null,
  slug text not null,
  access_mode text not null default 'public'
    check (access_mode in ('public', 'unlisted', 'private')),
  current_status text not null default 'pending'
    check (current_status in ('pending', 'building', 'live', 'failed')),
  current_version_number integer not null default 0,
  current_deployment_id uuid,
  last_live_deployment_id uuid,
  private_access_token text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_sites_project_id_key unique (project_id)
);

create unique index if not exists idx_project_sites_slug_unique
  on public.project_sites (lower(slug));

create index if not exists idx_project_sites_owner_updated
  on public.project_sites (owner_id, updated_at desc);

create table if not exists public.project_site_deployments (
  id uuid default gen_random_uuid() primary key,
  site_id uuid not null references public.project_sites(id) on delete cascade,
  project_id uuid not null references public.projects(id) on delete cascade,
  created_by uuid not null,
  version_number integer not null,
  status text not null default 'pending'
    check (status in ('pending', 'building', 'live', 'failed')),
  access_mode text not null default 'public'
    check (access_mode in ('public', 'unlisted', 'private')),
  entry_page_slug text,
  snapshot jsonb not null default '{}'::jsonb,
  error_message text,
  live_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint project_site_deployments_site_version_key unique (site_id, version_number)
);

create index if not exists idx_project_site_deployments_site_created
  on public.project_site_deployments (site_id, created_at desc);

create index if not exists idx_project_site_deployments_project_created
  on public.project_site_deployments (project_id, created_at desc);

alter table public.project_sites
  add constraint project_sites_current_deployment_fkey
  foreign key (current_deployment_id)
  references public.project_site_deployments(id)
  on delete set null;

alter table public.project_sites
  add constraint project_sites_last_live_deployment_fkey
  foreign key (last_live_deployment_id)
  references public.project_site_deployments(id)
  on delete set null;

drop trigger if exists update_project_sites_updated_at on public.project_sites;
create trigger update_project_sites_updated_at
  before update on public.project_sites
  for each row execute function public.update_updated_at_column();

drop trigger if exists update_project_site_deployments_updated_at on public.project_site_deployments;
create trigger update_project_site_deployments_updated_at
  before update on public.project_site_deployments
  for each row execute function public.update_updated_at_column();

alter table public.project_sites enable row level security;
alter table public.project_site_deployments enable row level security;

drop policy if exists "Users can view own project sites" on public.project_sites;
create policy "Users can view own project sites"
  on public.project_sites for select
  using (owner_id = auth.uid());

drop policy if exists "Users can insert own project sites" on public.project_sites;
create policy "Users can insert own project sites"
  on public.project_sites for insert
  with check (owner_id = auth.uid());

drop policy if exists "Users can update own project sites" on public.project_sites;
create policy "Users can update own project sites"
  on public.project_sites for update
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "Users can delete own project sites" on public.project_sites;
create policy "Users can delete own project sites"
  on public.project_sites for delete
  using (owner_id = auth.uid());

drop policy if exists "Users can view own project site deployments" on public.project_site_deployments;
create policy "Users can view own project site deployments"
  on public.project_site_deployments for select
  using (
    exists (
      select 1
      from public.project_sites ps
      where ps.id = project_site_deployments.site_id
        and ps.owner_id = auth.uid()
    )
  );

drop policy if exists "Users can insert own project site deployments" on public.project_site_deployments;
create policy "Users can insert own project site deployments"
  on public.project_site_deployments for insert
  with check (
    created_by = auth.uid()
    and exists (
      select 1
      from public.project_sites ps
      where ps.id = project_site_deployments.site_id
        and ps.owner_id = auth.uid()
    )
  );

drop policy if exists "Users can update own project site deployments" on public.project_site_deployments;
create policy "Users can update own project site deployments"
  on public.project_site_deployments for update
  using (
    exists (
      select 1
      from public.project_sites ps
      where ps.id = project_site_deployments.site_id
        and ps.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.project_sites ps
      where ps.id = project_site_deployments.site_id
        and ps.owner_id = auth.uid()
    )
  );

drop policy if exists "Users can delete own project site deployments" on public.project_site_deployments;
create policy "Users can delete own project site deployments"
  on public.project_site_deployments for delete
  using (
    exists (
      select 1
      from public.project_sites ps
      where ps.id = project_site_deployments.site_id
        and ps.owner_id = auth.uid()
    )
  );
