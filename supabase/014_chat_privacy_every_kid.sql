-- =====================================================================
-- Update 014: parents can read a chat with kids in it only when EVERY kid
-- in that chat has "parents can read" switched on. Turning one kid's switch
-- off keeps all of that kid's chats private, including ones with siblings.
-- Run once in Supabase SQL Editor, after 013_chats.sql.
-- =====================================================================

create or replace function public.can_read_chat(cid uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select public.is_chat_member(cid) or exists (
    select 1
    from public.chats c
    where c.id = cid
      and public.is_family_parent(c.family_id)
      -- at least one kid in the chat...
      and exists (
        select 1 from public.chat_members cm
        join public.family_members fm on fm.user_id = cm.user_id and fm.family_id = c.family_id and fm.role = 'child'
        where cm.chat_id = c.id
      )
      -- ...and no kid in it who has switched parents off.
      and not exists (
        select 1 from public.chat_members cm
        join public.family_members fm on fm.user_id = cm.user_id and fm.family_id = c.family_id and fm.role = 'child'
        join public.children ch on ch.id = fm.child_id
        where cm.chat_id = c.id and not ch.chats_supervised
      )
  );
$$;

notify pgrst, 'reload schema';
