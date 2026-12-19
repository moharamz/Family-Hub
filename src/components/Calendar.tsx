"use client";

import { useState } from "react";
import { addDays, DAY_LETTERS } from "@/lib/checklist";
import { daysBetween, monthGrid, monthTitle, occurrences, REPEAT_LABEL, timeLabel, type Occurrence } from "@/lib/calendar";
import { useFamily } from "@/lib/family-context";
import { formatDate, todayISO } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { CalendarEvent, ListItem, Repeat } from "@/lib/types";
import { CalendarFeed } from "./CalendarFeed";
import { ParentHeader } from "./Dashboard";
import { btn, ErrorText, Field, input, Modal, errorMessage } from "./ui";

type Editing = { event?: CalendarEvent; date: string } | null;

export function Calendar() {
  const { events = [], listItems = [], calendarReady } = useFamily();
  const today = todayISO();
  const [month, setMonth] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) }));
  const [selected, setSelected] = useState(today);
  const [editing, setEditing] = useState<Editing>(null);
  const [sharing, setSharing] = useState(false);

  const grid = monthGrid(month.y, month.m);
  const occ = occurrences(events, grid[0], grid[41]);
  const todos = listItems.filter((i) => i.list === "todo" && i.due_on);
  const dayOcc = occ.filter((o) => o.date === selected);
  const dayTodos = todos.filter((t) => t.due_on === selected);
  const soon = occurrences(events, today, addDays(today, 13)).filter((o) => o.dayIndex === 0 || o.date === today);

  function shiftMonth(n: number) {
    const idx = month.y * 12 + (month.m - 1) + n;
    setMonth({ y: Math.floor(idx / 12), m: (idx % 12) + 1 });
  }

  function goToday() {
    setMonth({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) });
    setSelected(today);
  }

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6">
      <ParentHeader active="calendar" />

      {!calendarReady ? (
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          Run database update <code>supabase/009_calendar.sql</code> in Supabase to switch on the calendar.
        </p>
      ) : (
        <>
          {/* Month */}
          <section className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
            <div className="mb-3 flex items-center justify-between">
              <button onClick={() => shiftMonth(-1)} className={btn.ghost} aria-label="Previous month">
                ‹
              </button>
              <button onClick={goToday} className="text-base font-bold text-slate-900">
                {monthTitle(month.y, month.m)}
              </button>
              <button onClick={() => shiftMonth(1)} className={btn.ghost} aria-label="Next month">
                ›
              </button>
            </div>
            <div className="grid grid-cols-7 text-center text-xs font-semibold text-slate-400">
              {DAY_LETTERS.map((d, i) => (
                <span key={i} className="py-1">
                  {d}
                </span>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-0.5">
              {grid.map((d) => {
                const inMonth = Number(d.slice(5, 7)) === month.m;
                const n = occ.filter((o) => o.date === d).length;
                const t = todos.filter((x) => x.due_on === d && !x.done).length;
                const isSel = d === selected;
                return (
                  <button
                    key={d}
                    onClick={() => setSelected(d)}
                    className={`flex h-12 flex-col items-center justify-start rounded-xl pt-1.5 text-sm transition ${
                      isSel ? "bg-indigo-600 text-white" : d === today ? "bg-indigo-50 font-bold text-indigo-700" : inMonth ? "text-slate-700 hover:bg-slate-50" : "text-slate-300"
                    }`}
                  >
                    {Number(d.slice(8))}
                    <span className="mt-1 flex gap-0.5">
                      {Array.from({ length: Math.min(n, 3) }, (_, i) => (
                        <span key={i} className={`h-1.5 w-1.5 rounded-full ${isSel ? "bg-white" : "bg-indigo-500"}`} />
                      ))}
                      {t > 0 && <span className={`h-1.5 w-1.5 rounded-full ${isSel ? "bg-amber-200" : "bg-amber-400"}`} />}
                    </span>
                  </button>
                );
              })}
            </div>
            <p className="mt-2 flex gap-3 text-[11px] text-slate-400">
              <span>
                <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-indigo-500" />
                Event
              </span>
              <span>
                <span className="mr-1 inline-block h-1.5 w-1.5 rounded-full bg-amber-400" />
                To-do due
              </span>
            </p>
          </section>

          {/* Chosen day */}
          <section className="mt-6">
            <div className="mb-2 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{selected === today ? "Today" : formatDate(selected)}</h2>
              <button onClick={() => setEditing({ date: selected })} className={`${btn.primary} py-2 text-sm`}>
                ＋ Event
              </button>
            </div>
            {dayOcc.length === 0 && dayTodos.length === 0 ? (
              <p className="rounded-3xl bg-white p-5 text-center text-sm text-slate-500 ring-1 ring-slate-100">Nothing on this day.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
                {dayOcc.map((o) => (
                  <EventRow key={o.event.id + o.date} o={o} onOpen={() => setEditing({ event: o.event, date: o.start })} />
                ))}
                {dayTodos.map((t) => (
                  <TodoRow key={t.id} item={t} />
                ))}
              </ul>
            )}
          </section>

          {/* Next two weeks */}
          <section className="mt-6">
            <h2 className="mb-2 text-lg font-bold text-slate-900">Coming up</h2>
            {soon.length === 0 ? (
              <p className="rounded-3xl bg-white p-5 text-center text-sm text-slate-500 ring-1 ring-slate-100">Nothing in the next two weeks.</p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
                {soon.map((o) => (
                  <EventRow key={o.event.id + o.date} o={o} showDate onOpen={() => setEditing({ event: o.event, date: o.start })} />
                ))}
              </ul>
            )}
          </section>

          <button onClick={() => setSharing(true)} className={`${btn.secondary} mt-6 w-full text-sm`}>
            🔗 Show in Google Calendar
          </button>
        </>
      )}

      <Modal open={sharing} title="Show in Google Calendar" onClose={() => setSharing(false)}>
        <CalendarFeed />
      </Modal>

      <Modal open={editing !== null} title={editing?.event ? "Event" : "New event"} onClose={() => setEditing(null)}>
        {editing && <EventForm key={editing.event?.id ?? "new"} event={editing.event} date={editing.date} onDone={() => setEditing(null)} />}
      </Modal>
    </main>
  );
}

// ---------- Rows ---------------------------------------------------------------

function usePeople() {
  const { kids = [], members = [], session } = useFamily();
  const parents = members.filter((m) => m.role === "parent");
  const label = (e: Pick<CalendarEvent, "child_ids" | "member_ids">) => {
    const names = [
      ...e.child_ids.map((id) => kids.find((k) => k.id === id)).filter(Boolean).map((k) => `${k!.emoji} ${k!.name}`),
      ...e.member_ids.map((id) => parents.find((m) => m.user_id === id)).filter(Boolean).map((m) => (m!.user_id === session?.user.id ? "👤 Me" : `👤 ${m!.display_name}`)),
    ];
    return names.length ? names.join(" · ") : "🏡 Family";
  };
  return { kids, parents, me: session?.user.id, label };
}

function EventRow({ o, onOpen, showDate }: { o: Occurrence; onOpen: () => void; showDate?: boolean }) {
  const { listItems = [] } = useFamily();
  const { label } = usePeople();
  const e = o.event;
  const openTodos = listItems.filter((i) => i.event_id === e.id && !i.done).length;
  return (
    <li>
      <button onClick={onOpen} className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-slate-50">
        <div className="w-16 shrink-0 pt-0.5 text-xs font-semibold text-indigo-600">
          {showDate && <p className="text-slate-500">{o.date === todayISO() ? "Today" : formatDate(o.date).replace(/,.*$/, "")}</p>}
          {showDate && o.date !== todayISO() && <p className="font-normal text-slate-400">{formatDate(o.date).replace(/^[^,]*,\s*/, "")}</p>}
          {!showDate && timeLabel(o)}
        </div>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-slate-900">
            {e.title}
            {e.repeat !== "none" && <span className="ml-1 text-xs text-slate-400">↻</span>}
          </p>
          <p className="truncate text-xs text-slate-500">
            {showDate && `${timeLabel(o)} · `}
            {label(e)}
            {e.location && ` · 📍 ${e.location}`}
          </p>
          {openTodos > 0 && <p className="text-xs text-amber-600">✅ {openTodos} to-do{openTodos === 1 ? "" : "s"} for this</p>}
        </div>
      </button>
    </li>
  );
}

function TodoRow({ item }: { item: ListItem }) {
  const { refresh, session, events = [] } = useFamily();
  const ev = item.event_id ? events.find((e) => e.id === item.event_id) : undefined;
  async function toggle() {
    await supabase
      .from("list_items")
      .update(item.done ? { done: false, done_at: null, done_by: null } : { done: true, done_at: new Date().toISOString(), done_by: session?.user.id })
      .eq("id", item.id);
    await refresh();
  }
  return (
    <li className="flex items-center gap-3 px-4 py-3">
      <button
        onClick={toggle}
        aria-label={item.done ? "Mark as not done" : "Mark as done"}
        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-md border-2 text-xs font-bold ${
          item.done ? "border-emerald-500 bg-emerald-500 text-white" : "border-amber-400 bg-white text-transparent"
        }`}
      >
        ✓
      </button>
      <div className="min-w-0 flex-1">
        <p className={`truncate font-medium ${item.done ? "text-slate-400 line-through" : "text-slate-900"}`}>{item.title}</p>
        <p className="truncate text-xs text-slate-500">To-do{ev ? ` · for 📅 ${ev.title}` : ""}</p>
      </div>
    </li>
  );
}

// ---------- Adding / editing an event ------------------------------------------

function EventForm({ event, date, onDone }: { event?: CalendarEvent; date: string; onDone: () => void }) {
  const { family, refresh } = useFamily();
  const { kids, parents, me } = usePeople();
  const [title, setTitle] = useState(event?.title ?? "");
  const [start, setStart] = useState(event?.start_date ?? date);
  const [allDay, setAllDay] = useState(event ? !event.start_time : false);
  const [startTime, setStartTime] = useState(event?.start_time?.slice(0, 5) ?? "09:00");
  const [endTime, setEndTime] = useState(event?.end_time?.slice(0, 5) ?? "");
  const [multiDay, setMultiDay] = useState(Boolean(event?.end_date && event.end_date !== event.start_date));
  const [end, setEnd] = useState(event?.end_date ?? date);
  const [repeat, setRepeat] = useState<Repeat>(event?.repeat ?? "none");
  const [until, setUntil] = useState(event?.repeat_until ?? "");
  const [childIds, setChildIds] = useState<string[]>(event?.child_ids ?? []);
  const [memberIds, setMemberIds] = useState<string[]>(event?.member_ids ?? []);
  const [location, setLocation] = useState(event?.location ?? "");
  const [note, setNote] = useState(event?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleIn = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (multiDay && end < start) return setError("The end date is before the start date");
    if (!allDay && endTime && !multiDay && endTime <= startTime) return setError("The end time is before the start time");
    setBusy(true);
    setError(null);
    const values = {
      title: title.trim(),
      start_date: start,
      end_date: multiDay ? end : null,
      start_time: allDay ? null : startTime,
      end_time: allDay || !endTime ? null : endTime,
      repeat,
      repeat_until: repeat !== "none" && until ? until : null,
      child_ids: childIds,
      member_ids: memberIds,
      location: location.trim() || null,
      note: note.trim() || null,
    };
    const { error } = event
      ? await supabase.from("events").update(values).eq("id", event.id)
      : await supabase.from("events").insert({ ...values, family_id: family!.id });
    if (error) {
      setError(errorMessage(error));
      setBusy(false);
      return;
    }
    await refresh();
    onDone();
  }

  async function remove() {
    const msg = event!.repeat !== "none" ? `Delete “${event!.title}” and all its repeats?` : `Delete “${event!.title}”?`;
    if (!confirm(`${msg} Its to-dos stay on the to-do list.`)) return;
    const { error } = await supabase.from("events").delete().eq("id", event!.id);
    if (error) return setError(errorMessage(error));
    await refresh();
    onDone();
  }

  const chip = (on: boolean, label: string, onClick: () => void) => (
    <button
      key={label}
      type="button"
      onClick={onClick}
      className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${on ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-600 ring-slate-200"}`}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-6">
      <form onSubmit={save} className="space-y-4">
        <Field label="What">
          <input className={input} required maxLength={120} autoFocus={!event} placeholder="e.g. Dentist – Imaan" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label={multiDay ? "From" : "Date"}>
            <input className={input} type="date" required value={start} onChange={(e) => setStart(e.target.value)} />
          </Field>
          {multiDay ? (
            <Field label="To">
              <input className={input} type="date" required min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          ) : (
            <div />
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {chip(allDay, "All day", () => setAllDay(!allDay))}
          {chip(multiDay, "Several days", () => setMultiDay(!multiDay))}
        </div>
        {!allDay && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Starts">
              <input className={input} type="time" required value={startTime} onChange={(e) => setStartTime(e.target.value)} />
            </Field>
            <Field label="Ends (optional)">
              <input className={input} type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} />
            </Field>
          </div>
        )}

        <Field label="Repeats">
          <select className={input} value={repeat} onChange={(e) => setRepeat(e.target.value as Repeat)}>
            {(Object.keys(REPEAT_LABEL) as Repeat[]).map((r) => (
              <option key={r} value={r}>
                {REPEAT_LABEL[r]}
              </option>
            ))}
          </select>
          {repeat !== "none" && (
            <div className="mt-2">
              <span className="text-xs text-slate-500">Until (optional)</span>
              <input className={input} type="date" min={start} value={until} onChange={(e) => setUntil(e.target.value)} />
            </div>
          )}
        </Field>

        <Field label="Who’s it for" hint="Pick nobody for the whole family.">
          <div className="flex flex-wrap gap-2">
            {kids.map((k) => chip(childIds.includes(k.id), `${k.emoji} ${k.name}`, () => setChildIds(toggleIn(childIds, k.id))))}
            {parents.map((p) => chip(memberIds.includes(p.user_id), p.user_id === me ? "👤 Me" : `👤 ${p.display_name}`, () => setMemberIds(toggleIn(memberIds, p.user_id))))}
          </div>
        </Field>

        <Field label="Where (optional)">
          <input className={input} maxLength={200} value={location} onChange={(e) => setLocation(e.target.value)} />
        </Field>
        <Field label="Notes (optional)">
          <textarea className={`${input} min-h-20`} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>

        <ErrorText message={error} />
        <div className="flex gap-2">
          {event && (
            <button type="button" onClick={remove} className={`${btn.secondary} text-rose-600`}>
              Delete
            </button>
          )}
          <button className={`${btn.primary} flex-1`} disabled={busy}>
            {busy ? "Saving…" : event ? "Save" : "Add to calendar"}
          </button>
        </div>
      </form>

      {event && <EventTodos event={event} date={date} />}
    </div>
  );
}

