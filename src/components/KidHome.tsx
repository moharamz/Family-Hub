"use client";

import { useState } from "react";
import { useFamily } from "@/lib/family-context";
import { CHILD_COLORS, FREQUENCY_LABEL, formatDate, formatMoney } from "@/lib/format";
import { BucketsSection } from "./Buckets";
import { ChecklistSection } from "./Checklist";
import { TransactionRow } from "./TransactionRow";
import { btn, Centered } from "./ui";
import { unreadPosts, Wall } from "./Wall";
import { PushToggle } from "./PushToggle";
import { Chats, unreadChats } from "./Chats";
import { signOutHere } from "@/lib/push";

/** What a kid sees after signing in: their own money. They can only share it out between buckets. */
export function KidHome() {
  const { family, kids = [], myChildId, schedules = [], transactions = [], balanceOf, posts = [], chatMembers = [], messages = [], session } = useFamily();
  // Alerts for chat messages open /chats: start on the Chats tab then.
  const [view, setView] = useState<"home" | "chats" | "money">(() =>
    typeof window !== "undefined" && window.location.pathname.startsWith("/chats") ? "chats" : "home",
  );
  const child = kids.find((c) => c.id === myChildId);

  if (!child) {
    return (
      <Centered>
        <div className="space-y-4 text-center">
          <p className="text-slate-600">Your account isn’t linked to anyone yet. Ask a parent to check.</p>
          <button onClick={signOutHere} className={btn.secondary}>
            Sign out
          </button>
        </div>
      </Centered>
    );
  }

  const currency = family!.currency;
  const balance = balanceOf(child.id);
  const colors = CHILD_COLORS[child.color] ?? CHILD_COLORS.sky;
  const active = schedules.filter((s) => s.child_id === child.id && s.active);
  const history = transactions.filter((t) => t.child_id === child.id);
  const totalIn = history.filter((t) => t.amount_cents > 0).reduce((s, t) => s + t.amount_cents, 0);

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6">
      <header className="mb-6 flex items-center justify-between">
        <div>
          <p className="text-sm text-slate-500">{family!.name}</p>
          <h1 className="text-2xl font-bold text-slate-900">Hi {child.name}! 👋</h1>
        </div>
        <div className="flex items-center gap-1">
          <PushToggle />
          <button onClick={signOutHere} className={btn.ghost}>
          Sign out
        </button>
        </div>
      </header>

      <nav className="mb-6 grid grid-cols-3 gap-1 rounded-2xl bg-white p-1 shadow-sm ring-1 ring-slate-100">
        {(
          [
            ["home", "🏠 Home"],
            ["chats", "💬 Chats"],
            ["money", "💰 My money"],
          ] as const
        ).map(([key, label]) => {
          const uid = session?.user.id ?? null;
          const badge = view === key ? 0 : key === "home" ? unreadPosts(posts, uid) : key === "chats" ? unreadChats(chatMembers, messages, uid) : 0;
          return (
            <button
              key={key}
              onClick={() => setView(key)}
              className={`rounded-xl py-2.5 text-sm font-semibold transition ${view === key ? "bg-indigo-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
            >
              {label}
              {!!badge && <span className="ml-1.5 rounded-full bg-indigo-100 px-1.5 text-xs text-indigo-700">{badge}</span>}
            </button>
          );
        })}
      </nav>

      {view === "home" ? (
        <Wall />
      ) : view === "chats" ? (
        <Chats />
      ) : (
        <>
      <section className={`rounded-3xl bg-gradient-to-br ${colors.card} p-6 text-white shadow-lg`}>
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/25 text-4xl">{child.emoji}</span>
          <p className="text-lg font-semibold">My money</p>
        </div>
        <p className="mt-5 text-6xl font-extrabold tabular-nums">{formatMoney(balance, currency)}</p>
        {balance < 0 ? (
          <p className="mt-2 text-sm font-semibold">You’re below zero — pocket money will bring it back up.</p>
        ) : (
          <p className="mt-2 text-sm text-white/85">You’ve received {formatMoney(totalIn, currency)} so far.</p>
        )}
      </section>

      <BucketsSection child={child} />

      <ChecklistSection child={child} readOnly />

      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold text-slate-900">Pocket money coming</h2>
        {active.length === 0 ? (
          <p className="rounded-2xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-100">No regular pocket money set up yet.</p>
        ) : (
          <ul className="space-y-2">
            {active.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-2xl bg-white p-4 ring-1 ring-slate-100">
                <span className="text-2xl">📅</span>
                <div>
                  <p className="font-semibold text-slate-900">
                    {s.uses_checklist ? "Up to " : ""}
                    {formatMoney(s.amount_cents, currency)} {FREQUENCY_LABEL[s.frequency]}
                  </p>
                  {s.uses_checklist && <p className="text-xs text-indigo-600">Depends on your checklist</p>}
                  <p className="text-sm text-slate-500">Next: {formatDate(s.next_run)}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold text-slate-900">History</h2>
        {history.length === 0 ? (
          <p className="rounded-2xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-100">Nothing yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-3xl bg-white px-4 shadow-sm ring-1 ring-slate-100">
            {history.map((t) => (
              <TransactionRow key={t.id} tx={t} />
            ))}
          </ul>
        )}
      </section>
        </>
      )}
    </main>
  );
}
