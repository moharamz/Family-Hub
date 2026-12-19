import { createClient } from "@supabase/supabase-js";
import { buildIcs } from "@/lib/ics";
import type { CalendarEvent } from "@/lib/types";

/**
 * The family's private calendar feed, e.g. /api/calendar/<token>.ics.
 * Google Calendar ("Other calendars → From URL") reads this every few hours.
 * The token is the only key: parents can replace it to cut off an old link.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token: raw } = await params;
  const token = raw.replace(/\.ics$/i, "");
  if (!/^[0-9a-f]{48}$/.test(token)) return new Response("Not found", { status: 404 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return new Response("Not available", { status: 503 });
  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

  const { data: family } = await admin.from("families").select("id, name, timezone").eq("calendar_token", token).maybeSingle();
  if (!family) return new Response("Not found", { status: 404 });

  const [{ data: events }, { data: kids }, { data: members }] = await Promise.all([
    admin.from("events").select("*").eq("family_id", family.id).order("start_date"),
    admin.from("children").select("id, name").eq("family_id", family.id),
    admin.from("family_members").select("user_id, display_name").eq("family_id", family.id),
  ]);

  const body = buildIcs({
    calendarName: `FamOps · ${family.name}`,
    timezone: family.timezone || "UTC",
    events: (events ?? []) as CalendarEvent[],
    whoFor: (e) => [
      ...e.child_ids.map((id) => kids?.find((k) => k.id === id)?.name).filter((n): n is string => !!n),
      ...e.member_ids.map((id) => members?.find((m) => m.user_id === id)?.display_name).filter((n): n is string => !!n),
    ],
  });

  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="famops.ics"',
      "Cache-Control": "private, max-age=300",
      "X-Robots-Tag": "noindex",
    },
  });
}
