-- =====================================================================
-- Update 016: a private calendar link (iCal feed) so Google Calendar,
-- Apple Calendar or Outlook can show FamOps events.
-- Run once in Supabase SQL Editor, after 015_grocery_categories.sql.
--
-- The link works like a password: anyone who has it can see the family's
-- events (read-only). Parents can make a new one at any time, which stops
-- the old link working.
-- =====================================================================

alter table public.families add column if not exists calendar_token text unique;

-- Parents only: make (or replace) the family's calendar link.
create or replace function public.reset_calendar_token(p_family uuid)
returns text
language plpgsql security definer set search_path = public, extensions
as $$
declare tok text := encode(extensions.gen_random_bytes(24), 'hex');
begin
  if not public.is_family_parent(p_family) then raise exception 'Only parents can do this'; end if;
  update public.families set calendar_token = tok where id = p_family;
  return tok;
end;
$$;

-- Parents only: switch the link off.
create or replace function public.clear_calendar_token(p_family uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_family_parent(p_family) then raise exception 'Only parents can do this'; end if;
  update public.families set calendar_token = null where id = p_family;
end;
$$;

revoke execute on function public.reset_calendar_token(uuid) from public, anon;
revoke execute on function public.clear_calendar_token(uuid) from public, anon;
grant  execute on function public.reset_calendar_token(uuid) to authenticated;
grant  execute on function public.clear_calendar_token(uuid) to authenticated;

notify pgrst, 'reload schema';
