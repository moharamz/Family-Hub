-- =====================================================================
-- Update 007: deleting an account (e.g. removing a kid's login) must not be
-- blocked by records that say who did something ("created_by", "checked_by"…).
-- Those columns now simply become empty when the account is deleted.
-- Run once in Supabase SQL Editor, after 006_lists.sql.
-- =====================================================================

do $$
declare
  c record;
begin
  for c in
    select con.conname, rel.relname as tbl, att.attname as col
    from pg_constraint con
    join pg_class rel      on rel.oid = con.conrelid
    join pg_namespace ns   on ns.oid = rel.relnamespace
    join pg_attribute att  on att.attrelid = con.conrelid and att.attnum = con.conkey[1]
    where con.contype = 'f'
      and ns.nspname = 'public'
      and con.confrelid = 'auth.users'::regclass
      and array_length(con.conkey, 1) = 1
      and con.confdeltype in ('a', 'r')   -- "no action" / "restrict": these block deletes
      and not att.attnotnull              -- only optional "who did it" columns
  loop
    execute format('alter table public.%I drop constraint %I', c.tbl, c.conname);
    execute format(
      'alter table public.%I add constraint %I foreign key (%I) references auth.users(id) on delete set null',
      c.tbl, c.conname, c.col
    );
    raise notice 'Fixed %.%', c.tbl, c.col;
  end loop;
end $$;

notify pgrst, 'reload schema';
