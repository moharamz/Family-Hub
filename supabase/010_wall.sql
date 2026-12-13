-- =====================================================================
-- Update 010: the family wall — text messages, emoji reactions, comments,
-- and automatic "wins". Parents AND kids can read and post.
-- Run once in Supabase SQL Editor, after 009_calendar.sql.
-- =====================================================================

create table public.posts (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  kind        text not null default 'message' check (kind in ('message', 'win')),
  author_id   uuid references auth.users(id) on delete set null default auth.uid(),
  body        text check (char_length(body) between 1 and 1000),
  -- Wins: which child, and the details the app turns into a sentence.
  child_id    uuid references public.children(id) on delete cascade,
  meta        jsonb,
  created_at  timestamptz not null default now(),
  check (kind = 'win' or body is not null)
);
create index posts_family_idx on public.posts (family_id, created_at desc);

create table public.post_comments (
  id          uuid primary key default gen_random_uuid(),
  family_id   uuid not null references public.families(id) on delete cascade,
  post_id     uuid not null references public.posts(id) on delete cascade,
  author_id   uuid references auth.users(id) on delete set null default auth.uid(),
  body        text not null check (char_length(body) between 1 and 500),
  created_at  timestamptz not null default now()
);
create index post_comments_post_idx on public.post_comments (post_id, created_at);

create table public.post_reactions (
  family_id   uuid not null references public.families(id) on delete cascade,
  post_id     uuid not null references public.posts(id) on delete cascade,
  user_id     uuid not null references auth.users(id) on delete cascade default auth.uid(),
  emoji       text not null check (emoji in ('❤️', '👍', '😂', '🎉', '😮', '🙏')),
  created_at  timestamptz not null default now(),
  primary key (post_id, user_id, emoji)
);

-- ---------- Security: the whole family (kids included) ----------------------

alter table public.posts          enable row level security;
alter table public.post_comments  enable row level security;
alter table public.post_reactions enable row level security;

create policy "family reads posts" on public.posts for select to authenticated using (public.is_family_member(family_id));
-- People only write plain messages as themselves; wins come from the database.
create policy "members post" on public.posts for insert to authenticated
  with check (public.is_family_member(family_id) and author_id = auth.uid() and kind = 'message' and child_id is null and meta is null);
create policy "own or parent deletes post" on public.posts for delete to authenticated
  using (public.is_family_member(family_id) and (author_id = auth.uid() or public.is_family_parent(family_id)));

create policy "family reads comments" on public.post_comments for select to authenticated using (public.is_family_member(family_id));
create policy "members comment" on public.post_comments for insert to authenticated
  with check (public.is_family_member(family_id) and author_id = auth.uid()
              and exists (select 1 from public.posts p where p.id = post_id and p.family_id = post_comments.family_id));
create policy "own or parent deletes comment" on public.post_comments for delete to authenticated
  using (public.is_family_member(family_id) and (author_id = auth.uid() or public.is_family_parent(family_id)));

create policy "family reads reactions" on public.post_reactions for select to authenticated using (public.is_family_member(family_id));
create policy "members react" on public.post_reactions for insert to authenticated
  with check (public.is_family_member(family_id) and user_id = auth.uid()
              and exists (select 1 from public.posts p where p.id = post_id and p.family_id = post_reactions.family_id));
create policy "remove own reaction" on public.post_reactions for delete to authenticated using (user_id = auth.uid());

-- No editing — post again instead. Only these columns can be filled in.
revoke all on public.posts, public.post_comments, public.post_reactions from anon, authenticated;
grant select, delete on public.posts, public.post_comments to authenticated;
grant insert (family_id, body) on public.posts to authenticated;
grant insert (family_id, post_id, body) on public.post_comments to authenticated;
grant select, delete on public.post_reactions to authenticated;
grant insert (family_id, post_id, emoji) on public.post_reactions to authenticated;

-- ---------- Automatic wins ---------------------------------------------------

