-- OPTIONAL: pay scheduled pocket money automatically every day at 00:05 (UTC),
-- even if nobody opens the app. (Without this, payments are caught up
-- the next time someone opens the app — nothing is ever missed.)
-- Run once in Supabase SQL Editor, after schema.sql.

create extension if not exists pg_cron;

select cron.schedule(
  'family-hub-pay-schedules',
  '5 0 * * *',
  $$ select public.process_due_schedules(); $$
);
