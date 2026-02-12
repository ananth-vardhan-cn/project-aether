-- Enforce per-project page limits from owner subscription.
-- Free/inactive: 2 pages
-- Paid active tiers: 100 pages

create or replace function public.enforce_project_page_limit()
returns trigger
language plpgsql
as $$
declare
  page_limit integer := 2;
  page_count integer := 0;
  owner_subscription_tier text := 'free';
  owner_subscription_status text := 'inactive';
begin
  select
    lower(coalesce(pr.subscription_tier, 'free')),
    lower(coalesce(pr.subscription_status, 'inactive'))
  into owner_subscription_tier, owner_subscription_status
  from public.projects p
  left join public.profiles pr on pr.id = p.user_id
  where p.id = new.project_id;

  if owner_subscription_status = 'active'
     and owner_subscription_tier in ('pro', 'max', 'ultra', 'elite') then
    page_limit := 100;
  end if;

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
