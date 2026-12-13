-- =====================================================================
-- Update 008: safer family invites + members list.
--   * Invite codes are long, random, expire after 24 hours and work once.
--   * Wrong guesses are limited (5 per account per hour).
--   * Parents can no longer set the code by hand.
--   * Nobody can delete their own membership (kids could unlink themselves);
--     parents remove other parents with remove_member().
--   * Kid accounts can never create or join a family.
-- Run once in Supabase SQL Editor, after 007_account_references.sql.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------- Strong codes ----------------------------------------------------
-- 10 characters from 31 easy-to-read symbols (no 0/O, 1/I/L): ~800 trillion options.
create or replace function public.new_join_code()
returns text
language plpgsql volatile security definer set search_path = public, extensions
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  bytes bytea := extensions.gen_random_bytes(10);
  code text := '';
begin
  for i in 0..9 loop
    code := code || substr(alphabet, (get_byte(bytes, i) % 31) + 1, 1);
  end loop;
  return code;
end;
$$;
revoke execute on function public.new_join_code() from public, anon, authenticated;

alter table public.families add column if not exists join_code_expires_at timestamptz;

-- Every existing code stops working now. Parents make a fresh one when needed.
update public.families set join_code = public.new_join_code(), join_code_expires_at = now();
alter table public.families alter column join_code set default public.new_join_code();

-- Parents may change the family's name, currency and time zone — not the code.
revoke update on public.families from authenticated;
grant update (name, currency, timezone) on public.families to authenticated;

-- A kid account is one with the reserved placeholder email.
create or replace function public.is_kid_account()
returns boolean
language sql stable security definer set search_path = public
as $$
  select coalesce(auth.jwt() ->> 'email', '') like '%@kids.family-hub.invalid'
      or exists (select 1 from public.family_members where user_id = auth.uid() and role = 'child');
$$;
revoke execute on function public.is_kid_account() from public, anon;
grant  execute on function public.is_kid_account() to authenticated;

-- ---------- Making a code ----------------------------------------------------

create or replace function public.regenerate_join_code(p_family uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare code text := public.new_join_code();
begin
  if not public.is_family_parent(p_family) then raise exception 'Only parents can do that'; end if;
  update public.families
     set join_code = code, join_code_expires_at = now() + interval '24 hours'
   where id = p_family;
  return code;
end;
$$;

create or replace function public.cancel_join_code(p_family uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_family_parent(p_family) then raise exception 'Only parents can do that'; end if;
  update public.families set join_code = public.new_join_code(), join_code_expires_at = now() where id = p_family;
end;
$$;
revoke execute on function public.cancel_join_code(uuid) from public, anon;
grant  execute on function public.cancel_join_code(uuid) to authenticated;

-- ---------- Joining, with limited guesses ------------------------------------

create table if not exists public.join_attempts (
  id         bigint generated always as identity primary key,
  user_id    uuid not null,
  ok         boolean not null,
  created_at timestamptz not null default now()
);
create index if not exists join_attempts_user_idx on public.join_attempts (user_id, created_at);
alter table public.join_attempts enable row level security; -- no policies: only the functions below use it
revoke all on public.join_attempts from anon, authenticated;

-- Returns {"family_id": …} on success or {"error": "…"} — a wrong guess must be
-- recorded, so it can't be an exception (that would undo the record).
drop function if exists public.join_family(text, text);
create function public.join_family(p_code text, p_display_name text)
returns jsonb
language plpgsql security definer set search_path = public
as $$
declare
  fid uuid;
  code text := upper(regexp_replace(coalesce(p_code, ''), '[^A-Za-z0-9]', '', 'g'));
begin
  if auth.uid() is null then return jsonb_build_object('error', 'Please sign in first'); end if;
  if public.is_kid_account() then return jsonb_build_object('error', 'Kid accounts can’t join as a parent'); end if;
  if char_length(trim(coalesce(p_display_name, ''))) = 0 then return jsonb_build_object('error', 'Please enter your name'); end if;

  if (select count(*) from public.join_attempts
      where user_id = auth.uid() and not ok and created_at > now() - interval '1 hour') >= 5 then
    return jsonb_build_object('error', 'Too many wrong codes. Please wait an hour and try again.');
  end if;
  -- Brake for many accounts guessing at once.
  if (select count(*) from public.join_attempts
      where not ok and created_at > now() - interval '10 minutes') >= 200 then
    return jsonb_build_object('error', 'Joining is paused for a few minutes. Please try again shortly.');
  end if;

  select id into fid from public.families
   where join_code = code and join_code_expires_at > now()
   for update;

  if fid is null then
    insert into public.join_attempts (user_id, ok) values (auth.uid(), false);
    return jsonb_build_object('error', 'That code isn’t right or has expired. Ask for a new one.');
  end if;

  insert into public.family_members (family_id, user_id, display_name)
  values (fid, auth.uid(), trim(p_display_name))
  on conflict (family_id, user_id) do nothing;

  -- One use only.
  update public.families set join_code = public.new_join_code(), join_code_expires_at = now() where id = fid;
  insert into public.join_attempts (user_id, ok) values (auth.uid(), true);
  return jsonb_build_object('family_id', fid);
end;
$$;
revoke execute on function public.join_family(text, text) from public, anon;
grant  execute on function public.join_family(text, text) to authenticated;

-- Kid accounts can't start families either.
create or replace function public.create_family(p_name text, p_display_name text, p_currency text default 'GBP', p_timezone text default 'UTC')
returns uuid
language plpgsql security definer set search_path = public
as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if public.is_kid_account() then raise exception 'Kid accounts can’t start a family'; end if;
  insert into public.families (name, currency, timezone, created_by)
  values (trim(p_name), upper(trim(p_currency)), coalesce(nullif(p_timezone, ''), 'UTC'), auth.uid())
  returning id into fid;
  insert into public.family_members (family_id, user_id, display_name)
  values (fid, auth.uid(), trim(p_display_name));
  return fid;
end;
$$;

-- ---------- Members -----------------------------------------------------------

-- No more removing yourself directly (kids could unlink themselves).
drop policy if exists "leave family" on public.family_members;
revoke delete on public.family_members from authenticated;

-- A parent removes another parent. Kids are removed with their login on the child's page.
create or replace function public.remove_member(p_family uuid, p_user uuid)
returns void
language plpgsql security definer set search_path = public
as $$
begin
  if not public.is_family_parent(p_family) then raise exception 'Only parents can do that'; end if;
  if p_user = auth.uid() then raise exception 'You can’t remove yourself'; end if;
  if not exists (select 1 from public.family_members where family_id = p_family and user_id = p_user and role = 'parent') then
    raise exception 'That person isn’t a parent in this family';
  end if;
  delete from public.family_members where family_id = p_family and user_id = p_user;
end;
$$;
revoke execute on function public.remove_member(uuid, uuid) from public, anon;
grant  execute on function public.remove_member(uuid, uuid) to authenticated;

notify pgrst, 'reload schema';
