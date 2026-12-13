"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useFamily } from "@/lib/family-context";
import { CHILD_COLORS, FREQUENCY_LABEL, formatDate, formatMoney } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Schedule, Transaction } from "@/lib/types";
import { ChildActions } from "./ChildActions";
import { BucketsSection } from "./Buckets";
import { ChecklistSection } from "./Checklist";
import { ChildForm } from "./forms";
import { callKidLogin, KidLoginSection } from "./KidLogin";
import { TransactionRow } from "./TransactionRow";
import { btn, Centered, Modal, errorMessage } from "./ui";

export function ChildDetail() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const { family, kids = [], members = [], schedules = [], transactions = [], balanceOf, refresh } = useFamily();
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const child = kids.find((c) => c.id === id);

  if (!child) {
    return (
      <Centered>
        <div className="text-center">
          <p className="mb-4 text-slate-600">This child couldn’t be found.</p>
          <Link href="/money" className={btn.primary}>
            Back home
          </Link>
        </div>
      </Centered>
    );
  }

  const currency = family!.currency;
  const balance = balanceOf(child.id);
  const colors = CHILD_COLORS[child.color] ?? CHILD_COLORS.sky;
  const childSchedules = schedules.filter((s) => s.child_id === child.id);
  const history = transactions.filter((t) => t.child_id === child.id);
  const totalIn = history.filter((t) => t.amount_cents > 0).reduce((s, t) => s + t.amount_cents, 0);
  const totalOut = history.filter((t) => t.amount_cents < 0).reduce((s, t) => s + t.amount_cents, 0);

  async function run(p: PromiseLike<{ error: unknown }>, payDue = false) {
    setError(null);
    const { error } = await p;
    if (error) setError(errorMessage(error));
    await refresh(payDue);
  }

  const toggle = (s: Schedule) => run(supabase.from("schedules").update({ active: !s.active }).eq("id", s.id), !s.active);
  const removeSchedule = (s: Schedule) => {
    if (confirm("Stop and delete this schedule? Money already paid stays in the history.")) {
      run(supabase.from("schedules").delete().eq("id", s.id));
    }
  };
  const removeTx = (t: Transaction) => {
    if (confirm(`Delete “${t.note || t.kind}” (${formatMoney(t.amount_cents, currency)})? This changes the balance.`)) {
      run(supabase.from("transactions").delete().eq("id", t.id));
    }
  };
  const removeChild = async () => {
    if (!confirm(`Remove ${child.name} and ALL of their history? This can’t be undone.`)) return;
    if (members.some((m) => m.child_id === child.id)) {
      try {
        await callKidLogin({ action: "remove", childId: child.id });
      } catch (e) {
        return setError(errorMessage(e));
      }
    }
    const { error } = await supabase.from("children").delete().eq("id", child.id);
    if (error) return setError(errorMessage(error));
    router.push("/money");
    await refresh();
  };

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6">
      <div className="mb-4 flex items-center justify-between">
        <Link href="/money" className={btn.ghost}>
          ← Home
        </Link>
        <button onClick={() => setEditing(true)} className={btn.ghost}>
          Edit
        </button>
      </div>

      <section className={`rounded-3xl bg-gradient-to-br ${colors.card} p-6 text-white shadow-lg`}>
        <div className="flex items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white/25 text-4xl">{child.emoji}</span>
          <h1 className="text-2xl font-bold">{child.name}</h1>
        </div>
        <p className="mt-5 text-sm text-white/80">Balance</p>
        <p className="text-5xl font-extrabold tabular-nums">{formatMoney(balance, currency)}</p>
        {balance < 0 && <p className="mt-1 text-sm font-semibold">In debt — penalties are bigger than their savings.</p>}
        <div className="mt-4 flex gap-4 text-sm text-white/85">
          <span>In: {formatMoney(totalIn, currency)}</span>
          <span>Out: {formatMoney(totalOut, currency)}</span>
        </div>
        <div className="mt-5">
          <ChildActions child={child} />
        </div>
      </section>

      {error && <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

      <BucketsSection child={child} />

      <ChecklistSection child={child} />

      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold text-slate-900">Scheduled pocket money</h2>
        {childSchedules.length === 0 ? (
          <p className="rounded-2xl bg-white p-4 text-sm text-slate-500 ring-1 ring-slate-100">
            None yet — tap <b>Schedule</b> above to pay {child.name} automatically.
          </p>
        ) : (
          <ul className="divide-y divide-slate-100 rounded-3xl bg-white px-4 shadow-sm ring-1 ring-slate-100">
            {childSchedules.map((s) => (
              <li key={s.id} className="flex items-center gap-3 py-3">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-100 text-lg text-indigo-700">↻</div>
                <div className="min-w-0 flex-1">
                  <p className="font-medium text-slate-900">
                    {s.uses_checklist ? "Up to " : ""}
                    {formatMoney(s.amount_cents, currency)} {FREQUENCY_LABEL[s.frequency]}
                  </p>
                  {s.uses_checklist && <p className="text-xs font-medium text-indigo-600">✓ Based on the checklist</p>}
                  <p className="text-xs text-slate-500">
                    {s.note || "Pocket money"} · {s.active ? `next ${formatDate(s.next_run)}` : "Paused"}
                  </p>
                </div>
                <button onClick={() => toggle(s)} className={btn.ghost}>
                  {s.active ? "Pause" : "Resume"}
                </button>
                <button onClick={() => removeSchedule(s)} className="rounded-lg px-2 py-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600" aria-label="Delete schedule">
                  🗑
                </button>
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
              <TransactionRow key={t.id} tx={t} onDelete={removeTx} />
            ))}
          </ul>
        )}
      </section>

      <KidLoginSection child={child} />

      <div className="mt-10 text-center">
        <button onClick={removeChild} className="text-sm text-rose-500 hover:underline">
          Remove {child.name}
        </button>
      </div>

      <Modal open={editing} title={`Edit ${child.name}`} onClose={() => setEditing(false)}>
        <ChildForm child={child} onDone={() => setEditing(false)} />
      </Modal>
    </main>
  );
}
