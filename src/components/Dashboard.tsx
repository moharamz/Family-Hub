"use client";

import Link from "next/link";
import { useState } from "react";
import { useFamily } from "@/lib/family-context";
import { CHILD_COLORS, FREQUENCY_LABEL, formatDate, formatMoney } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Child } from "@/lib/types";
import { ChildActions } from "./ChildActions";
import { useWeekScore } from "./Checklist";
import { ChildForm } from "./forms";
import { signOutHere } from "@/lib/push";
import { PushToggle } from "./PushToggle";
import { ParentTabs, type ParentArea } from "./ParentTabs";
import { TransactionRow } from "./TransactionRow";
import { btn, Modal, errorMessage } from "./ui";

export function Dashboard() {
  const { kids = [], transactions = [], members = [] } = useFamily();
  const [adding, setAdding] = useState(false);
  const childById = new Map(kids.map((c) => [c.id, c]));

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6">
      <ParentHeader active="money" />

      <section className="mb-2 flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">Pocket money</h2>
        <button onClick={() => setAdding(true)} className={btn.ghost}>
          ＋ Add child
        </button>
      </section>

      {kids.length === 0 ? (
        <div className="rounded-3xl border-2 border-dashed border-slate-200 p-10 text-center">
          <div className="mb-2 text-4xl">🧒</div>
          <p className="mb-4 text-slate-600">Add your first child to start tracking their pocket money.</p>
          <button onClick={() => setAdding(true)} className={btn.primary}>
            Add a child
          </button>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {kids.map((c) => (
            <ChildCard key={c.id} child={c} />
          ))}
        </div>
      )}

      {transactions.length > 0 && (
        <section className="mt-10">
          <h2 className="mb-2 text-lg font-bold text-slate-900">Recent activity</h2>
          <ul className="divide-y divide-slate-100 rounded-3xl bg-white px-4 shadow-sm ring-1 ring-slate-100">
            {transactions.slice(0, 10).map((t) => (
              <TransactionRow key={t.id} tx={t} child={childById.get(t.child_id)} />
            ))}
          </ul>
        </section>
      )}

      <p className="mt-10 text-center text-xs text-slate-400">
        {members
          .filter((m) => m.role === "parent")
          .map((m) => m.display_name)
          .join(" · ")}
      </p>

      <Modal open={adding} title="Add a child" onClose={() => setAdding(false)}>
        <ChildForm onDone={() => setAdding(false)} />
      </Modal>
    </main>
  );
}

/** Family name, Invite and Sign out, and the Money / Lists switch — on every parent page. */
export function ParentHeader({ active }: { active: ParentArea }) {
  const { family } = useFamily();
  const [inviting, setInviting] = useState(false);

  return (
    <>
      <header className="mb-4 flex items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-slate-500">FamOps</p>
          <h1 className="truncate text-2xl font-bold text-slate-900">{family!.name}</h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <PushToggle />
          <button onClick={() => setInviting(true)} className={`${btn.secondary} py-2 text-sm`}>
            👥 Family
          </button>
          <button onClick={signOutHere} className={btn.ghost}>
            Sign out
          </button>
        </div>
      </header>
      <ParentTabs active={active} />
      <Modal open={inviting} title="Family & invites" onClose={() => setInviting(false)}>
        <InvitePanel />
      </Modal>
    </>
  );
}

function ChildCard({ child }: { child: Child }) {
  const { family, balanceOf, schedules = [] } = useFamily();
  const balance = balanceOf(child.id);
  const week = useWeekScore(child);
  const colors = CHILD_COLORS[child.color] ?? CHILD_COLORS.sky;
  const active = schedules.filter((s) => s.child_id === child.id && s.active);
  const next = [...active].sort((a, b) => a.next_run.localeCompare(b.next_run))[0];

  return (
    <div className={`rounded-3xl bg-gradient-to-br ${colors.card} p-5 text-white shadow-lg`}>
      <Link href={`/child/${child.id}`} className="block">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <span className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/25 text-3xl">{child.emoji}</span>
            <span className="text-lg font-bold">{child.name}</span>
          </div>
          <span className="text-sm text-white/80">History →</span>
        </div>
        <p className="mt-4 text-sm text-white/80">Balance</p>
        <p className={`text-4xl font-extrabold tabular-nums ${balance < 0 ? "text-rose-100" : ""}`}>
          {formatMoney(balance, family!.currency)}
        </p>
        <p className="mt-1 min-h-5 text-xs text-white/85">
          {balance < 0 && <span className="mr-2 rounded-full bg-black/20 px-2 py-0.5 font-semibold">In debt</span>}
          {next
            ? `${next.uses_checklist ? "Up to " : ""}${formatMoney(next.amount_cents, family!.currency)} ${FREQUENCY_LABEL[next.frequency]} · next ${formatDate(next.next_run)}`
            : "No scheduled pocket money"}
        </p>
        {week.hasTasks && (
          <div className="mt-3">
            <div className="flex justify-between text-xs font-semibold opacity-90">
              <span>✓ Checklist this week</span>
              <span>
                {week.done}/{week.expected} · {Math.round(week.ratio * 100)}%
              </span>
            </div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-black/15">
              <div className="h-full rounded-full bg-white/90" style={{ width: `${Math.round(week.ratio * 100)}%` }} />
            </div>
          </div>
        )}
      </Link>
      <div className="mt-4">
        <ChildActions child={child} />
      </div>
    </div>
  );
}

