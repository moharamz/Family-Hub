-- =====================================================================
-- Update 003: kid logins (username + PIN, view-only, own money only)
-- Run once in Supabase SQL Editor, after 002_timezone.sql.
-- =====================================================================

-- A kid's account is a family member with role 'child', linked to their child card.
alter table public.family_members
  add column if not exists child_id uuid references public.children(id) on delete cascade,
  add column if not exists username text unique;

alter table public.family_members drop constraint if exists kid_has_child;
alter table public.family_members
  add constraint kid_has_child check ((role = 'child') = (child_id is not null));

-- ---------- Helpers ---------------------------------------------------

create or replace function public.is_family_parent(fid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.family_members
    where family_id = fid and user_id = auth.uid() and role = 'parent'
  );
$$;

-- Parents see every child; a kid sees only their own card.
create or replace function public.can_see_child(fid uuid, cid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.family_members
    where family_id = fid and user_id = auth.uid()
      and (role = 'parent' or child_id = cid)
  );
$$;

-- Family name / currency for kids (they can't read the family row, which holds the join code).
create or replace function public.family_basics(p_family uuid)
returns table (id uuid, name text, currency text, timezone text)
language sql stable security definer set search_path = public
as $$
  select f.id, f.name, f.currency, f.timezone
  from public.families f
  where f.id = p_family and public.is_family_member(p_family);
$$;

-- ---------- Policies: parents do everything, kids only read their own -

drop policy if exists "members read family"   on public.families;
drop policy if exists "members update family" on public.families;
create policy "parents read family"   on public.families for select to authenticated using (public.is_family_parent(id));
create policy "parents update family" on public.families for update to authenticated using (public.is_family_parent(id)) with check (public.is_family_parent(id));

-- Members may only change their own display name (never their role).
drop policy if exists "edit own membership" on public.family_members;
drop policy if exists "edit own name"       on public.family_members;
create policy "edit own name" on public.family_members for update to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
revoke update on public.family_members from authenticated;
grant update (display_name) on public.family_members to authenticated;

drop policy if exists "members manage children" on public.children;
create policy "see children"            on public.children for select to authenticated using (public.can_see_child(family_id, id));
create policy "parents add children"    on public.children for insert to authenticated with check (public.is_family_parent(family_id));
create policy "parents edit children"   on public.children for update to authenticated using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
create policy "parents remove children" on public.children for delete to authenticated using (public.is_family_parent(family_id));

drop policy if exists "members manage schedules" on public.schedules;
create policy "see schedules"            on public.schedules for select to authenticated using (public.can_see_child(family_id, child_id));
create policy "parents add schedules"    on public.schedules for insert to authenticated with check (public.is_family_parent(family_id));
create policy "parents edit schedules"   on public.schedules for update to authenticated using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
create policy "parents remove schedules" on public.schedules for delete to authenticated using (public.is_family_parent(family_id));

drop policy if exists "members manage transactions" on public.transactions;
create policy "see transactions"            on public.transactions for select to authenticated using (public.can_see_child(family_id, child_id));
create policy "parents add transactions"    on public.transactions for insert to authenticated with check (public.is_family_parent(family_id));
create policy "parents edit transactions"   on public.transactions for update to authenticated using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
create policy "parents remove transactions" on public.transactions for delete to authenticated using (public.is_family_parent(family_id));

-- ---------- Actions: parent-only where it matters ---------------------

create or replace function public.regenerate_join_code(p_family uuid)
returns text
language plpgsql security definer set search_path = public
as $$
declare code text;
begin
  if not public.is_family_parent(p_family) then raise exception 'Only parents can do that'; end if;
  code := upper(substr(md5(random()::text || clock_timestamp()::text), 1, 8));
  update public.families set join_code = code where id = p_family;
  return code;
end;
$$;

-- Kid accounts can never join a family as a parent.
create or replace function public.join_family(p_code text, p_display_name text)
returns uuid
language plpgsql security definer set search_path = public
as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if exists (select 1 from public.family_members where user_id = auth.uid() and role = 'child') then
    raise exception 'Kid accounts can''t join as a parent';
  end if;
  select id into fid from public.families where join_code = upper(trim(p_code));
  if fid is null then raise exception 'That family code was not found'; end if;
  insert into public.family_members (family_id, user_id, display_name)
  values (fid, auth.uid(), trim(p_display_name))
  on conflict (family_id, user_id) do nothing;
  return fid;
end;
$$;

revoke execute on function public.is_family_parent(uuid)     from public, anon;
revoke execute on function public.can_see_child(uuid, uuid)  from public, anon;
revoke execute on function public.family_basics(uuid)        from public, anon;
grant  execute on function public.is_family_parent(uuid)     to authenticated;
grant  execute on function public.can_see_child(uuid, uuid)  to authenticated;
grant  execute on function public.family_basics(uuid)        to authenticated;

notify pgrst, 'reload schema';
