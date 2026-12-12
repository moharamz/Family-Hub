# Family Hub

A shared family app. Version 1: pocket money tracking for the kids, shared between parents.

## One-time setup

1. **Database**: in Supabase, open **SQL Editor → New query**, paste the contents of `supabase/schema.sql`, click **Run**.
   - Then run `supabase/002_timezone.sql` the same way (pays schedules by your local date).
   - Optional: also run `supabase/cron.sql` to pay scheduled pocket money automatically every night.
2. **Key**: in Supabase, open **Project Settings → API Keys**, copy the **publishable** key and paste it after
   `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=` in `.env.local`. Never use the secret / service_role key.
3. **Run**: `npm run dev`, then open http://localhost:3000.

## Features

- Family space shared by both parents (join with an 8-character family code)
- One card per child with a live balance (can go negative)
- One-time top-ups, penalties (with reason), and scheduled pocket money (weekly / every 2 weeks / monthly)
- Pause, resume or delete schedules; delete individual history entries
- Full history showing who made each change; live updates between phones
- Installable on phones (“Add to Home Screen”)

## Project layout

- `supabase/` – database setup scripts
- `src/lib/` – Supabase client, data loading (`family-context.tsx`), formatting
- `src/components/` – screens and forms
- `src/app/` – pages (`/` home, `/child/[id]` child history)
