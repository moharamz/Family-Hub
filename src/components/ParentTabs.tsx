"use client";

import Link from "next/link";
import { useFamily } from "@/lib/family-context";

/** Switch between the parents' main areas. */
export function ParentTabs({ active }: { active: "money" | "lists" }) {
  const { listItems = [] } = useFamily();
  const open = listItems.filter((i) => !i.done && i.list !== "wishlist").length;
  const tabs = [
    { key: "money", href: "/", label: "💰 Money" },
    { key: "lists", href: "/lists", label: "📝 Lists", badge: open },
  ] as const;

  return (
    <nav className="mb-6 grid grid-cols-2 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-100">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`rounded-xl py-2.5 text-center text-sm font-semibold transition ${
            active === t.key ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          {t.label}
          {"badge" in t && t.badge > 0 && (
            <span className={`ml-1.5 rounded-full px-1.5 text-xs ${active === t.key ? "bg-white/25" : "bg-indigo-100 text-indigo-700"}`}>{t.badge}</span>
          )}
        </Link>
      ))}
    </nav>
  );
}
