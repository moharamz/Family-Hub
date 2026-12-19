import type { CalendarEvent } from "./types";

/**
 * Builds an iCalendar (.ics) feed from FamOps events, for Google Calendar,
 * Apple Calendar and Outlook. Times are local to the family's time zone.
 */

const RRULE = { weekly: "WEEKLY", monthly: "MONTHLY", yearly: "YEARLY" } as const;

/** Escape text for iCal (RFC 5545 §3.3.11). */
function esc(text: string) {
  return text.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
}

/** Lines over 75 bytes are folded onto continuation lines starting with a space. */
function fold(line: string) {
  const out: string[] = [];
  let cur = "";
  let bytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch);
    if (bytes + b > (out.length ? 74 : 75)) {
      out.push(cur);
      cur = "";
      bytes = 0;
    }
    cur += ch;
    bytes += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const day = (iso: string) => iso.replaceAll("-", "");
const time = (t: string) => t.slice(0, 5).replace(":", "") + "00";

function addDays(iso: string, n: number) {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** A local date and time in `tz`, as a UTC iCal timestamp (for UNTIL). */
function utcStamp(dateIso: string, hhmmss: string, tz: string) {
  const guess = new Date(`${dateIso}T${hhmmss}Z`);
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(guess)
      .map((p) => [p.type, p.value]),
  );
  const asLocal = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute, +parts.second);
  const utc = new Date(guess.getTime() - (asLocal - guess.getTime()));
  return utc.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

export function buildIcs({
  calendarName,
  timezone,
  events,
  whoFor,
}: {
  calendarName: string;
  timezone: string;
  events: CalendarEvent[];
  /** Names of the people an event is for (empty = whole family). */
  whoFor: (e: CalendarEvent) => string[];
}) {
  const now = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//FamOps//Family calendar//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${esc(calendarName)}`,
    `X-WR-TIMEZONE:${timezone}`,
    "REFRESH-INTERVAL;VALUE=DURATION:PT1H",
    "X-PUBLISHED-TTL:PT1H",
  ];

  for (const e of events) {
    const end = e.end_date ?? e.start_date;
    lines.push("BEGIN:VEVENT", `UID:${e.id}@famops-app.vercel.app`, `DTSTAMP:${now}`, `SUMMARY:${esc(e.title)}`);

    if (!e.start_time) {
      // All day: the end date is the day after the last day.
      lines.push(`DTSTART;VALUE=DATE:${day(e.start_date)}`, `DTEND;VALUE=DATE:${day(addDays(end, 1))}`);
    } else {
      const endTime = e.end_time ?? null;
      lines.push(`DTSTART;TZID=${timezone}:${day(e.start_date)}T${time(e.start_time)}`);
      if (endTime && (end > e.start_date || endTime > e.start_time)) {
        lines.push(`DTEND;TZID=${timezone}:${day(end)}T${time(endTime)}`);
      } else {
        lines.push("DURATION:PT1H"); // no end time given: show it as an hour
      }
    }

    if (e.repeat !== "none") {
      let rule = `RRULE:FREQ=${RRULE[e.repeat]}`;
      if (e.repeat_until) {
        rule += e.start_time ? `;UNTIL=${utcStamp(e.repeat_until, "23:59:59", timezone)}` : `;UNTIL=${day(e.repeat_until)}`;
      }
      lines.push(rule);
    }

    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    const who = whoFor(e);
    const description = [who.length ? `For: ${who.join(", ")}` : "For: the whole family", e.note ?? ""].filter(Boolean).join("\n\n");
    lines.push(`DESCRIPTION:${esc(description)}`, "END:VEVENT");
  }

  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
