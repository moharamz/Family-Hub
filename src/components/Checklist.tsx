"use client";

import { useState } from "react";
import {
  addDays,
  CATEGORIES,
  checkKey,
  checklistSchedule,
  DAY_LETTERS,
  DAY_NAMES,
  describeDays,
  dow,
  dueOn,
  PRESETS,
  scoreFor,
  shortDate,
  weekDays,
  weekStart,
  weekStartDay,
  weeklyTasks,
} from "@/lib/checklist";
import { useFamily } from "@/lib/family-context";
import { formatMoney, todayISO } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Child, Task, TaskCategory, TaskCheck } from "@/lib/types";
import { btn, ErrorText, Field, input, Modal, errorMessage } from "./ui";

/** This week's score for a child (used on the home cards too). */
export function useWeekScore(child: Child) {
  const { tasks = [], checks = [], schedules = [] } = useFamily();
  const today = todayISO();
  const start = weekStart(today, weekStartDay(child.id, schedules));
  const end = addDays(start, 6);
  const childTasks = tasks.filter((t) => t.child_id === child.id);
  return { ...scoreFor(childTasks, checks, start, end), hasTasks: childTasks.length > 0 };
}

export function ChecklistSection({ child, readOnly = false }: { child: Child; readOnly?: boolean }) {
  const { family, tasks = [], checks = [], schedules = [], checklistReady, refresh } = useFamily();
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const [optimistic, setOptimistic] = useState<Map<string, boolean>>(new Map());
  const [error, setError] = useState<string | null>(null);

  if (!checklistReady) {
    return readOnly ? null : (
      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold text-slate-900">Checklist</h2>
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          Run database update <code>supabase/004_checklist.sql</code> in Supabase to switch on checklists.
        </p>
      </section>
    );
  }

  const currency = family!.currency;
  const today = todayISO();
  const startDow = weekStartDay(child.id, schedules);
  const start = weekStart(today, startDow, offset);
  const days = weekDays(start);
  const end = days[6];
  const day = selected && days.includes(selected) ? selected : days.includes(today) ? today : days[0];
  const childTasks = tasks.filter((t) => t.child_id === child.id);

  // Real ticks, with taps that are still saving layered on top.
  const effective: TaskCheck[] = [
    ...checks.filter((c) => c.child_id === child.id && optimistic.get(checkKey(c.task_id, c.on_date)) !== false),
    ...[...optimistic.entries()]
      .filter(([k, v]) => v && !checks.some((c) => checkKey(c.task_id, c.on_date) === k))
      .map(([k]) => {
        const [task_id, on_date] = k.split("|");
        return { id: k, task_id, on_date, child_id: child.id, family_id: child.family_id, checked_by: null };
      }),
  ];
  const ticked = new Set(effective.map((c) => checkKey(c.task_id, c.on_date)));
  const score = scoreFor(childTasks, effective, start, end);
  const pct = Math.round(score.ratio * 100);
  const linked = checklistSchedule(child.id, schedules);
  const payday = addDays(start, 7);

  const dueToday = childTasks.filter((t) => dueOn(t, day));
  const weekly = weeklyTasks(childTasks, start, end);
  const canTick = (d: string) => !readOnly && d <= today;

  async function save(changes: Map<string, boolean>, work: () => PromiseLike<{ error: unknown }>) {
    setError(null);
    setOptimistic((m) => new Map([...m, ...changes]));
    const { error } = await work();
    if (error) setError(errorMessage(error));
    await refresh();
    setOptimistic((m) => {
      const next = new Map(m);
      for (const k of changes.keys()) next.delete(k);
      return next;
    });
  }

  function toggleDay(task: Task, d: string) {
    const key = checkKey(task.id, d);
    const isOn = ticked.has(key);
    save(new Map([[key, !isOn]]), () =>
      isOn
        ? supabase.from("task_checks").delete().eq("task_id", task.id).eq("on_date", d)
        : supabase.from("task_checks").insert({ family_id: child.family_id, child_id: child.id, task_id: task.id, on_date: d }),
    );
  }

  function toggleWeekly(task: Task) {
    const inWeek = effective.filter((c) => c.task_id === task.id && c.on_date >= start && c.on_date <= end);
    if (inWeek.length > 0) {
      save(new Map(inWeek.map((c) => [checkKey(task.id, c.on_date), false])), () =>
        supabase.from("task_checks").delete().eq("task_id", task.id).gte("on_date", start).lte("on_date", end),
      );
    } else {
      const d = day <= today ? day : today;
      save(new Map([[checkKey(task.id, d), true]]), () =>
        supabase.from("task_checks").insert({ family_id: child.family_id, child_id: child.id, task_id: task.id, on_date: d }),
      );
    }
  }

  const barColor = pct >= 80 ? "bg-emerald-500" : pct >= 50 ? "bg-amber-400" : "bg-rose-400";

  return (
    <section className="mt-8">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">{readOnly ? "My checklist" : "Checklist"}</h2>
        {!readOnly && (
          <button onClick={() => setManaging(true)} className={btn.ghost}>
            ✎ Tasks
          </button>
        )}
      </div>

      <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
        {/* Week picker */}
        <div className="mb-3 flex items-center justify-between">
          <button onClick={() => setOffset(offset - 1)} className={btn.ghost} aria-label="Previous week">
            ‹
          </button>
          <p className="text-sm font-semibold text-slate-700">
            {offset === 0 ? "This week" : offset === -1 ? "Last week" : `${shortDate(start)} – ${shortDate(end)}`}
            <span className="ml-1 font-normal text-slate-400">
              {offset >= -1 ? `· ${shortDate(start)} – ${shortDate(end)}` : ""}
            </span>
          </p>
          <button onClick={() => setOffset(offset + 1)} className={btn.ghost} aria-label="Next week" disabled={offset >= 0}>
            ›
          </button>
        </div>

        {childTasks.length === 0 ? (
          <div className="py-6 text-center">
            <p className="mb-3 text-sm text-slate-500">
              {readOnly ? "No tasks yet." : `No tasks yet. Add homework, chores or behaviour goals for ${child.name}.`}
            </p>
            {!readOnly && (
              <button onClick={() => setManaging(true)} className={`${btn.primary} py-2 text-sm`}>
                Add tasks
              </button>
            )}
          </div>
        ) : (
          <>
            {/* Progress */}
            <div className="mb-1 flex items-baseline justify-between">
              <span className="text-2xl font-extrabold text-slate-900">{pct}%</span>
              <span className="text-sm text-slate-500">
                {score.done} of {score.expected} done
              </span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-slate-100">
              <div className={`h-full rounded-full transition-all ${barColor}`} style={{ width: `${pct}%` }} />
            </div>
            {linked && (
              <p className="mt-2 text-sm text-slate-600">
                {payday > today ? (
                  <>
                    So far: <b>{formatMoney(Math.round((linked.amount_cents * score.done) / Math.max(score.expected, 1)), currency)}</b> of{" "}
                    {formatMoney(linked.amount_cents, currency)} · paid {DAY_NAMES[dow(payday)]} {shortDate(payday)}
                  </>
                ) : (
                  <>Paid on {shortDate(payday)} based on this week.</>
                )}
              </p>
            )}

            {/* Day chips */}
            <div className="mt-4 grid grid-cols-7 gap-1">
              {days.map((d) => {
                const due = childTasks.filter((t) => dueOn(t, d));
                const done = due.filter((t) => ticked.has(checkKey(t.id, d))).length;
                const state =
                  due.length === 0 ? "none" : done === due.length ? "all" : done > 0 ? "some" : d < today ? "missed" : "todo";
                const dot = { none: "bg-transparent", all: "bg-emerald-500", some: "bg-amber-400", missed: "bg-rose-400", todo: "bg-slate-200" }[state];
                return (
                  <button
                    key={d}
                    onClick={() => setSelected(d)}
                    className={`flex flex-col items-center rounded-xl py-2 text-xs transition ${
                      d === day ? "bg-indigo-600 text-white" : d > today ? "text-slate-300" : "text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    <span className="font-semibold">{DAY_LETTERS[dow(d)]}</span>
                    <span className="text-[11px] opacity-80">{Number(d.slice(8))}</span>
                    <span className={`mt-1 h-1.5 w-1.5 rounded-full ${dot}`} />
                  </button>
                );
              })}
            </div>

            {/* Tasks for the chosen day */}
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">
              {day === today ? "Today" : `${DAY_NAMES[dow(day)]} ${shortDate(day)}`}
              {day > today && " · not yet"}
            </p>
            {dueToday.length === 0 ? (
              <p className="py-2 text-sm text-slate-400">Nothing due this day.</p>
            ) : (
              <ul className="mt-1 space-y-1">
                {dueToday.map((t) => (
                  <TaskRow key={t.id} task={t} checked={ticked.has(checkKey(t.id, day))} disabled={!canTick(day)} onToggle={() => toggleDay(t, day)} />
                ))}
              </ul>
            )}

            {weekly.length > 0 && (
              <>
                <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-slate-400">Once this week</p>
                <ul className="mt-1 space-y-1">
                  {weekly.map((t) => (
                    <TaskRow
                      key={t.id}
                      task={t}
                      checked={effective.some((c) => c.task_id === t.id && c.on_date >= start && c.on_date <= end)}
                      disabled={readOnly || start > today}
                      onToggle={() => toggleWeekly(t)}
                    />
                  ))}
                </ul>
              </>
            )}
          </>
        )}
        <ErrorText message={error} />
      </div>

      {!readOnly && (
        <Modal open={managing} title={`${child.name}’s tasks`} onClose={() => setManaging(false)}>
          <TaskManager child={child} />
        </Modal>
      )}
    </section>
  );
}

function TaskRow({ task, checked, disabled, onToggle }: { task: Task; checked: boolean; disabled: boolean; onToggle: () => void }) {
  return (
    <li>
      <button
        onClick={onToggle}
        disabled={disabled}
        className={`flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-left transition ${
          checked ? "bg-emerald-50" : "bg-slate-50"
        } ${disabled ? "cursor-default" : "active:scale-[.99] hover:bg-slate-100"}`}
      >
        <span
          className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border-2 text-sm font-bold ${
            checked ? "border-emerald-500 bg-emerald-500 text-white" : "border-slate-300 bg-white text-transparent"
          }`}
        >
          ✓
        </span>
        <span className="text-lg">{CATEGORIES[task.category].icon}</span>
        <span className={`flex-1 font-medium ${checked ? "text-emerald-800" : "text-slate-800"}`}>{task.title}</span>
      </button>
    </li>
  );
}

// ---------- Managing tasks (parents) --------------------------------------------

function TaskManager({ child }: { child: Child }) {
  const { tasks = [], checks = [], refresh } = useFamily();
  const [editing, setEditing] = useState<Task | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const today = todayISO();
  const current = tasks.filter((t) => t.child_id === child.id && (!t.archived_on || t.archived_on > today));

  async function addPreset(p: (typeof PRESETS)[number]) {
    setError(null);
    const { error } = await supabase.from("tasks").insert({
      family_id: child.family_id,
      child_id: child.id,
      title: p.title,
      category: p.category,
      days: p.days,
      starts_on: today,
    });
    if (error) setError(errorMessage(error));
    await refresh();
  }

  async function remove(t: Task) {
    if (!confirm(`Remove “${t.title}”? Past weeks keep their ticks.`)) return;
    setError(null);
    const used = checks.some((c) => c.task_id === t.id);
    // Never ticked and added today: delete it. Otherwise retire it from today on.
    const { error } =
      !used && t.starts_on >= today
        ? await supabase.from("tasks").delete().eq("id", t.id)
        : await supabase.from("tasks").update({ archived_on: today }).eq("id", t.id);
    if (error) setError(errorMessage(error));
    await refresh();
  }

  if (editing) {
    return <TaskForm child={child} task={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />;
  }

  const unused = PRESETS.filter((p) => !current.some((t) => t.title.toLowerCase() === p.title.toLowerCase()));

  return (
    <div className="space-y-5">
      {current.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-100">
          {current.map((t) => (
            <li key={t.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="text-lg">{CATEGORIES[t.category].icon}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{t.title}</p>
                <p className="text-xs text-slate-500">{describeDays(t.days)}</p>
              </div>
              <button onClick={() => setEditing(t)} className={btn.ghost}>
                Edit
              </button>
              <button onClick={() => remove(t)} className="rounded-lg px-2 py-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove task">
                🗑
              </button>
            </li>
          ))}
        </ul>
      )}

      <button onClick={() => setEditing("new")} className={`${btn.primary} w-full`}>
        ＋ New task
      </button>

      {unused.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Quick add</p>
          <div className="flex flex-wrap gap-2">
            {unused.map((p) => (
              <button
                key={p.title}
                onClick={() => addPreset(p)}
                className="rounded-full bg-slate-100 px-3 py-1.5 text-sm text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
              >
                {CATEGORIES[p.category].icon} {p.title} <span className="text-slate-400">· {describeDays(p.days)}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <ErrorText message={error} />
    </div>
  );
}

const FREQUENCIES: { key: string; label: string; days: number[] | null }[] = [
  { key: "daily", label: "Every day", days: [0, 1, 2, 3, 4, 5, 6] },
  { key: "weekdays", label: "Weekdays", days: [1, 2, 3, 4, 5] },
  { key: "weekends", label: "Weekends", days: [0, 6] },
  { key: "weekly", label: "Once a week", days: null },
  { key: "custom", label: "Pick days", days: [] },
];

function TaskForm({ child, task, onDone }: { child: Child; task?: Task; onDone: () => void }) {
  const { refresh } = useFamily();
  const initialFreq =
    FREQUENCIES.find((f) => f.key !== "custom" && JSON.stringify(f.days) === JSON.stringify(task?.days ? [...task.days].sort() : task ? null : [0, 1, 2, 3, 4, 5, 6]))?.key ??
    "custom";
  const [title, setTitle] = useState(task?.title ?? "");
  const [category, setCategory] = useState<TaskCategory>(task?.category ?? "chores");
  const [freq, setFreq] = useState(initialFreq);
  const [custom, setCustom] = useState<number[]>(task?.days ?? []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const days = freq === "custom" ? [...custom].sort() : FREQUENCIES.find((f) => f.key === freq)!.days;
    if (days && days.length === 0) return setError("Pick at least one day");
    setBusy(true);
    setError(null);
    const values = { title: title.trim(), category, days };
    const { error } = task
      ? await supabase.from("tasks").update(values).eq("id", task.id)
      : await supabase.from("tasks").insert({ ...values, family_id: child.family_id, child_id: child.id, starts_on: todayISO() });
    if (error) {
      setError(errorMessage(error));
      setBusy(false);
      return;
    }
    await refresh();
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Task">
        <input className={input} required maxLength={80} autoFocus placeholder="e.g. Practise piano" value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field label="Type">
        <div className="grid grid-cols-4 gap-2">
          {(Object.keys(CATEGORIES) as TaskCategory[]).map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              className={`flex flex-col items-center rounded-xl py-2 text-xs font-semibold ring-1 ${
                category === c ? "bg-indigo-50 text-indigo-700 ring-2 ring-indigo-500" : "text-slate-600 ring-slate-200"
              }`}
            >
              <span className="text-xl">{CATEGORIES[c].icon}</span>
              {CATEGORIES[c].label}
            </button>
          ))}
        </div>
      </Field>
      <Field label="When">
        <div className="flex flex-wrap gap-2">
          {FREQUENCIES.map((f) => (
            <button
              key={f.key}
              type="button"
              onClick={() => setFreq(f.key)}
              className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${
                freq === f.key ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-700 ring-slate-200"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        {freq === "custom" && (
          <div className="mt-2 grid grid-cols-7 gap-1">
            {DAY_NAMES.map((n, i) => (
              <button
                key={n}
                type="button"
                onClick={() => setCustom(custom.includes(i) ? custom.filter((d) => d !== i) : [...custom, i])}
                className={`rounded-lg py-2 text-xs font-semibold ring-1 ${
                  custom.includes(i) ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-600 ring-slate-200"
                }`}
              >
                {n.slice(0, 3)}
              </button>
            ))}
          </div>
        )}
      </Field>
      <ErrorText message={error} />
      <div className="flex gap-2">
        <button type="button" onClick={onDone} className={`${btn.secondary} flex-1`}>
          Back
        </button>
        <button className={`${btn.primary} flex-1`} disabled={busy}>
          {busy ? "Saving…" : task ? "Save" : "Add task"}
        </button>
      </div>
    </form>
  );
}
