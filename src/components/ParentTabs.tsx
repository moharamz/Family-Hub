"use client";

import Link from "next/link";
import { occurrences } from "@/lib/calendar";
import { useFamily } from "@/lib/family-context";
import { todayISO } from "@/lib/format";

export type ParentArea = "money" | "lists" | "calendar";

/** Switch between the parents' main areas. */
export function ParentTabs({ active }: { active: ParentArea }) {
  const { listItems = [], events = [] } = useFamily();
  const today = todayISO();
  const openLists = listItems.filter((i) => !i.done && i.list !== "wishlist").length;
  const todayCount = occurrences(events, today, today).length + listItems.filter((i) => i.list === "todo" && !i.done && i.due_on === today).length;
  const tabs: { key: ParentArea; href: string; label: string; badge?: number }[] = [
    { key: "money", href: "/", label: "💰 Money" },
    { key: "lists", href: "/lists", label: "📝 Lists", badge: openLists },
    { key: "calendar", href: "/calendar", label: "📅 Calendar", badge: todayCount },
  ];

  return (
    <nav className="mb-6 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-100">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`rounded-xl py-2.5 text-center text-sm font-semibold transition ${
            active === t.key ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          {t.label}
          {!!t.badge && (
            <span className={`ml-1.5 rounded-full px-1.5 text-xs ${active === t.key ? "bg-white/25" : "bg-indigo-100 text-indigo-700"}`}>{t.badge}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
