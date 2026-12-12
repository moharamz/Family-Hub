-- =====================================================================
-- Family Hub — database setup (version 1: pocket money)
-- Run this ONCE in Supabase: SQL Editor -> New query -> paste -> Run.
-- =====================================================================

-- ---------- Tables ----------------------------------------------------

create table public.families (
  id          uuid primary key default gen_random_uuid(),
  name        text not null check (char_length(name) between 1 and 80),
  currency    text not null default 'GBP',
  join_code   text not null unique default upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8)),
  created_by  uuid not null references auth.users(id) default auth.uid(),
  created_at  timestamptz not null default now()
);

create table public.family_members (
  family_id    uuid not null references public.families(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 60),
  role         text not null default 'parent' check (role in ('parent', 'child')),
  joined_at    timestamptz not null default now(),
  primary key (family_id, user_id)
);

create table public.children (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 60),
  emoji       text not null default '🙂',
  color       text not null default 'sky',
  created_at  timestamptz not null default now(),
  unique (id, family_id)
);

create table public.schedules (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families(id) on delete cascade,
  child_id      uuid not null,
  amount_cents  integer not null check (amount_cents > 0),
  frequency     text not null check (frequency in ('weekly', 'fortnightly', 'monthly')),
  start_date    date not null,
  runs_done     integer not null default 0,
  next_run      date not null,
  active        boolean not null default true,
  note          text,
  created_by    uuid references auth.users(id) default auth.uid(),
  created_at    timestamptz not null default now(),
  foreign key (child_id, family_id) references public.children(id, family_id) on delete cascade
);

create table public.transactions (
  id            uuid primary key default gen_random_uuid(),
  family_id     uuid not null references public.families(id) on delete cascade,
  child_id      uuid not null,
  amount_cents  integer not null check (amount_cents <> 0),
  kind          text not null check (kind in ('allowance', 'topup', 'penalty', 'adjustment')),
  note          text,
  schedule_id   uuid references public.schedules(id) on delete set null,
  occurred_on   date not null default current_date,
  created_by    uuid references auth.users(id) default auth.uid(),
  created_at    timestamptz not null default now(),
  foreign key (child_id, family_id) references public.children(id, family_id) on delete cascade,
  check (
    (kind = 'penalty' and amount_cents < 0) or
    (kind in ('allowance', 'topup') and amount_cents > 0) or
    kind = 'adjustment'
  )
);

create index transactions_child_idx  on public.transactions (child_id, occurred_on desc);
create index transactions_family_idx on public.transactions (family_id);
create index schedules_due_idx       on public.schedules (next_run) where active;

-- ---------- Helpers ---------------------------------------------------

-- Is the signed-in user a member of this family?
create or replace function public.is_family_member(fid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.family_members
    where family_id = fid and user_id = auth.uid()
  );
$$;

-- The date of the n-th payment of a schedule (n = 0 is the start date).
-- Calculated from the start date so monthly payments never drift.
create or replace function public.schedule_date(p_start date, p_freq text, p_n integer)
returns date
language sql immutable
as $$
  select case p_freq
    when 'weekly'      then p_start + (7 * p_n)
    when 'fortnightly' then p_start + (14 * p_n)
    else (p_start + make_interval(months => p_n))::date
  end;
$$;

-- ---------- Row Level Security: each family only sees its own data ----

alter table public.families       enable row level security;
alter table public.family_members enable row level security;
alter table public.children       enable row level security;
alter table public.schedules      enable row level security;
alter table public.transactions   enable row level security;

create policy "members read family"   on public.families for select to authenticated using (public.is_family_member(id));
create policy "members update family" on public.families for update to authenticated using (public.is_family_member(id)) with check (public.is_family_member(id));

create policy "members read members"  on public.family_members for select to authenticated using (public.is_family_member(family_id));
create policy "edit own membership"   on public.family_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy "leave family"          on public.family_members for delete to authenticated using (user_id = auth.uid());

create policy "members manage children"     on public.children     for all to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy "members manage schedules"    on public.schedules    for all to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));
create policy "members manage transactions" on public.transactions for all to authenticated using (public.is_family_member(family_id)) with check (public.is_family_member(family_id));

-- ---------- Actions the app calls -------------------------------------

-- Create a family; the caller becomes its first parent.
create or replace function public.create_family(p_name text, p_display_name text, p_currency text default 'GBP')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  insert into public.families (name, currency, created_by)
  values (trim(p_name), upper(trim(p_currency)), auth.uid())
  returning id into fid;
  insert into public.family_members (family_id, user_id, display_name)
  values (fid, auth.uid(), trim(p_display_name));
  return fid;
end;
$$;

-- Join an existing family with its 8-character family code.
create or replace function public.join_family(p_code text, p_display_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select id into fid from public.families where join_code = upper(trim(p_code));
  if fid is null then raise exception 'That family code was not found'; end if;
  insert into public.family_members (family_id, user_id, display_name)
  values (fid, auth.uid(), trim(p_display_name))
  on conflict (family_id, user_id) do nothing;
  return fid;
end;
$$;

-- Make a new family code (e.g. if the old one was shared too widely).
create or replace function public.regenerate_join_code(p_family uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare code text;
begin
  if not public.is_family_member(p_family) then raise exception 'Not a member of this family'; end if;
  code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  update public.families set join_code = code where id = p_family;
  return code;
end;
$$;

-- Pay out every scheduled contribution that is due (catching up on missed days).
-- Called by the app when it opens, and optionally once a day by pg_cron (see cron.sql).
create or replace function public.process_due_schedules()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  s record;
  paid integer := 0;
  run_date date;
begin
  for s in
    select * from public.schedules
    where active
      and next_run <= current_date
      and (auth.uid() is null or public.is_family_member(family_id))
    for update skip locked
  loop
    run_date := s.next_run;
    while run_date <= current_date loop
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

-- When a paused schedule is resumed, skip the payments missed while paused.
create or replace function public.schedules_on_resume()
returns trigger
language plpgsql
as $$
begin
  if new.active and not old.active then
    while new.next_run < current_date loop
      new.runs_done := new.runs_done + 1;
      new.next_run  := public.schedule_date(new.start_date, new.frequency, new.runs_done);
    end loop;
  end if;
  return new;
end;
$$;

create trigger schedules_on_resume
before update on public.schedules
for each row execute function public.schedules_on_resume();

-- ---------- Permissions -----------------------------------------------

grant usage on schema public to authenticated;
grant select, update                 on public.families       to authenticated;
grant select, update, delete         on public.family_members to authenticated;
grant select, insert, update, delete on public.children       to authenticated;
grant select, insert, update, delete on public.schedules      to authenticated;
grant select, insert, update, delete on public.transactions   to authenticated;

revoke execute on function public.create_family(text, text, text)    from public, anon;
revoke execute on function public.join_family(text, text)            from public, anon;
revoke execute on function public.regenerate_join_code(uuid)         from public, anon;
revoke execute on function public.process_due_schedules()            from public, anon;
grant  execute on function public.create_family(text, text, text)    to authenticated;
grant  execute on function public.join_family(text, text)            to authenticated;
grant  execute on function public.regenerate_join_code(uuid)         to authenticated;
grant  execute on function public.process_due_schedules()            to authenticated;
grant  execute on function public.is_family_member(uuid)             to authenticated;
grant  execute on function public.schedule_date(date, text, integer) to authenticated;

-- ---------- Live updates (so both parents see changes instantly) ------

alter publication supabase_realtime add table
  public.transactions, public.children, public.schedules, public.family_members, public.families;
