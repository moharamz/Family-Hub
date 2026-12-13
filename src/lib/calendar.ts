import { addDays } from "./checklist";
import type { CalendarEvent } from "./types";

/** One day on which an event shows (repeats and multi-day events give several). */
export interface Occurrence {
  event: CalendarEvent;
  /** The day shown. */
  date: string;
  /** First day of this occurrence (differs from date on later days of a multi-day event). */
  start: string;
  /** Day n of m, for multi-day events. */
  dayIndex: number;
  dayCount: number;
}

const ymd = (iso: string) => iso.slice(0, 10).split("-").map(Number) as [number, number, number];
const iso = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const daysInMonth = (y: number, m: number) => new Date(y, m, 0).getDate();

export function daysBetween(a: string, b: string): number {
  const [ay, am, ad] = ymd(a);
  const [by, bm, bd] = ymd(b);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86_400_000);
}

/** Start dates of each repeat of the event, from its first date up to `to`. */
function starts(e: CalendarEvent, to: string): string[] {
  const last = e.repeat_until && e.repeat_until < to ? e.repeat_until : to;
  if (e.repeat === "none") return e.start_date <= last ? [e.start_date] : [];
  const out: string[] = [];
  const [y0, m0, d0] = ymd(e.start_date);
  for (let n = 0; n < 2000; n++) {
    let date: string | null;
    if (e.repeat === "weekly") date = addDays(e.start_date, 7 * n);
    else if (e.repeat === "monthly") {
      const m = m0 - 1 + n;
      const y = y0 + Math.floor(m / 12);
      const mm = (m % 12) + 1;
      date = d0 <= daysInMonth(y, mm) ? iso(y, mm, d0) : null; // e.g. no 31st: skip that month
    } else {
      const y = y0 + n;
      date = d0 <= daysInMonth(y, m0) ? iso(y, m0, d0) : iso(y, m0, daysInMonth(y, m0)); // Feb 29 → Feb 28
    }
    if (date === null) continue;
    if (date > last) break;
    out.push(date);
  }
  return out;
}

/** Every day in [from, to] on which the events show, sorted by date then time. */
export function occurrences(events: CalendarEvent[], from: string, to: string): Occurrence[] {
  const out: Occurrence[] = [];
  for (const e of events) {
    const span = e.end_date ? daysBetween(e.start_date, e.end_date) + 1 : 1;
    for (const s of starts(e, to)) {
      if (addDays(s, span - 1) < from) continue;
      for (let i = 0; i < span; i++) {
        const date = addDays(s, i);
        if (date >= from && date <= to) out.push({ event: e, date, start: s, dayIndex: i, dayCount: span });
      }
    }
  }
  return out.sort(
    (a, b) => a.date.localeCompare(b.date) || (a.event.start_time ?? "").localeCompare(b.event.start_time ?? "") || a.event.title.localeCompare(b.event.title),
  );
}

/** "9:30 am" from "09:30:00". */
export function formatTime(t: string | null): string {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

export function timeLabel(o: Occurrence): string {
  const e = o.event;
  if (o.dayCount > 1) return `Day ${o.dayIndex + 1} of ${o.dayCount}${o.dayIndex === 0 && e.start_time ? ` · from ${formatTime(e.start_time)}` : ""}`;
  if (!e.start_time) return "All day";
  return e.end_time ? `${formatTime(e.start_time)} – ${formatTime(e.end_time)}` : formatTime(e.start_time);
}

export const REPEAT_LABEL: Record<CalendarEvent["repeat"], string> = {
  none: "Doesn’t repeat",
  weekly: "Every week",
  monthly: "Every month",
  yearly: "Every year",
};

/** The 6×7 grid of dates for a month view (weeks start Sunday). */
export function monthGrid(year: number, month: number): string[] {
  const first = iso(year, month, 1);
  const lead = new Date(year, month - 1, 1).getDay();
  return Array.from({ length: 42 }, (_, i) => addDays(first, i - lead));
}

export function monthTitle(year: number, month: number): string {
  return new Date(year, month - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}
