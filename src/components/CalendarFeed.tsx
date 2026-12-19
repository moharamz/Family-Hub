"use client";

import { useState } from "react";
import { useFamily } from "@/lib/family-context";
import { supabase } from "@/lib/supabase";
import { btn, ErrorText, errorMessage, input } from "./ui";

/** Parents: the private link that shows FamOps events in Google Calendar (or Apple / Outlook). */
export function CalendarFeed() {
  const { family, refresh } = useFamily();
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const ready = "calendar_token" in (family ?? {});
  const token = family?.calendar_token ?? null;
  const link = token ? `${window.location.origin}/api/calendar/${token}.ics` : null;

  if (!ready) {
    return (
      <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
        Run database update <code>supabase/016_calendar_feed.sql</code> in Supabase to switch this on.
      </p>
    );
  }

  async function run(action: PromiseLike<{ error: unknown }>) {
    setBusy(true);
    setError(null);
    setCopied(false);
    const { error } = await action;
    setBusy(false);
    if (error) setError(errorMessage(error));
    await refresh();
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Couldn’t copy — press and hold the link to copy it instead.");
    }
  }

  return (
    <div className="space-y-4 text-sm text-slate-600">
      <p>Show FamOps events in Google Calendar, next to your own events. Changes here show up there within a few hours.</p>

      {!link ? (
        <button onClick={() => run(supabase.rpc("reset_calendar_token", { p_family: family!.id }))} disabled={busy} className={`${btn.primary} w-full`}>
          {busy ? "Making link…" : "🔗 Make our calendar link"}
        </button>
      ) : (
        <>
          <div className="flex gap-2">
            <input readOnly value={link} onFocus={(e) => e.target.select()} className={`${input} text-xs`} aria-label="Calendar link" />
            <button onClick={copy} className={btn.primary}>
              {copied ? "Copied ✓" : "Copy"}
            </button>
          </div>

          <div className="rounded-xl bg-slate-50 p-3">
            <p className="mb-1 font-semibold text-slate-800">Add it to Google Calendar (once, on a computer):</p>
            <ol className="list-decimal space-y-1 pl-5">
              <li>Copy the link above.</li>
              <li>
                Open <b>calendar.google.com</b> → next to <b>Other calendars</b> tap <b>＋</b> → <b>From URL</b>.
              </li>
              <li>
                Paste the link and tap <b>Add calendar</b>.
              </li>
            </ol>
            <p className="mt-2">It then shows on your phone’s Google Calendar too. Your spouse can add the same link to theirs.</p>
          </div>

          <p className="rounded-xl bg-amber-50 p-3 text-amber-800">
            🔒 Keep this link private: anyone who has it can see the family’s events. If it gets shared by mistake, make a new one below —
            the old one stops working (you’d then add the new link to Google again).
          </p>

          <div className="flex gap-2">
            <button
              onClick={() => confirm("Make a new link? The old one will stop working.") && run(supabase.rpc("reset_calendar_token", { p_family: family!.id }))}
              disabled={busy}
              className={`${btn.secondary} flex-1 text-sm`}
            >
              Make a new link
            </button>
            <button
              onClick={() => confirm("Switch the link off? Google Calendar will stop showing FamOps events.") && run(supabase.rpc("clear_calendar_token", { p_family: family!.id }))}
              disabled={busy}
              className={`${btn.ghost} text-sm text-rose-600`}
            >
              Switch off
            </button>
          </div>
        </>
      )}
      <ErrorText message={error} />
    </div>
  );
}
