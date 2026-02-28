-- =============================================
-- MIGRATION: Harden marketplace/components storage trust
-- - Make owner update policies explicit with WITH CHECK
-- - Block direct client updates to storage-path + manifest metadata
-- =============================================

-- Keep update policy explicit for both existing/new row ownership checks.
drop policy if exists "Users can update their marketplace templates" on public.marketplace_templates;
create policy "Users can update their marketplace templates"
  on public.marketplace_templates for update
  using (auth.uid() = created_by)
  with check (auth.uid() = created_by);

drop policy if exists "Users can update their components" on public.components_library;
create policy "Users can update their components"
  on public.components_library for update
  using (auth.uid() = created_by)
  with check (auth.uid() = created_by);

-- Prevent authenticated/anon roles from mutating trusted storage metadata directly.
revoke update (created_by, slug, code_path, thumbnail_path)
  on public.components_library
  from authenticated;
revoke update (created_by, slug, code_path, thumbnail_path)
  on public.components_library
  from anon;

revoke update (created_by, slug, entry_path, zip_path, cover_path, screenshot_paths, manifest, favicon_path, source_project_id)
  on public.marketplace_templates
  from authenticated;
revoke update (created_by, slug, entry_path, zip_path, cover_path, screenshot_paths, manifest, favicon_path, source_project_id)
  on public.marketplace_templates
  from anon;
