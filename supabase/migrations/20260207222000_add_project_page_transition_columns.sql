-- =============================================
-- MIGRATION: Add page transition settings
-- =============================================

alter table public.project_pages
  add column if not exists transition_type text not null default 'Instant',
  add column if not exists transition_duration_ms integer not null default 300,
  add column if not exists transition_easing text not null default 'Ease In Out',
  add column if not exists transition_distance integer not null default 12;

alter table public.project_pages
  drop constraint if exists project_pages_transition_duration_nonnegative;

alter table public.project_pages
  add constraint project_pages_transition_duration_nonnegative
  check (transition_duration_ms >= 0);

alter table public.project_pages
  drop constraint if exists project_pages_transition_distance_nonnegative;

alter table public.project_pages
  add constraint project_pages_transition_distance_nonnegative
  check (transition_distance >= 0);
