-- =====================================================================
-- Update 012: give the alert ping more time (the server may need a few
-- seconds to wake up), then show the recent ping history.
-- Run once in Supabase SQL Editor, after 011_push.sql.
-- =====================================================================

create or replace function public.ping_push()
returns trigger
language plpgsql security definer set search_path = public
as $$
begin
  perform net.http_post(
    url := 'https://famops-app.vercel.app/api/notify',
    body := jsonb_build_object('table', tg_table_name, 'id', new.id),
    headers := '{"Content-Type": "application/json"}'::jsonb,
    timeout_milliseconds := 20000
  );
  return new;
exception when others then
  return new; -- alerts are a nice-to-have: never lose a post over them
end;
$$;
revoke execute on function public.ping_push() from public, anon, authenticated;

-- Recent pings (newest first): what the server answered, or why it failed.
select created, status_code, timed_out, error_msg, left(content, 80) as reply
from net._http_response
order by created desc
limit 10;
