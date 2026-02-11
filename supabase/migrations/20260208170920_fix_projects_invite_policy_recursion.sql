-- Break projects<->cms_invites RLS recursion by using a definer helper.

create or replace function public.has_accepted_cms_invite(
  project_uuid uuid,
  required_role text default null
)
returns boolean
language sql
security definer
set search_path = public
stable
as $$
  select exists (
    select 1
    from public.cms_invites ci
    where ci.project_id = project_uuid
      and ci.status = 'accepted'
      and lower(ci.email) = lower(coalesce(auth.jwt() ->> 'email', ''))
      and (
        required_role is null
        or ci.role = required_role
      )
  );
$$;

revoke all on function public.has_accepted_cms_invite(uuid, text) from public;
grant execute on function public.has_accepted_cms_invite(uuid, text) to authenticated;

drop policy if exists "Invited users can view accepted cms projects" on public.projects;
create policy "Invited users can view accepted cms projects"
  on public.projects for select
  using (
    public.has_accepted_cms_invite(projects.id, null)
  );

drop policy if exists "Invited editors can update accepted cms projects" on public.projects;
create policy "Invited editors can update accepted cms projects"
  on public.projects for update
  using (
    public.has_accepted_cms_invite(projects.id, 'editor')
  )
  with check (
    public.has_accepted_cms_invite(projects.id, 'editor')
  );
