"use client";

import { useState } from "react";
import { BUCKET_EMOJIS, BUCKET_PRESETS, splitFor } from "@/lib/buckets";
import { useFamily } from "@/lib/family-context";
import { formatMoney, parseAmount } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Bucket, Child } from "@/lib/types";
import { btn, ErrorText, Field, input, Modal, errorMessage } from "./ui";

/**
 * A child's money split into buckets. Kids move their own money here;
 * parents can too, and parents also set up which buckets exist.
 */
export function BucketsSection({ child }: { child: Child }) {
  const { family, role, buckets = [], moves = [], transactions = [], bucketsReady, memberName } = useFamily();
  const [moving, setMoving] = useState<{ from: string | null; to: string | null } | null>(null);
  const [managing, setManaging] = useState(false);
  const isParent = role === "parent";

  if (!bucketsReady) {
    return isParent ? (
      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold text-slate-900">Buckets</h2>
        <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
          Run database update <code>supabase/005_buckets.sql</code> in Supabase to switch on buckets.
        </p>
      </section>
    ) : null;
  }

  const currency = family!.currency;
  const split = splitFor(child.id, buckets, moves, transactions);
  const recent = moves.filter((m) => m.child_id === child.id).slice(0, 5);
  const label = (id: string | null) => {
    const b = buckets.find((x) => x.id === id);
    return b ? `${b.emoji} ${b.name}` : "💰 Not in a bucket";
  };

  if (buckets.length === 0) {
    return isParent ? (
      <section className="mt-8">
        <h2 className="mb-2 text-lg font-bold text-slate-900">Buckets</h2>
        <div className="rounded-3xl bg-white p-5 text-center shadow-sm ring-1 ring-slate-100">
          <p className="mb-3 text-sm text-slate-500">
            Set up buckets like Free purchase, Charity and Savings. Each child then decides how much goes in each.
          </p>
          <button onClick={() => setManaging(true)} className={`${btn.primary} py-2 text-sm`}>
            Set up buckets
          </button>
        </div>
        <Modal open={managing} title="Buckets" onClose={() => setManaging(false)}>
          <BucketManager />
        </Modal>
      </section>
    ) : null;
  }

  return (
    <section className="mt-8">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="text-lg font-bold text-slate-900">{isParent ? "Buckets" : "My buckets"}</h2>
        {isParent && (
          <button onClick={() => setManaging(true)} className={btn.ghost}>
            ✎ Buckets
          </button>
        )}
      </div>

      <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
        {/* Money waiting to be shared out */}
        <button
          onClick={() => setMoving({ from: null, to: buckets[0].id })}
          disabled={split.free <= 0}
          className={`mb-3 flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left ${
            split.free > 0 ? "bg-indigo-50 ring-2 ring-indigo-200 hover:bg-indigo-100" : "bg-slate-50"
          }`}
        >
          <span>
            <span className="block text-sm font-semibold text-slate-700">💰 Not in a bucket yet</span>
            {split.free > 0 && <span className="text-xs text-indigo-600">Tap to share it out</span>}
          </span>
          <span className={`text-xl font-extrabold tabular-nums ${split.free < 0 ? "text-rose-600" : "text-slate-900"}`}>
            {formatMoney(split.free, currency)}
          </span>
        </button>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {buckets.map((b) => {
            const bal = split.byBucket.get(b.id) ?? 0;
            return (
              <button
                key={b.id}
                onClick={() => setMoving({ from: split.free > 0 ? null : b.id, to: split.free > 0 ? b.id : null })}
                className="flex flex-col items-start rounded-2xl bg-slate-50 p-3 text-left ring-1 ring-slate-100 transition hover:bg-slate-100 active:scale-[.98]"
              >
                <span className="text-2xl">{b.emoji}</span>
                <span className="mt-1 text-sm font-semibold text-slate-700">{b.name}</span>
                <span className={`text-lg font-bold tabular-nums ${bal < 0 ? "text-rose-600" : "text-slate-900"}`}>
                  {formatMoney(bal, currency)}
                </span>
                {!b.kid_can_withdraw && <span className="text-[11px] text-slate-400">🔒 Parent takes out</span>}
              </button>
            );
          })}
        </div>

        <button onClick={() => setMoving({ from: null, to: null })} className={`${btn.secondary} mt-3 w-full py-2 text-sm`}>
          ⇄ Move money
        </button>

        {recent.length > 0 && (
          <ul className="mt-3 space-y-1 border-t border-slate-100 pt-3 text-xs text-slate-500">
            {recent.map((m) => (
              <li key={m.id} className="flex justify-between gap-2">
                <span className="truncate">
                  {label(m.from_bucket)} → {label(m.to_bucket)} · {memberName(m.created_by)}
                </span>
                <span className="shrink-0 font-semibold tabular-nums">{formatMoney(m.amount_cents, currency)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      <Modal open={moving !== null} title="Move money" onClose={() => setMoving(null)}>
        {moving && <MoveForm child={child} initial={moving} onDone={() => setMoving(null)} />}
      </Modal>
      {isParent && (
        <Modal open={managing} title="Buckets" onClose={() => setManaging(false)}>
          <BucketManager />
        </Modal>
      )}
    </section>
  );
}

function MoveForm({ child, initial, onDone }: { child: Child; initial: { from: string | null; to: string | null }; onDone: () => void }) {
  const { family, role, buckets = [], moves = [], transactions = [], refresh } = useFamily();
  const split = splitFor(child.id, buckets, moves, transactions);
  const isKid = role === "child";
  const [from, setFrom] = useState<string | null>(initial.from);
  const [to, setTo] = useState<string | null>(initial.to ?? (initial.from === null ? buckets[0]?.id ?? null : null));
  const [amount, setAmount] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currency = family!.currency;
  const places: (string | null)[] = [null, ...buckets.map((b) => b.id)];
  const balanceAt = (id: string | null) => (id ? (split.byBucket.get(id) ?? 0) : split.free);
  const locked = (id: string | null) => isKid && id !== null && buckets.find((b) => b.id === id)?.kid_can_withdraw === false;
  const available = Math.max(balanceAt(from), 0);
  const cents = parseAmount(amount);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (from === to) return setError("Pick two different places");
    if (locked(from)) return setError("Ask a parent to take money out of a locked bucket");
    if (!cents) return setError("Enter an amount, e.g. 2 or 1.50");
    if (cents > available) return setError(`There’s only ${formatMoney(available, currency)} there`);
    setBusy(true);
    setError(null);
    const { error } = await supabase.rpc("move_money", { p_child: child.id, p_from: from, p_to: to, p_amount: cents });
    if (error) {
      setError(errorMessage(error));
      setBusy(false);
      return;
    }
    await refresh();
    onDone();
  }

  const chip = (id: string | null, selected: boolean, onClick: () => void, disabled = false) => {
    const b = buckets.find((x) => x.id === id);
    return (
      <button
        key={id ?? "free"}
        type="button"
        onClick={onClick}
        disabled={disabled}
        className={`flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-sm ring-1 transition ${
          selected ? "bg-indigo-600 text-white ring-indigo-600" : disabled ? "text-slate-300 ring-slate-100" : "text-slate-700 ring-slate-200 hover:bg-slate-50"
        }`}
      >
        <span className="truncate font-medium">
          {b ? `${b.emoji} ${b.name}` : "💰 Not in a bucket"}
          {disabled && " 🔒"}
        </span>
        <span className="shrink-0 tabular-nums opacity-80">{formatMoney(balanceAt(id), currency)}</span>
      </button>
    );
  };

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="From">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {places.map((id) =>
            chip(id, from === id, () => {
              setFrom(id);
              if (to === id) setTo(places.find((p) => p !== id) ?? null);
            }, locked(id) || balanceAt(id) <= 0),
          )}
        </div>
        {isKid && buckets.some((b) => !b.kid_can_withdraw) && (
          <p className="mt-1 text-xs text-slate-500">🔒 Ask a parent to take money out of locked buckets.</p>
        )}
      </Field>
      <Field label="To">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">{places.filter((id) => id !== from).map((id) => chip(id, to === id, () => setTo(id)))}</div>
      </Field>
      <Field label="How much?">
        <input className={input} inputMode="decimal" placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
        <div className="mt-2 flex gap-2">
          {[
            ["All", available],
            ["Half", Math.floor(available / 2)],
            ["Quarter", Math.floor(available / 4)],
          ].map(([l, v]) => (
            <button
              key={l}
              type="button"
              disabled={!v}
              onClick={() => setAmount(((v as number) / 100).toFixed(2))}
              className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-200 disabled:opacity-40"
            >
              {l} · {formatMoney(v as number, currency)}
            </button>
          ))}
        </div>
      </Field>
      <ErrorText message={error} />
      <button className={`${btn.primary} w-full`} disabled={busy || available <= 0}>
        {busy ? "Moving…" : cents ? `Move ${formatMoney(cents, currency)}` : "Move"}
      </button>
    </form>
  );
}

// ---------- Parents: which buckets exist -------------------------------------

function BucketManager() {
  const { family, buckets = [], refresh } = useFamily();
  const [editing, setEditing] = useState<Bucket | "new" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function addPreset(p: (typeof BUCKET_PRESETS)[number]) {
    setError(null);
    const { error } = await supabase.from("buckets").insert({ ...p, family_id: family!.id, sort: buckets.length });
    if (error) setError(errorMessage(error));
    await refresh();
  }

  async function remove(b: Bucket) {
    if (!confirm(`Remove “${b.name}”? Any money in it goes back to “Not in a bucket” for every child.`)) return;
    const { error } = await supabase.from("buckets").delete().eq("id", b.id);
    if (error) setError(errorMessage(error));
    await refresh();
  }

  if (editing) return <BucketForm bucket={editing === "new" ? undefined : editing} onDone={() => setEditing(null)} />;

  const unused = BUCKET_PRESETS.filter((p) => !buckets.some((b) => b.name.toLowerCase() === p.name.toLowerCase()));

  return (
    <div className="space-y-5">
      <p className="text-sm text-slate-500">These buckets are the same for every child. Each child chooses how much to put in each.</p>
      {buckets.length > 0 && (
        <ul className="divide-y divide-slate-100 rounded-2xl ring-1 ring-slate-100">
          {buckets.map((b) => (
            <li key={b.id} className="flex items-center gap-3 px-3 py-2.5">
              <span className="text-xl">{b.emoji}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium text-slate-900">{b.name}</p>
                <p className="text-xs text-slate-500">{b.kid_can_withdraw ? "Kids can move money in and out" : "🔒 Only parents take money out"}</p>
              </div>
              <button onClick={() => setEditing(b)} className={btn.ghost}>
                Edit
              </button>
              <button onClick={() => remove(b)} className="rounded-lg px-2 py-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600" aria-label="Remove bucket">
                🗑
              </button>
            </li>
          ))}
        </ul>
      )}
      <button onClick={() => setEditing("new")} className={`${btn.primary} w-full`}>
        ＋ New bucket
      </button>
      {unused.length > 0 && (
        <div>
          <p className="mb-2 text-sm font-medium text-slate-700">Quick add</p>
          <div className="flex flex-wrap gap-2">
            {unused.map((p) => (
              <button
                key={p.name}
                onClick={() => addPreset(p)}
                className="rounded-full bg-slate-100 px-3 py-1.5 text-sm text-slate-700 hover:bg-indigo-50 hover:text-indigo-700"
              >
                {p.emoji} {p.name}
                {!p.kid_can_withdraw && " 🔒"}
              </button>
            ))}
          </div>
        </div>
      )}
      <ErrorText message={error} />
    </div>
  );
}

function BucketForm({ bucket, onDone }: { bucket?: Bucket; onDone: () => void }) {
  const { family, buckets = [], refresh } = useFamily();
  const [name, setName] = useState(bucket?.name ?? "");
  const [emoji, setEmoji] = useState(bucket?.emoji ?? BUCKET_EMOJIS[0]);
  const [kidCanWithdraw, setKidCanWithdraw] = useState(bucket?.kid_can_withdraw ?? true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const values = { name: name.trim(), emoji, kid_can_withdraw: kidCanWithdraw };
    const { error } = bucket
      ? await supabase.from("buckets").update(values).eq("id", bucket.id)
      : await supabase.from("buckets").insert({ ...values, family_id: family!.id, sort: buckets.length });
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
      <Field label="Name">
        <input className={input} required maxLength={40} autoFocus placeholder="e.g. New bike" value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Icon">
        <div className="flex flex-wrap gap-2">
          {BUCKET_EMOJIS.map((em) => (
            <button
              key={em}
              type="button"
              onClick={() => setEmoji(em)}
              className={`h-11 w-11 rounded-xl text-2xl ring-1 ${emoji === em ? "bg-indigo-50 ring-2 ring-indigo-500" : "ring-slate-200"}`}
            >
              {em}
            </button>
          ))}
        </div>
      </Field>
      <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-slate-50 p-3">
        <input type="checkbox" className="mt-1 h-5 w-5 accent-indigo-600" checked={!kidCanWithdraw} onChange={(e) => setKidCanWithdraw(!e.target.checked)} />
        <span className="text-sm text-slate-700">
          <b>🔒 Lock it</b>
          <br />
          Kids can put money in, but only a parent can take it out. Good for savings.
        </span>
      </label>
      <ErrorText message={error} />
      <div className="flex gap-2">
        <button type="button" onClick={onDone} className={`${btn.secondary} flex-1`}>
          Back
        </button>
        <button className={`${btn.primary} flex-1`} disabled={busy}>
          {busy ? "Saving…" : bucket ? "Save" : "Add bucket"}
        </button>
      </div>
    </form>
  );
}
