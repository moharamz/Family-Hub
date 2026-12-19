-- =====================================================================
-- Update 015: categories on the Groceries list.
-- Run once in Supabase SQL Editor, after 014_chat_privacy_every_kid.sql.
-- Items with no category show under "Other".
-- =====================================================================

alter table public.list_items add column if not exists category text
  check (category is null or category in ('breads', 'produce', 'dairy', 'frozen', 'snacks', 'clothes'));

notify pgrst, 'reload schema';
