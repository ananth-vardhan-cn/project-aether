-- Add tokenized CMS invites and invited-collaborator RLS access.

alter table public.cms_invites
  add column if not exists invite_token text,
  add column if not exists accepted_by uuid references public.profiles(id) on delete set null,
  add column if not exists accepted_at timestamptz;

update public.cms_invites
set invite_token = gen_random_uuid()::text
where invite_token is null or length(trim(invite_token)) = 0;

alter table public.cms_invites
  alter column invite_token set default gen_random_uuid()::text;

alter table public.cms_invites
  alter column invite_token set not null;

create unique index if not exists idx_cms_invites_invite_token
  on public.cms_invites(invite_token);

create index if not exists idx_cms_invites_email_status
  on public.cms_invites(lower(email), status);

-- Allow invited users to view/update accepted projects.
drop policy if exists "Invited users can view accepted cms projects" on public.projects;
create policy "Invited users can view accepted cms projects"
  on public.projects for select
  using (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = projects.id
        and ci.status = 'accepted'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can update accepted cms projects" on public.projects;
create policy "Invited editors can update accepted cms projects"
  on public.projects for update
  using (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = projects.id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  )
  with check (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = projects.id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- cms_collections access for accepted invitees.
drop policy if exists "Invited users can view accepted cms collections" on public.cms_collections;
create policy "Invited users can view accepted cms collections"
  on public.cms_collections for select
  using (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = cms_collections.project_id
        and ci.status = 'accepted'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can insert accepted cms collections" on public.cms_collections;
create policy "Invited editors can insert accepted cms collections"
  on public.cms_collections for insert
  with check (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = cms_collections.project_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can update accepted cms collections" on public.cms_collections;
create policy "Invited editors can update accepted cms collections"
  on public.cms_collections for update
  using (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = cms_collections.project_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  )
  with check (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = cms_collections.project_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can delete accepted cms collections" on public.cms_collections;
create policy "Invited editors can delete accepted cms collections"
  on public.cms_collections for delete
  using (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = cms_collections.project_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- cms_fields access for accepted invitees.
drop policy if exists "Invited users can view accepted cms fields" on public.cms_fields;
create policy "Invited users can view accepted cms fields"
  on public.cms_fields for select
  using (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_fields.collection_id
        and ci.status = 'accepted'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can insert accepted cms fields" on public.cms_fields;
create policy "Invited editors can insert accepted cms fields"
  on public.cms_fields for insert
  with check (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_fields.collection_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can update accepted cms fields" on public.cms_fields;
create policy "Invited editors can update accepted cms fields"
  on public.cms_fields for update
  using (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_fields.collection_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  )
  with check (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_fields.collection_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can delete accepted cms fields" on public.cms_fields;
create policy "Invited editors can delete accepted cms fields"
  on public.cms_fields for delete
  using (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_fields.collection_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- cms_items access for accepted invitees.
drop policy if exists "Invited users can view accepted cms items" on public.cms_items;
create policy "Invited users can view accepted cms items"
  on public.cms_items for select
  using (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_items.collection_id
        and ci.status = 'accepted'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can insert accepted cms items" on public.cms_items;
create policy "Invited editors can insert accepted cms items"
  on public.cms_items for insert
  with check (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_items.collection_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can update accepted cms items" on public.cms_items;
create policy "Invited editors can update accepted cms items"
  on public.cms_items for update
  using (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_items.collection_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  )
  with check (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_items.collection_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can delete accepted cms items" on public.cms_items;
create policy "Invited editors can delete accepted cms items"
  on public.cms_items for delete
  using (
    exists (
      select 1
      from public.cms_collections cc
      join public.cms_invites ci on ci.project_id = cc.project_id
      where cc.id = cms_items.collection_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- project_pages access for accepted invitees.
drop policy if exists "Invited users can view accepted project pages" on public.project_pages;
create policy "Invited users can view accepted project pages"
  on public.project_pages for select
  using (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = project_pages.project_id
        and ci.status = 'accepted'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can insert accepted project pages" on public.project_pages;
create policy "Invited editors can insert accepted project pages"
  on public.project_pages for insert
  with check (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = project_pages.project_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can update accepted project pages" on public.project_pages;
create policy "Invited editors can update accepted project pages"
  on public.project_pages for update
  using (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = project_pages.project_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  )
  with check (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = project_pages.project_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

drop policy if exists "Invited editors can delete accepted project pages" on public.project_pages;
create policy "Invited editors can delete accepted project pages"
  on public.project_pages for delete
  using (
    exists (
      select 1
      from public.cms_invites ci
      where ci.project_id = project_pages.project_id
        and ci.status = 'accepted'
        and ci.role = 'editor'
        and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    )
  );

-- Allow invitees to read their own invite rows (for acceptance and role checks).
drop policy if exists "Invitees can view own cms invites" on public.cms_invites;
create policy "Invitees can view own cms invites"
  on public.cms_invites for select
  using (
    lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
