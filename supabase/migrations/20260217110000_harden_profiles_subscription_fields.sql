-- =============================================
-- MIGRATION: Harden profiles subscription/billing fields
-- - Prevent authenticated users from updating entitlement/billing columns
-- - Keep self-profile update policy strict with explicit WITH CHECK
-- =============================================

-- Keep update policy explicit for both existing and new row visibility.
drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = id)
  with check (auth.uid() = id);

-- Block direct client-side writes to entitlement + billing fields.
revoke update (subscription_tier) on public.profiles from authenticated;
revoke update (subscription_status) on public.profiles from authenticated;
revoke update (billing_provider) on public.profiles from authenticated;
revoke update (billing_customer_id) on public.profiles from authenticated;
revoke update (billing_subscription_id) on public.profiles from authenticated;
revoke update (billing_price_id) on public.profiles from authenticated;
revoke update (billing_current_period_end) on public.profiles from authenticated;

revoke update (subscription_tier) on public.profiles from anon;
revoke update (subscription_status) on public.profiles from anon;
revoke update (billing_provider) on public.profiles from anon;
revoke update (billing_customer_id) on public.profiles from anon;
revoke update (billing_subscription_id) on public.profiles from anon;
revoke update (billing_price_id) on public.profiles from anon;
revoke update (billing_current_period_end) on public.profiles from anon;

-- Preserve explicit ability for users to edit profile-facing fields.
grant update (full_name, avatar_url, bio, website, location, slug)
  on public.profiles
  to authenticated;
