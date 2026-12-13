-- =====================================================================
-- Update 013: family chats — one-to-one and group messages.
-- Parents can read the chats of a kid whose switch is on (default on).
-- Run once in Supabase SQL Editor, after 012_push_timeout.sql.
-- =====================================================================

-- The per-kid switch. Parents change it (they can already edit children).
alter table public.children add column if not exists chats_supervised boolean not null default true;

create table public.chats (
  id               uuid primary key default gen_random_uuid(),
  family_id        uuid not null references public.families(id) on delete cascade,
  name             text check (name is null or char_length(name) between 1 and 40),
  is_group         boolean not null default false,
  created_by       uuid references auth.users(id) on delete set null default auth.uid(),
  created_at       timestamptz not null default now(),
  last_message_at  timestamptz not null default now()
);
create index chats_family_idx on public.chats (family_id, last_message_at desc);

create table public.chat_members (
  chat_id       uuid not null references public.chats(id) on delete cascade,
  family_id     uuid not null references public.families(id) on delete cascade,
  user_id       uuid not null references auth.users(id) on delete cascade,
  last_read_at  timestamptz not null default now(),
  muted         boolean not null default false,
  joined_at     timestamptz not null default now(),
  primary key (chat_id, user_id)
);
create index chat_members_user_idx on public.chat_members (user_id);

create table public.messages (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  chat_id      uuid not null references public.chats(id) on delete cascade,
  author_id    uuid references auth.users(id) on delete set null default auth.uid(),
  body         text not null check (char_length(body) between 1 and 2000),
  created_at   timestamptz not null default now(),
  notified_at  timestamptz
);
create index messages_chat_idx on public.messages (chat_id, created_at);

-- ---------- Who can read what -----------------------------------------------

create or replace function public.is_chat_member(cid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (select 1 from public.chat_members where chat_id = cid and user_id = auth.uid());
$$;

-- Members read their chats. Parents also read any chat that has a kid whose switch is on.
create or replace function public.can_read_chat(cid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_chat_member(cid) or exists (
    select 1
    from public.chats c
    join public.chat_members cm on cm.chat_id = c.id
    join public.family_members fm on fm.user_id = cm.user_id and fm.family_id = c.family_id and fm.role = 'child'
    join public.children ch on ch.id = fm.child_id and ch.chats_supervised
    where c.id = cid and public.is_family_parent(c.family_id)
  );
$$;

revoke execute on function public.is_chat_member(uuid) from public, anon;
revoke execute on function public.can_read_chat(uuid)  from public, anon;
grant  execute on function public.is_chat_member(uuid) to authenticated;
grant  execute on function public.can_read_chat(uuid)  to authenticated;

alter table public.chats        enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages     enable row level security;

create policy "read chats"   on public.chats        for select to authenticated using (public.can_read_chat(id));
create policy "read members" on public.chat_members for select to authenticated using (public.can_read_chat(chat_id));
create policy "update own membership" on public.chat_members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "read messages" on public.messages for select to authenticated using (public.can_read_chat(chat_id));
-- Only people in the chat can write in it (reading parents can't).
create policy "members send" on public.messages for insert to authenticated
  with check (author_id = auth.uid() and public.is_chat_member(chat_id)
              and exists (select 1 from public.chats c where c.id = chat_id and c.family_id = messages.family_id));
create policy "delete own message" on public.messages for delete to authenticated using (author_id = auth.uid());

revoke all on public.chats, public.chat_members, public.messages from anon, authenticated;
grant select on public.chats, public.chat_members, public.messages to authenticated;
grant update (last_read_at, muted) on public.chat_members to authenticated;
grant insert (family_id, chat_id, body) on public.messages to authenticated;
grant delete on public.messages to authenticated;

-- ---------- Starting a chat ---------------------------------------------------

-- p_others: everyone to chat with (not including yourself). One person and no
-- name = a one-to-one chat, reused if it already exists.
create or replace function public.start_chat(p_others uuid[], p_name text default null)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare
  fid uuid;
  people uuid[];
  cid uuid;
  nm text := nullif(trim(coalesce(p_name, '')), '');
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  select family_id into fid from public.family_members where user_id = auth.uid() order by joined_at limit 1;
  if fid is null then raise exception 'Not in a family'; end if;

  select array_agg(distinct u) into people from unnest(p_others) u where u <> auth.uid();
  if people is null or cardinality(people) = 0 then raise exception 'Pick someone to chat with'; end if;
  if exists (select 1 from unnest(people) u
             where not exists (select 1 from public.family_members where family_id = fid and user_id = u)) then
    raise exception 'Everyone in a chat must be in your family';
  end if;

  if cardinality(people) = 1 and nm is null then
    select c.id into cid
    from public.chats c
    where c.family_id = fid and not c.is_group
      and exists (select 1 from public.chat_members where chat_id = c.id and user_id = auth.uid())
      and exists (select 1 from public.chat_members where chat_id = c.id and user_id = people[1])
    limit 1;
    if cid is not null then return cid; end if;
  end if;

  insert into public.chats (family_id, name, is_group, created_by)
  values (fid, nm, cardinality(people) > 1 or nm is not null, auth.uid())
  returning id into cid;

  insert into public.chat_members (chat_id, family_id, user_id)
  select cid, fid, u from unnest(people || auth.uid()) u;
  return cid;
end;
$$;
revoke execute on function public.start_chat(uuid[], text) from public, anon;
grant  execute on function public.start_chat(uuid[], text) to authenticated;

-- Leave a group chat (one-to-one chats stay).
create or replace function public.leave_chat(p_chat uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not exists (select 1 from public.chats where id = p_chat and is_group) then raise exception 'Only group chats can be left'; end if;
  delete from public.chat_members where chat_id = p_chat and user_id = auth.uid();
  delete from public.chats c where c.id = p_chat and not exists (select 1 from public.chat_members where chat_id = c.id);
end;
$$;
revoke execute on function public.leave_chat(uuid) from public, anon;
grant  execute on function public.leave_chat(uuid) to authenticated;

-- ---------- Keeping chats in order, and phone alerts --------------------------

create or replace function public.touch_chat()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  update public.chats set last_message_at = new.created_at where id = new.chat_id;
  update public.chat_members set last_read_at = new.created_at where chat_id = new.chat_id and user_id = new.author_id;
  return new;
end;
$$;
revoke execute on function public.touch_chat() from public, anon, authenticated;
create trigger messages_touch after insert on public.messages for each row execute function public.touch_chat();
create trigger messages_push  after insert on public.messages for each row execute function public.ping_push();

alter publication supabase_realtime add table public.chats, public.chat_members, public.messages;

notify pgrst, 'reload schema';
