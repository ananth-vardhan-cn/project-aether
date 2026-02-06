---
name: aether-supabase
description: Use when working on Project Aether Supabase changes (schema/RLS/migrations, Edge Functions, secrets). Enforces CLI-first workflow, Git-tracked migrations, and safe rollback strategy.
---

# Project Aether: Supabase workflow

## Default rules

- DB changes are **migrations committed to Git**: `supabase/migrations/*`
- Apply via CLI: `supabase db push`
- SQL Editor only for experiments; reconcile back into a migration ASAP
- Edge Functions live in Git: `supabase/functions/*` and deploy via CLI
- Secrets never go in Git: use `supabase secrets set`
- Rollbacks are done by a **new migration** that reverses the previous change

## Quick commands

```bash
supabase link --project-ref <ref>
supabase migration new <name>
supabase db push

supabase functions deploy <name>
supabase functions deploy <name> --no-verify-jwt
supabase secrets set KEY=value
supabase functions list
supabase db diff --linked
```

## Repo policy reminder

- Do not `git commit`/`git push` unless the user explicitly asks.