-- The checklist week containing a day: starts on pay day's weekday, else Monday.
create or replace function public.checklist_week_start(p_child uuid, p_day date)
returns date
language sql stable security definer set search_path = public
as $$
  select p_day - ((extract(dow from p_day)::int
                    - coalesce((select extract(dow from s.start_date)::int from public.schedules s
                                where s.child_id = p_child and s.active and s.uses_checklist limit 1), 1)
                    + 7) % 7);
$$;

-- ✅ Every task done for the week.
create or replace function public.win_on_check()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare
  wk date := public.checklist_week_start(new.child_id, new.on_date);
  sc record;
  ch public.children;
begin
  select * into sc from public.checklist_score(new.child_id, wk, wk + 6);
  select * into ch from public.children where id = new.child_id;
  if sc.expected > 0 and sc.done = sc.expected and not exists (
    select 1 from public.posts
    where child_id = new.child_id and kind = 'win' and meta ->> 'type' = 'checklist' and meta ->> 'week' = wk::text
  ) then
    insert into public.posts (family_id, kind, author_id, child_id, meta)
    values (new.family_id, 'win', null, new.child_id,
            jsonb_build_object('type', 'checklist', 'week', wk, 'tasks', sc.expected, 'name', ch.name, 'child_emoji', ch.emoji));
  end if;
  return new;
end;
$$;
create trigger task_checks_win after insert on public.task_checks for each row execute function public.win_on_check();

-- 🐷 A kid puts their own money into a bucket.
create or replace function public.win_on_bucket()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare b public.buckets; ch public.children;
begin
  if new.to_bucket is null or new.from_bucket is not null then return new; end if;
  if not exists (select 1 from public.family_members where user_id = new.created_by and child_id = new.child_id) then
    return new; -- only when the child did it themselves
  end if;
  select * into b from public.buckets where id = new.to_bucket;
  select * into ch from public.children where id = new.child_id;
  insert into public.posts (family_id, kind, author_id, child_id, meta)
  values (new.family_id, 'win', null, new.child_id,
          jsonb_build_object('type', 'bucket', 'amount_cents', new.amount_cents, 'bucket', b.name, 'emoji', b.emoji, 'name', ch.name, 'child_emoji', ch.emoji));
  return new;
end;
$$;
create trigger bucket_moves_win after insert on public.bucket_moves for each row execute function public.win_on_bucket();

-- 💰 Checklist pocket money paid for a great week (80%+).
create or replace function public.win_on_payday()
returns trigger
language plpgsql security definer set search_path = public
as $$
declare sc record; ch public.children;
begin
  if new.kind <> 'allowance' or new.schedule_id is null then return new; end if;
  if not exists (select 1 from public.schedules where id = new.schedule_id and uses_checklist) then return new; end if;
  select * into sc from public.checklist_score(new.child_id, new.occurred_on - 7, new.occurred_on - 1);
  select * into ch from public.children where id = new.child_id;
  if sc.expected > 0 and sc.done * 100 >= sc.expected * 80 then
    insert into public.posts (family_id, kind, author_id, child_id, meta)
    values (new.family_id, 'win', null, new.child_id,
            jsonb_build_object('type', 'payday', 'amount_cents', new.amount_cents,
                               'pct', round(100.0 * sc.done / sc.expected), 'name', ch.name, 'child_emoji', ch.emoji));
  end if;
  return new;
end;
$$;
create trigger transactions_win after insert on public.transactions for each row execute function public.win_on_payday();

revoke execute on function public.checklist_week_start(uuid, date) from public, anon, authenticated;
revoke execute on function public.win_on_check()  from public, anon, authenticated;
revoke execute on function public.win_on_bucket() from public, anon, authenticated;
revoke execute on function public.win_on_payday() from public, anon, authenticated;

-- ---------- Live updates -------------------------------------------------------

alter publication supabase_realtime add table public.posts, public.post_comments, public.post_reactions;

notify pgrst, 'reload schema';
