-- =====================================================================
-- Update 011: phone alerts for the family wall (posts, wins, comments).
-- Run once in Supabase SQL Editor, after 010_wall.sql.
--
-- When a post or comment is added, the database pings FamOps's server with
-- just its id. The server looks the row up itself and alerts each one once
-- (notified_at), so a ping can't be faked into sending anything new.
-- =====================================================================

create extension if not exists pg_net;

-- One row per phone/browser that switched alerts on.
create table public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references auth.users(id) on delete cascade,
  family_id   uuid not null references public.families(id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);
create index push_subscriptions_family_idx on public.push_subscriptions (family_id);

alter table public.push_subscriptions enable row level security;
create policy "see own devices" on public.push_subscriptions for select to authenticated using (user_id = auth.uid());
create policy "remove own devices" on public.push_subscriptions for delete to authenticated using (user_id = auth.uid());
revoke all on public.push_subscriptions from anon, authenticated;
grant select, delete on public.push_subscriptions to authenticated;

-- Switch alerts on for this device. A device belongs to whoever switched it on last.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text)
returns void
language plpgsql security definer set search_path = public
as $$
declare fid uuid;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  if p_endpoint !~ '^https://' or char_length(p_endpoint) > 1000 then raise exception 'Bad device address'; end if;
  select family_id into fid from public.family_members where user_id = auth.uid() order by joined_at limit 1;
  if fid is null then raise exception 'Not in a family'; end if;
  insert into public.push_subscriptions (endpoint, user_id, family_id, p256dh, auth)
  values (p_endpoint, auth.uid(), fid, p_p256dh, p_auth)
  on conflict (endpoint) do update
    set user_id = excluded.user_id, family_id = excluded.family_id,
        p256dh = excluded.p256dh, auth = excluded.auth, created_at = now();
end;
$$;
revoke execute on function public.save_push_subscription(text, text, text) from public, anon;
grant  execute on function public.save_push_subscription(text, text, text) to authenticated;

-- Each post/comment is alerted at most once.
alter table public.posts         add column if not exists notified_at timestamptz;
alter table public.post_comments add column if not exists notified_at timestamptz;

-- Ping the server (in the background; never slows down or blocks the post).
create or replace function public.ping_push()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://famops-app.vercel.app/api/notify',
    body := jsonb_build_object('table', tg_table_name, 'id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb
  );
  return new;
exception when others then
  return new; -- alerts are a nice-to-have: never lose a post over them
end;
$$;
revoke execute on function public.ping_push() from public, anon, authenticated;

create trigger posts_push    after insert on public.posts         for each row execute function public.ping_push();
create trigger comments_push after insert on public.post_comments for each row execute function public.ping_push();

notify pgrst, 'reload schema';
