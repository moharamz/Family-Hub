"use client";

import Link from "next/link";
import { occurrences } from "@/lib/calendar";
import { useFamily } from "@/lib/family-context";
import { todayISO } from "@/lib/format";
import { unreadChats } from "./Chats";
import { unreadPosts } from "./Wall";

export type ParentArea = "home" | "chats" | "money" | "lists" | "calendar";

/** Switch between the parents' main areas. */
export function ParentTabs({ active }: { active: ParentArea }) {
  const { listItems = [], events = [], posts = [], chatMembers = [], messages = [], session } = useFamily();
  const today = todayISO();
  const openLists = listItems.filter((i) => !i.done && i.list !== "wishlist").length;
  const todayCount = occurrences(events, today, today).length + listItems.filter((i) => i.list === "todo" && !i.done && i.due_on === today).length;
  const newPosts = active === "home" ? 0 : unreadPosts(posts, session?.user.id ?? null);
  const tabs: { key: ParentArea; href: string; icon: string; label: string; badge?: number }[] = [
    { key: "home", href: "/", icon: "🏠", label: "Home", badge: newPosts },
    { key: "chats", href: "/chats", icon: "💬", label: "Chats", badge: unreadChats(chatMembers, messages, session?.user.id ?? null) },
    { key: "money", href: "/money", icon: "💰", label: "Money" },
    { key: "lists", href: "/lists", icon: "📝", label: "Lists", badge: openLists },
    { key: "calendar", href: "/calendar", icon: "📅", label: "Calendar", badge: todayCount },
  ];

  return (
    <nav className="mb-6 grid grid-cols-5 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-100">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          className={`relative flex flex-col items-center rounded-xl py-2 text-center text-xs font-semibold transition sm:flex-row sm:justify-center sm:gap-1 sm:text-sm ${
            active === t.key ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"
          }`}
        >
          <span className="text-lg sm:text-base">{t.icon}</span>
          {t.label}
          {!!t.badge && (
            <span
              className={`absolute right-1 top-1 rounded-full px-1.5 text-[10px] leading-4 sm:static sm:text-xs ${
                active === t.key ? "bg-white/25" : "bg-indigo-100 text-indigo-700"
              }`}
            >
              {t.badge}
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
