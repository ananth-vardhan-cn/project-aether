-- =============================================
-- MIGRATION: Generation cache hardening
-- - Atomic cache hit bump for concurrent requests
-- - DB helper to prune expired cache rows in small batches
-- =============================================

create or replace function public.bump_generation_cache_hit(
  p_cache_key text,
  p_user_id uuid
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if p_cache_key is null or p_user_id is null then
    return;
  end if;

  update public.generation_cache
  set
    hit_count = public.generation_cache.hit_count + 1,
    last_hit_at = now(),
    updated_at = now()
  where public.generation_cache.cache_key = p_cache_key
    and public.generation_cache.user_id = p_user_id
    and public.generation_cache.expires_at > now();
end;
$$;

create or replace function public.prune_generation_cache_expired(
  p_limit integer default 300
)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_limit integer := greatest(coalesce(p_limit, 0), 0);
  deleted_count integer := 0;
begin
  if v_limit = 0 then
    return 0;
  end if;

  with expired_rows as (
    select gc.cache_key
    from public.generation_cache gc
    where gc.expires_at <= now()
    order by gc.expires_at asc
    limit v_limit
  )
  delete from public.generation_cache gc
  using expired_rows er
  where gc.cache_key = er.cache_key;

  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.bump_generation_cache_hit(text, uuid) from public;
revoke all on function public.prune_generation_cache_expired(integer) from public;

grant execute on function public.bump_generation_cache_hit(text, uuid) to service_role;
grant execute on function public.prune_generation_cache_expired(integer) to service_role;
