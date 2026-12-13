import type { Schedule, Task, TaskCategory, TaskCheck } from "./types";

// ---------- Dates as YYYY-MM-DD strings (local, no time zones) -------------

function parse(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function toISO(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(iso: string, n: number): string {
  const d = parse(iso);
  d.setDate(d.getDate() + n);
  return toISO(d);
}

/** 0 = Sunday … 6 = Saturday */
export function dow(iso: string): number {
  return parse(iso).getDay();
}

export function shortDate(iso: string): string {
  return parse(iso).toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

export const DAY_LETTERS = ["S", "M", "T", "W", "T", "F", "S"];
export const DAY_NAMES = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

// ---------- Weeks ------------------------------------------------------------

/** The weekly pocket money linked to the checklist, if any. */
export function checklistSchedule(childId: string, schedules: Schedule[]): Schedule | undefined {
  return schedules.find((s) => s.child_id === childId && s.active && s.uses_checklist);
}

/**
 * The checklist week starts on pay day's weekday (pay day pays for the 7 days
 * before it). Without a linked schedule, weeks start on Monday.
 */
export function weekStartDay(childId: string, schedules: Schedule[]): number {
  const s = checklistSchedule(childId, schedules);
  return s ? dow(s.start_date) : 1;
}

/** First day of the week containing `day`, shifted by `offset` weeks. */
export function weekStart(day: string, startDow: number, offset = 0): string {
  const back = (dow(day) - startDow + 7) % 7;
  return addDays(day, -back + offset * 7);
}

export function weekDays(start: string): string[] {
  return Array.from({ length: 7 }, (_, i) => addDays(start, i));
}

// ---------- Which tasks are due when ------------------------------------------

export function activeOn(task: Task, day: string): boolean {
  return task.starts_on <= day && (!task.archived_on || day < task.archived_on);
}

export function dueOn(task: Task, day: string): boolean {
  return task.days !== null && task.days.includes(dow(day)) && activeOn(task, day);
}

/** Once-a-week tasks that existed at some point during the week. */
export function weeklyTasks(tasks: Task[], from: string, to: string): Task[] {
  return tasks.filter((t) => t.days === null && t.starts_on <= to && (!t.archived_on || t.archived_on > from));
}

export function checkKey(taskId: string, day: string) {
  return `${taskId}|${day}`;
}

/** Same rules as the database's checklist_score(): done / expected for a date range. */
export function scoreFor(tasks: Task[], checks: TaskCheck[], from: string, to: string) {
  const ticked = new Set(checks.map((c) => checkKey(c.task_id, c.on_date)));
  let done = 0;
  let expected = 0;
  for (let day = from; day <= to; day = addDays(day, 1)) {
    for (const t of tasks) {
      if (dueOn(t, day)) {
        expected++;
        if (ticked.has(checkKey(t.id, day))) done++;
      }
    }
  }
  for (const t of weeklyTasks(tasks, from, to)) {
    expected++;
    if (checks.some((c) => c.task_id === t.id && c.on_date >= from && c.on_date <= to)) done++;
  }
  return { done, expected, ratio: expected === 0 ? 1 : done / expected };
}

// ---------- Labels -------------------------------------------------------------

export const CATEGORIES: Record<TaskCategory, { icon: string; label: string }> = {
  homework: { icon: "📚", label: "Homework" },
  chores: { icon: "🧹", label: "Chores" },
  behaviour: { icon: "😊", label: "Behaviour" },
  other: { icon: "⭐", label: "Other" },
};

export function describeDays(days: number[] | null): string {
  if (days === null) return "Once a week";
  const sorted = [...days].sort();
  const key = sorted.join(",");
  if (key === "0,1,2,3,4,5,6") return "Every day";
  if (key === "1,2,3,4,5") return "Weekdays";
  if (key === "0,6") return "Weekends";
  return sorted.map((d) => DAY_NAMES[d].slice(0, 3)).join(", ");
}

export const PRESETS: { title: string; category: TaskCategory; days: number[] | null }[] = [
  { title: "Homework done", category: "homework", days: [1, 2, 3, 4, 5] },
  { title: "Reading (20 min)", category: "homework", days: [0, 1, 2, 3, 4, 5, 6] },
  { title: "Make bed", category: "chores", days: [0, 1, 2, 3, 4, 5, 6] },
  { title: "Tidy room", category: "chores", days: [0, 1, 2, 3, 4, 5, 6] },
  { title: "Help with dishes", category: "chores", days: [0, 1, 2, 3, 4, 5, 6] },
  { title: "Take out the bins", category: "chores", days: null },
  { title: "Good behaviour", category: "behaviour", days: [0, 1, 2, 3, 4, 5, 6] },
  { title: "Kind to siblings", category: "behaviour", days: [0, 1, 2, 3, 4, 5, 6] },
];
