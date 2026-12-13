-- =====================================================================
-- Update 005: withdrawals (penalty or purchase) and money buckets.
-- Run once in Supabase SQL Editor, after 004_checklist.sql.
-- =====================================================================

-- ---------- Buckets ------------------------------------------------------
-- Parents create the buckets (e.g. Spending, Charity, Savings) for the whole
-- family. Each child decides how much of their money goes in each.

create table public.buckets (
  id                uuid primary key default gen_random_uuid(),
  family_id         uuid not null references public.families(id) on delete cascade,
  name              text not null check (char_length(name) between 1 and 40),
  emoji             text not null default '🫙',
  -- false = kids can put money in but only a parent can take it out (e.g. Savings).
  kid_can_withdraw  boolean not null default true,
  sort              integer not null default 0,
  created_at        timestamptz not null default now(),
  unique (id, family_id)
);

-- Money moving between "not in a bucket" (null) and buckets.
create table public.bucket_moves (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  child_id     uuid not null,
  from_bucket  uuid,
  to_bucket    uuid,
  amount_cents integer not null check (amount_cents > 0),
  created_by   uuid references auth.users(id) default auth.uid(),
  created_at   timestamptz not null default now(),
  foreign key (child_id, family_id) references public.children(id, family_id) on delete cascade,
  -- Deleting a bucket returns its money to "not in a bucket".
  foreign key (from_bucket, family_id) references public.buckets(id, family_id) on delete set null (from_bucket),
  foreign key (to_bucket, family_id)   references public.buckets(id, family_id) on delete set null (to_bucket)
);

create index bucket_moves_child_idx on public.bucket_moves (child_id);

-- ---------- Withdrawals: penalty or purchase, optionally from a bucket ----

alter table public.transactions add column if not exists bucket_id uuid;
alter table public.transactions
  add constraint transactions_bucket_fk foreign key (bucket_id, family_id)
  references public.buckets(id, family_id) on delete set null (bucket_id);

-- Replace the old kind checks to allow 'purchase' (a withdrawal, like 'penalty').
do $$
declare c record;
begin
  for c in
    select conname from pg_constraint
    where conrelid = 'public.transactions'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) like '%kind%'
  loop
    execute format('alter table public.transactions drop constraint %I', c.conname);
  end loop;
end $$;

alter table public.transactions add constraint transactions_kind_check
  check (kind in ('allowance', 'topup', 'penalty', 'purchase', 'adjustment'));
alter table public.transactions add constraint transactions_sign_check check (
  (kind in ('penalty', 'purchase') and amount_cents < 0) or
  (kind in ('allowance', 'topup') and amount_cents > 0) or
  kind = 'adjustment'
);

-- ---------- Security -------------------------------------------------------

alter table public.buckets      enable row level security;
alter table public.bucket_moves enable row level security;

create policy "family sees buckets"    on public.buckets for select to authenticated using (public.is_family_member(family_id));
create policy "parents add buckets"    on public.buckets for insert to authenticated with check (public.is_family_parent(family_id));
create policy "parents edit buckets"   on public.buckets for update to authenticated using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
create policy "parents remove buckets" on public.buckets for delete to authenticated using (public.is_family_parent(family_id));

-- Moves are only made through move_money() below, which checks the amounts.
create policy "see bucket moves" on public.bucket_moves for select to authenticated using (public.can_see_child(family_id, child_id));

grant select, insert, update, delete on public.buckets to authenticated;
grant select on public.bucket_moves to authenticated;

-- ---------- Balances -------------------------------------------------------

create or replace function public.bucket_balance(p_child uuid, p_bucket uuid)
returns integer
language sql stable security definer set search_path = public
as $$
  select (
      coalesce((select sum(amount_cents) from public.bucket_moves where child_id = p_child and to_bucket = p_bucket), 0)
    - coalesce((select sum(amount_cents) from public.bucket_moves where child_id = p_child and from_bucket = p_bucket), 0)
    + coalesce((select sum(amount_cents) from public.transactions where child_id = p_child and bucket_id = p_bucket), 0)
  )::integer;
$$;

-- Money not in any bucket = total balance minus everything in buckets.
create or replace function public.unallocated_balance(p_child uuid)
returns integer
language sql stable security definer set search_path = public
as $$
  select (
      coalesce((select sum(amount_cents) from public.transactions where child_id = p_child), 0)
    - coalesce((select sum(public.bucket_balance(p_child, b.id))
                from public.buckets b join public.children c on c.family_id = b.family_id
                where c.id = p_child), 0)
  )::integer;
$$;

revoke execute on function public.bucket_balance(uuid, uuid)  from public, anon, authenticated;
revoke execute on function public.unallocated_balance(uuid)   from public, anon, authenticated;

-- ---------- Moving money (kids for themselves, parents for any child) ------

create or replace function public.move_money(p_child uuid, p_from uuid, p_to uuid, p_amount integer)
returns void
language plpgsql security definer set search_path = public
as $$
declare
  v_family uuid;
  v_is_kid boolean;
  v_from public.buckets;
  v_available integer;
begin
  select family_id into v_family from public.children where id = p_child for update; -- one move at a time per child
  if v_family is null then raise exception 'Child not found'; end if;

  v_is_kid := exists (select 1 from public.family_members where user_id = auth.uid() and child_id = p_child);
  if not v_is_kid and not public.is_family_parent(v_family) then
    raise exception 'You can only move your own money';
  end if;

  if p_amount is null or p_amount <= 0 then raise exception 'Enter an amount above zero'; end if;
  if p_from is not distinct from p_to then raise exception 'Pick two different places'; end if;
  if p_to is not null and not exists (select 1 from public.buckets where id = p_to and family_id = v_family) then
    raise exception 'Bucket not found';
  end if;

  if p_from is null then
    v_available := public.unallocated_balance(p_child);
  else
    select * into v_from from public.buckets where id = p_from and family_id = v_family;
    if v_from.id is null then raise exception 'Bucket not found'; end if;
    if v_is_kid and not v_from.kid_can_withdraw then
      raise exception 'Ask a parent to take money out of %', v_from.name;
    end if;
    v_available := public.bucket_balance(p_child, p_from);
  end if;

  if p_amount > v_available then
    raise exception 'Not enough money there (only %)', to_char(greatest(v_available, 0) / 100.0, 'FM999999990.00');
  end if;

  insert into public.bucket_moves (family_id, child_id, from_bucket, to_bucket, amount_cents)
  values (v_family, p_child, p_from, p_to, p_amount);
end;
$$;

revoke execute on function public.move_money(uuid, uuid, uuid, integer) from public, anon;
grant  execute on function public.move_money(uuid, uuid, uuid, integer) to authenticated;

-- ---------- Live updates ---------------------------------------------------

alter publication supabase_realtime add table public.buckets, public.bucket_moves;

notify pgrst, 'reload schema';
