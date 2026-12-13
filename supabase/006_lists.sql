-- =====================================================================
-- Update 006: family lists for parents — to-dos, groceries, wish lists.
-- Run once in Supabase SQL Editor, after 005_buckets.sql.
-- =====================================================================

create table public.list_items (
  id           uuid primary key default gen_random_uuid(),
  family_id    uuid not null references public.families(id) on delete cascade,
  list         text not null check (list in ('todo', 'groceries', 'wishlist')),
  title        text not null check (char_length(title) between 1 and 120),
  note         text check (char_length(note) <= 500),
  -- Groceries: "2", "1 kg"…
  quantity     text check (char_length(quantity) <= 30),
  -- To-dos: when, and which parent (null = anyone).
  due_on       date,
  assigned_to  uuid references auth.users(id) on delete set null,
  -- Wish lists: who wants it (a child, or null = the family), rough price, link.
  for_child    uuid references public.children(id) on delete cascade,
  for_member   uuid references auth.users(id) on delete set null,
  price_cents  integer check (price_cents is null or price_cents >= 0),
  url          text check (url is null or url ~* '^https?://'),
  done         boolean not null default false,
  done_at      timestamptz,
  done_by      uuid references auth.users(id) on delete set null,
  created_by   uuid references auth.users(id) on delete set null default auth.uid(),
  created_at   timestamptz not null default now()
);

create index list_items_family_idx on public.list_items (family_id, list, done);

alter table public.list_items enable row level security;

-- Parents only: kids' accounts can't see or change family lists.
create policy "parents see lists"    on public.list_items for select to authenticated using (public.is_family_parent(family_id));
create policy "parents add to lists" on public.list_items for insert to authenticated with check (public.is_family_parent(family_id));
create policy "parents edit lists"   on public.list_items for update to authenticated using (public.is_family_parent(family_id)) with check (public.is_family_parent(family_id));
create policy "parents remove items" on public.list_items for delete to authenticated using (public.is_family_parent(family_id));

grant select, insert, update, delete on public.list_items to authenticated;

alter publication supabase_realtime add table public.list_items;

notify pgrst, 'reload schema';
