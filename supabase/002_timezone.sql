-- =====================================================================
-- Update 002: pay scheduled pocket money by the family's LOCAL date
-- (not UTC, which is ~5 hours ahead of Canada).
-- Run once in Supabase SQL Editor, after schema.sql.
-- =====================================================================

alter table public.families add column if not exists timezone text not null default 'UTC';

-- The family's "today", in its own time zone.
create or replace function public.family_today(p_family uuid)
returns date
language sql stable security definer set search_path = public
as $$
  select (now() at time zone coalesce((select timezone from public.families where id = p_family), 'UTC'))::date;
$$;

create or replace function public.process_due_schedules()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  s record;
  paid integer := 0;
  run_date date;
  today date;
begin
  for s in
    select * from public.schedules
    where active
      and next_run <= public.family_today(family_id)
      and (auth.uid() is null or public.is_family_member(family_id))
    for update skip locked
  loop
    today := public.family_today(s.family_id);
    run_date := s.next_run;
    while run_date <= today loop
      insert into public.transactions (family_id, child_id, amount_cents, kind, note, schedule_id, occurred_on, created_by)
      values (s.family_id, s.child_id, s.amount_cents, 'allowance', coalesce(nullif(s.note, ''), 'Pocket money'), s.id, run_date, s.created_by);
      paid := paid + 1;
      s.runs_done := s.runs_done + 1;
      run_date := public.schedule_date(s.start_date, s.frequency, s.runs_done);
    end loop;
    update public.schedules set runs_done = s.runs_done, next_run = run_date where id = s.id;
  end loop;
  return paid;
end;
$$;

create or replace function public.schedules_on_resume()
returns trigger
language plpgsql
as $$
declare today date := public.family_today(new.family_id);
begin
  if new.active and not old.active then
    while new.next_run < today loop
      new.runs_done := new.runs_done + 1;
      new.next_run  := public.schedule_date(new.start_date, new.frequency, new.runs_done);
    end loop;
  end if;
  return new;
end;
$$;

-- New families get the creator's time zone.
create or replace function public.create_family(p_name text, p_display_name text, p_currency text default 'GBP', p_timezone text default 'UTC')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.families (name, currency, timezone, created_by)
  values (trim(p_name), upper(trim(p_currency)), coalesce(nullif(p_timezone, ''), 'UTC'), auth.uid())
  returning id into fid;
  insert into public.family_members (family_id, user_id, display_name)
  values (fid, auth.uid(), trim(p_display_name));
  return fid;
end;
$$;

drop function if exists public.create_family(text, text, text);
revoke execute on function public.create_family(text, text, text, text) from public, anon;
grant  execute on function public.create_family(text, text, text, text) to authenticated;
revoke execute on function public.family_today(uuid) from public, anon;
grant  execute on function public.family_today(uuid) to authenticated;

notify pgrst, 'reload schema';
