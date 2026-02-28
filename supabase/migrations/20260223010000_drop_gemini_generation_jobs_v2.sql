-- =============================================
-- MIGRATION: Remove Gemini gateway v2 job table
-- - The app no longer uses the v2 Gemini gateway job pipeline
-- - Safe cleanup to keep schema aligned with current gateway implementation
-- =============================================

drop table if exists public.gemini_generation_jobs;

