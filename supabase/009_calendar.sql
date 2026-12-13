-- =====================================================================
-- Update 009: shared family calendar (parents), linked to the to-do list.
-- Times are the family's local wall-clock time (no time-zone maths).
-- Run once in Supabase SQL Editor, after 008_secure_invites.sql.
-- =====================================================================

create table public.events (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 120),
  start_date  date not null,
  end_date    date,                       -- for events over several days
  start_time  time,                       -- null = all day
  end_time    time,
  repeat      text not null default 'none' check (repeat in ('none', 'weekly', 'monthly', 'yearly')),
  repeat_until date,
  location    text check (char_length(location) <= 200),
  note        text check (char_length(note) <= 1000),
  -- Who it's for: children and/or parents. Both empty = the whole family.
  child_ids   uuid[] not null default '{}',
  member_ids  uuid[] not null default '{}',
  created_by  uuid references auth.users(id) on delete set null default auth.uid(),
  created_at  timestamptz not null default now(),
  check (end_date is null or end_date >= start_date),
  check (end_time is null or start_time is not null)
);

create index events_family_idx on public.events (family_id, start_date);

-- To-dos can belong to an event ("Buy a gift" for "Sam's party").
alter table public.list_items add column if not exists event_id uuid references public.events(id) on delete set null;

alter table public.events enable row level security;

create policy "parents see events"    on public.events for select to authenticated using (public.is_family_parent(family_id));
create policy "parents add events"    on public.events for insert to authenticated with check (public.is_family_parent(family_id));
create policy "parents edit events"   on public.events for update to authenticated using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
create policy "parents remove events" on public.events for delete to authenticated using (public.is_family_parent(family_id));

grant select, insert, update, delete on public.events to authenticated;

alter publication supabase_realtime add table public.events;

notify pgrst, 'reload schema';
