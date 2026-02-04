# Supabase workflow (source of truth = Git)

This repo uses **Supabase CLI + SQL migrations committed to Git** as the only reliable way to track, reproduce, and roll back changes.

## Rules

- **No “real” changes in Supabase SQL Editor.**
  - SQL Editor is OK for experiments, but if it matters, copy it into a migration immediately.
- **Never edit old migration files after they’ve been applied anywhere.**
  - To undo something, create a **new** migration that reverts it.
- **Edge Functions live in Git** under `supabase/functions/*` and are deployed from code.
- **Secrets never go in Git** (no service role keys, provider keys, etc).

## Setup (one-time per machine)

```bash
supabase login
supabase link --project-ref <your_project_ref>
```

Optional (local dev DB):

```bash
supabase start
```

## Making DB changes (the default path)

1) Create a migration:

```bash
supabase migration new <short_name>
```

2) Edit the generated file:

- `supabase/migrations/<timestamp>_<short_name>.sql`

3) Apply to the linked Supabase project:

```bash
supabase db push
```

4) Commit the migration file(s) in a PR.

## If someone changed prod via SQL Editor (reconcile back into Git)

Generate a diff and turn it into a migration:

```bash
supabase db diff --linked
supabase migration new reconcile_<short_name>
```

Then paste the diff SQL into the new migration and run:

```bash
supabase db push
```

## Rollback strategy (how we undo safely)

Supabase migrations are **forward-only** (no automatic “down”).

- To undo a change, create a new migration that reverses it (e.g., `drop column`, `drop index`, revert RLS policies).
- Apply it with `supabase db push`.
- Commit that rollback migration in a PR.

## Edge Functions

Deploy a function:

```bash
supabase functions deploy <name>
```

If the function must be callable without a user JWT (public/health checks), deploy with:

```bash
supabase functions deploy <name> --no-verify-jwt
```

Set secrets (project-level):

```bash
supabase secrets set KEY=value OTHER_KEY=value
```

List deployed functions:

```bash
supabase functions list
```

## When do we do what? (quick decision guide)

- **Schema/RLS/SQL changes** → always a migration in `supabase/migrations/*` + `supabase db push`.
- **Function code changes** → edit `supabase/functions/*` + `supabase functions deploy`.
- **Secrets/config** → `supabase secrets set` (never Git).
- **Emergency hotfix in SQL Editor** → allowed, but must be reconciled back into Git the same day using `supabase db diff --linked`.

