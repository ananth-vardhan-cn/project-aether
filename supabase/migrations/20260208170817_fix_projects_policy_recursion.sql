-- Fix recursive/invalid project RLS policy state by rebuilding project policies.

do $$
declare
  policy_row record;
begin
  for policy_row in
    select policyname
    from pg_policies
    where schemaname = 'public'
      and tablename = 'projects'
  loop
    execute format('drop policy if exists %I on public.projects', policy_row.policyname);
  end loop;
end;
$$;

create policy "Users can view own projects"
  on public.projects for select
  using (auth.uid() = user_id);

create policy "Anyone can view public projects"
  on public.projects for select
  using (is_public = true);

create policy "Users can create own projects"
  on public.projects for insert
  with check (auth.uid() = user_id);

create policy "Users can update own projects"
  on public.projects for update
  using (auth.uid() = user_id);

create policy "Users can delete own projects"
  on public.projects for delete
  using (auth.uid() = user_id);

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