/** To-dos tied to this event, due on the event's day. */
function EventTodos({ event, date }: { event: CalendarEvent; date: string }) {
  const { family, listItems = [], refresh } = useFamily();
  const [title, setTitle] = useState("");
  const [error, setError] = useState<string | null>(null);
  const todos = listItems.filter((i) => i.event_id === event.id);
  const upcoming = date >= todayISO() ? date : event.start_date;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setError(null);
    const { error } = await supabase
      .from("list_items")
      .insert({ family_id: family!.id, list: "todo", title: title.trim(), event_id: event.id, due_on: upcoming });
    if (error) return setError(errorMessage(error));
    setTitle("");
    await refresh();
  }

  return (
    <section className="border-t border-slate-100 pt-4">
      <h3 className="mb-2 font-semibold text-slate-900">To-dos for this</h3>
      {todos.length > 0 && (
        <ul className="mb-2 divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-100">
          {todos.map((t) => (
            <TodoRow key={t.id} item={t} />
          ))}
        </ul>
      )}
      <form onSubmit={add} className="flex gap-2">
        <input className={`${input} flex-1`} maxLength={120} placeholder="e.g. Buy a gift" value={title} onChange={(e) => setTitle(e.target.value)} />
        <button className={btn.secondary} disabled={!title.trim()}>
          Add
        </button>
      </form>
      <p className="mt-1 text-xs text-slate-500">
        Shows on the to-do list, due {daysBetween(todayISO(), upcoming) === 0 ? "today" : formatDate(upcoming)}.
      </p>
      <ErrorText message={error} />
    </section>
  );
}
