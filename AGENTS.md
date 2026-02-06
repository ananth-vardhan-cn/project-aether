# Agent instructions (Project Aether)

## Git hygiene

- Do **not** commit, push, open PRs, or merge unless the user explicitly asks.
- Prefer small, reviewable changes; keep behavior unchanged unless requested.

## Supabase workflow

- Source of truth is **Git**:
  - DB changes must be SQL migrations in `supabase/migrations/*`.
  - Apply with Supabase CLI (`supabase db push`), then commit migrations in a PR.
  - Avoid “real” changes in Supabase SQL Editor (OK for experiments only; reconcile into a migration the same day).
- Edge Functions:
  - Code must live in `supabase/functions/*` and be deployed from code (`supabase functions deploy <name>`).
  - Secrets are set via `supabase secrets set` and never committed.

See `SUPABASE_WORKFLOW.md` for the exact commands/checklist.

