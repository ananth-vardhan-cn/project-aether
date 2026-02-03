
-- Create a table to map users to their vault secrets
create table if not exists public.user_api_keys (
  id uuid default gen_random_uuid() primary key,
  user_id uuid references auth.users(id) on delete cascade not null,
  provider text not null check (provider in ('gemini', 'anthropic', 'openai')),
  secret_id uuid not null, -- Reference to the secret in the vault
  created_at timestamptz default now(),
  updated_at timestamptz default now(),
  unique(user_id, provider)
);

-- Enable RLS
alter table public.user_api_keys enable row level security;

-- Policy: Users can only see their own keys metadata (not the secret itself)
create policy "Users can view own api keys"
  on public.user_api_keys for select
  using (auth.uid() = user_id);

create policy "Users can insert own api keys"
  on public.user_api_keys for insert
  with check (auth.uid() = user_id);

create policy "Users can update own api keys"
  on public.user_api_keys for update
  using (auth.uid() = user_id);

create policy "Users can delete own api keys"
  on public.user_api_keys for delete
  using (auth.uid() = user_id);

-- IMPORTANT: Supabase Vault is usually managed via the `vault` schema.
-- We need wrapper functions to allow the Edge Function (service role) to manage secrets.
-- The Edge Function connects with the service_role key, so it bypasses RLS, but we need
-- to ensure it has access to the vault functions.

-- Wrapper to store a secret in the vault
create or replace function public.store_vault_secret(secret text, description text default null)
returns uuid
language plpgsql
security definer -- Run as creator (postgres/admin)
as $$
declare
  new_secret_id uuid;
begin
  -- Insert into vault.secrets (standard Supabase Vault schema)
  -- Note: The actual table/function depends on the installed vault extension version.
  -- This approach uses the standard `vault.create_secret` if available, or direct insert.
  
  -- Try using the official vault function if available
  if exists (select 1 from pg_proc where proname = 'create_secret' and pronamespace = (select oid from pg_namespace where nspname = 'vault')) then
    select vault.create_secret(secret, description) into new_secret_id;
  else
    -- Fallback: Insert directly if extension is simple pgsodium wrapper
    insert into vault.secrets (secret, description)
    values (secret, description)
    returning id into new_secret_id;
  end if;

  return new_secret_id;
end;
$$;

-- Wrapper to read a secret from the vault
create or replace function public.read_vault_secret(secret_id uuid)
returns text
language plpgsql
security definer
as $$
declare
  secret_value text;
begin
  -- Try using official vault function
  if exists (select 1 from pg_proc where proname = 'decrypted_secrets' and pronamespace = (select oid from pg_namespace where nspname = 'vault')) then
    select decrypted_secret into secret_value
    from vault.decrypted_secrets
    where id = secret_id;
  else
    -- Fallback query
    select decrypted_secret into secret_value
    from vault.decrypted_secrets
    where id = secret_id;
  end if;

  return secret_value;
end;
$$;

-- Wrapper to delete a secret from the vault
create or replace function public.delete_vault_secret(secret_id uuid)
returns void
language plpgsql
security definer
as $$
begin
  delete from vault.secrets where id = secret_id;
end;
$$;
