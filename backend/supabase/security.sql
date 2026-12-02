-- Database security baseline. Run once in Supabase dashboard -> SQL Editor.
-- Safe to run again.
--
-- Model: the browser never talks to the database. Only the Node backend does,
-- using the secret key. So every table has Row Level Security ON with no
-- policies, which blocks the publishable/anon key completely.

-- 1. Turn RLS on for every table that already exists in "public".
do $$
declare
  t record;
begin
  for t in select schemaname, tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table %I.%I enable row level security', t.schemaname, t.tablename);
  end loop;
end;
$$;

-- 2. Turn RLS on automatically for every table created in "public" from now on,
--    so a forgotten "enable row level security" can never expose a table.
create or replace function public.rls_auto_enable()
returns event_trigger
language plpgsql
security definer
set search_path = pg_catalog
as $$
declare
  cmd record;
begin
  for cmd in
    select *
    from pg_event_trigger_ddl_commands()
    where command_tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
      and object_type in ('table', 'partitioned table')
      and schema_name = 'public'
  loop
    execute format('alter table if exists %s enable row level security', cmd.object_identity);
  end loop;
end;
$$;

drop event trigger if exists ensure_rls;
create event trigger ensure_rls
  on ddl_command_end
  when tag in ('CREATE TABLE', 'CREATE TABLE AS', 'SELECT INTO')
  execute function public.rls_auto_enable();

-- 3. The trigger function is internal; nobody should be able to call it over the API.
revoke all on function public.rls_auto_enable() from public, anon, authenticated;