/** Who's in the family, plus one-time invite codes for adding a parent. */
function InvitePanel() {
  const { family, members = [], kids = [], session, refresh } = useFamily();
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const me = session?.user.id;
  const expires = family!.join_code_expires_at ?? null;
  // Before database update 008 there's no expiry field and codes never expired.
  const live = !("join_code_expires_at" in family!) || (expires !== null && new Date(expires) > new Date());
  const raw = family!.join_code ?? "";
  const shown = raw.length === 10 ? `${raw.slice(0, 5)}-${raw.slice(5)}` : raw;
  const parents = members.filter((m) => m.role === "parent");
  const kidLogins = members.filter((m) => m.role === "child");

  async function run(fn: () => PromiseLike<{ error: unknown }>) {
    setBusy(true);
    setError(null);
    const { error } = await fn();
    if (error) setError(errorMessage(error));
    await refresh();
    setBusy(false);
  }

  async function copy() {
    await navigator.clipboard.writeText(shown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  function removeParent(userId: string, name: string) {
    if (!confirm(`Remove ${name} from the family? They’ll lose access straight away.`)) return;
    run(() => supabase.rpc("remove_member", { p_family: family!.id, p_user: userId }));
  }

  return (
    <div className="space-y-6 text-slate-700">
      <section>
        <h3 className="mb-2 font-semibold text-slate-900">Who’s in the family</h3>
        <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-100">
          {parents.map((m) => (
            <li key={m.user_id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="text-xl">👤</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">
                  {m.display_name}
                  {m.user_id === me && <span className="text-slate-400"> (you)</span>}
                </p>
                <p className="text-xs text-slate-500">Parent · full access</p>
              </div>
              {m.user_id !== me && (
                <button onClick={() => removeParent(m.user_id, m.display_name)} disabled={busy} className="text-sm text-rose-500 hover:underline">
                  Remove
                </button>
              )}
            </li>
          ))}
          {kidLogins.map((m) => {
            const kid = kids.find((k) => k.id === m.child_id);
            return (
              <li key={m.user_id} className="flex items-center gap-3 px-3 py-2.5">
                <span className="text-xl">{kid?.emoji ?? "🧒"}</span>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-medium text-slate-900">{kid?.name ?? m.display_name}</p>
                  <p className="text-xs text-slate-500">Kid login “{m.username}” · manage it on their page</p>
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="space-y-3">
        <h3 className="font-semibold text-slate-900">Invite a parent</h3>
        {live && raw ? (
          <>
            <p className="text-sm">
              They create their own account in this app, choose <b>Join with code</b> and enter:
            </p>
            <button
              onClick={copy}
              className="w-full rounded-2xl bg-indigo-50 py-5 font-mono text-2xl font-bold tracking-[0.2em] text-indigo-700 ring-1 ring-indigo-100"
            >
              {shown}
            </button>
            <p className="text-center text-sm text-slate-500">
              {copied ? "Copied!" : "Tap to copy."}
              {expires && ` Works once, until ${new Date(expires).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" })}.`}
            </p>
            {expires && (
              <button onClick={() => run(() => supabase.rpc("cancel_join_code", { p_family: family!.id }))} disabled={busy} className={`${btn.ghost} w-full text-sm`}>
                Cancel this code
              </button>
            )}
          </>
        ) : (
          <>
            <p className="text-sm text-slate-500">
              Make a code only when you’re about to invite someone. It works <b>once</b> and stops after <b>24 hours</b>.
            </p>
            <button onClick={() => run(() => supabase.rpc("regenerate_join_code", { p_family: family!.id }))} disabled={busy} className={`${btn.primary} w-full`}>
              {busy ? "Making…" : "Make an invite code"}
            </button>
          </>
        )}
        <p className="text-xs text-slate-400">Anyone with a live code can join as a parent, so only share it with your partner.</p>
      </section>
      {error && <p className="text-sm text-rose-600">{error}</p>}
    </div>
  );
}
