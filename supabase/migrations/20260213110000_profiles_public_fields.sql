-- =============================================
-- MIGRATION: Profile public fields for creator pages/settings
-- - Adds bio, website, location, slug to profiles
-- - Adds uniqueness index for slug (case-insensitive)
-- =============================================

alter table public.profiles
  add column if not exists bio text,
  add column if not exists website text,
  add column if not exists location text,
  add column if not exists slug text;

create unique index if not exists idx_profiles_slug_unique
  on public.profiles (lower(slug))
  where slug is not null and length(trim(slug)) > 0;
