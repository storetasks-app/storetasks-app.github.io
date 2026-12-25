-- Run once in Supabase → SQL Editor (safe to run again).
-- Lets the nightly cleanup job check how close the project is to the free-plan limits
-- (1 GB file storage, 500 MB database). Only the secret key can call it; phones can't.

create or replace function public.usage_report() returns table (db_bytes bigint, storage_bytes bigint)
language sql stable security definer set search_path = public as $$
  select pg_database_size(current_database()),
         coalesce((select sum((metadata->>'size')::bigint) from storage.objects), 0)::bigint
$$;
revoke all on function public.usage_report() from public, anon, authenticated;
grant execute on function public.usage_report() to service_role;

-- The nightly job's secret key also needs permission to run the cleanup itself.
grant execute on function public.nightly_cleanup() to service_role;
