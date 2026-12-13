-- =====================================================================
-- Update 004: weekly checklists (homework, chores, behaviour) that scale
-- weekly pocket money by the % of tasks completed.
-- Run once in Supabase SQL Editor, after 003_kid_logins.sql.
-- =====================================================================

create table public.tasks (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  child_id     uuid not null,
  title        text not null check (char_length(title) between 1 and 80),
  category     text not null default 'chores' check (category in ('homework', 'chores', 'behaviour', 'other')),
  -- Days it is due: 0 = Sunday ... 6 = Saturday. NULL = once a week (any day).
  days         smallint[] check (days is null or (cardinality(days) between 1 and 7 and days <@ array[0,1,2,3,4,5,6]::smallint[])),
  starts_on    date not null default current_date,
  archived_on  date,
  created_by   uuid references auth.users(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  foreign key (child_id, family_id) references public.children(id, family_id) on delete cascade
);

create table public.task_checks (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  child_id    uuid not null,
  task_id     uuid not null references public.tasks(id) on delete cascade,
  on_date     date not null,
  checked_by  uuid references auth.users(id) default auth.uid(),
  created_at  timestamptz not null default now(),
  unique (task_id, on_date),
  foreign key (child_id, family_id) references public.children(id, family_id) on delete cascade
);

create index tasks_child_idx       on public.tasks (child_id);
create index task_checks_child_idx on public.task_checks (child_id, on_date);

-- Weekly pocket money can be linked to the checklist.
alter table public.schedules add column if not exists uses_checklist boolean not null default false;
alter table public.schedules drop constraint if exists checklist_weekly_only;
alter table public.schedules add constraint checklist_weekly_only check (not uses_checklist or frequency = 'weekly');

-- ---------- Security: parents manage, kids can only look at their own --

alter table public.tasks       enable row level security;
alter table public.task_checks enable row level security;

create policy "see tasks"            on public.tasks for select to authenticated using (public.can_see_child(family_id, child_id));
create policy "parents add tasks"    on public.tasks for insert to authenticated with check (public.is_family_parent(family_id));
create policy "parents edit tasks"   on public.tasks for update to authenticated using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
create policy "parents remove tasks" on public.tasks for delete to authenticated using (public.is_family_parent(family_id));

create policy "see checks"            on public.task_checks for select to authenticated using (public.can_see_child(family_id, child_id));
create policy "parents add checks"    on public.task_checks for insert to authenticated with check (public.is_family_parent(family_id));
create policy "parents remove checks" on public.task_checks for delete to authenticated using (public.is_family_parent(family_id));

grant select, insert, update, delete on public.tasks       to authenticated;
grant select, insert, delete         on public.task_checks to authenticated;

-- ---------- Scoring ----------------------------------------------------

-- How many task "slots" were due between two dates, and how many were ticked.
-- Day-based tasks: one slot per due day while the task existed.
-- Once-a-week tasks: one slot for the period.
create or replace function public.checklist_score(p_child uuid, p_from date, p_to date, out done integer, out expected integer)
language sql stable security definer set search_path = public
as $$
  with t as (
    select * from public.tasks
    where child_id = p_child
      and starts_on <= p_to
      and (archived_on is null or archived_on > p_from)
  ),
  d as (
    select generate_series(p_from, p_to, interval '1 day')::date as day
  ),
  slots as (
    select t.id as task_id, d.day
    from t join d
      on t.days is not null
     and extract(dow from d.day)::smallint = any (t.days)
     and d.day >= t.starts_on
     and (t.archived_on is null or d.day < t.archived_on)
  ),
  weekly as (
    select t.id from t where t.days is null
  )
  select
    ((select count(*) from slots s join public.task_checks c on c.task_id = s.task_id and c.on_date = s.day)
     + (select count(*) from weekly w
        where exists (select 1 from public.task_checks c where c.task_id = w.id and c.on_date between p_from and p_to)))::integer,
    ((select count(*) from slots) + (select count(*) from weekly))::integer;
$$;

revoke execute on function public.checklist_score(uuid, date, date) from public, anon, authenticated;

-- ---------- Pay-outs: checklist-linked schedules pay a % of the amount ---

create or replace function public.process_due_schedules()
returns integer
language plpgsql security definer set search_path = public
as $$
declare
  s record;
  paid integer := 0;
  run_date date;
  today date;
  base_note text;
  pay integer;
  note text;
  v_done integer;
  v_expected integer;
begin
  for s in
    select * from public.schedules
    where active
      and next_run <= public.family_today(family_id)
      and (auth.uid() is null or public.is_family_member(family_id))
    for update skip locked
  loop
    today := public.family_today(s.family_id);
    base_note := coalesce(nullif(s.note, ''), 'Pocket money');
    run_date := s.next_run;
    while run_date <= today loop
      pay := s.amount_cents;
      note := base_note;
      if s.uses_checklist then
        -- Pays for the 7 days before pay day.
        select cs.done, cs.expected into v_done, v_expected
        from public.checklist_score(s.child_id, run_date - 7, run_date - 1) cs;
        if v_expected > 0 then
          pay := round(s.amount_cents::numeric * v_done / v_expected);
          note := format('%s · %s/%s tasks (%s%%)', base_note, v_done, v_expected, round(100.0 * v_done / v_expected));
        else
          note := base_note || ' · no tasks set';
        end if;
      end if;
      if pay > 0 then
        insert into public.transactions (family_id, child_id, amount_cents, kind, note, schedule_id, occurred_on, created_by)
        values (s.family_id, s.child_id, pay, 'allowance', note, s.id, run_date, s.created_by);
        paid := paid + 1;
      end if;
      s.runs_done := s.runs_done + 1;
      run_date := public.schedule_date(s.start_date, s.frequency, s.runs_done);
    end loop;
    update public.schedules set runs_done = s.runs_done, next_run = run_date where id = s.id;
  end loop;
  return paid;
end;
$$;

-- ---------- Live updates ------------------------------------------------

alter publication supabase_realtime add table public.tasks, public.task_checks;

notify pgrst, 'reload schema';
