"use client";

import { useState } from "react";
import { useFamily } from "@/lib/family-context";
import { splitFor } from "@/lib/buckets";
import { addDays } from "@/lib/checklist";
import { CHILD_COLORS, CHILD_EMOJIS, FREQUENCY_LABEL, formatDate, formatMoney, parseAmount, todayISO } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Child, Frequency } from "@/lib/types";
import { btn, ErrorText, Field, input, errorMessage } from "./ui";

function AmountInput({ value, onChange, currency }: { value: string; onChange: (v: string) => void; currency: string }) {
  const symbol = formatMoney(0, currency).replace(/[\d.,\s]/g, "") || currency;
  return (
    <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-200">
      <span className="shrink-0 text-lg font-semibold text-slate-400">{symbol}</span>
      <input
        className="min-w-0 flex-1 bg-transparent py-3 text-2xl font-bold text-slate-900 outline-none"
        inputMode="decimal"
        placeholder="0.00"
        required
        autoFocus
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </div>
  );
}

const REASONS: Record<"penalty" | "purchase", { icon: string; label: string; notePrompt: string; placeholder: string }> = {
  purchase: { icon: "🛍️", label: "Purchase", notePrompt: "What was bought?", placeholder: "e.g. Lego set" },
  penalty: { icon: "⚠️", label: "Penalty", notePrompt: "Reason", placeholder: "e.g. Didn’t tidy room" },
};

/** One-time top-up, or a withdrawal (purchase or penalty). */
export function MoneyForm({ child, kind, onDone }: { child: Child; kind: "topup" | "withdrawal"; onDone: () => void }) {
  const { family, refresh, balanceOf, buckets = [], moves = [], transactions = [], bucketsReady } = useFamily();
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [date, setDate] = useState(todayISO());
  const [reason, setReason] = useState<"penalty" | "purchase">(bucketsReady ? "purchase" : "penalty");
  const [bucketId, setBucketId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currency = family!.currency;
  const cents = parseAmount(amount);
  const withdrawal = kind === "withdrawal";
  const signed = cents ? (withdrawal ? -cents : cents) : 0;
  const newBalance = balanceOf(child.id) + signed;
  const split = splitFor(child.id, buckets, moves, transactions);
  const fromBalance = bucketId ? (split.byBucket.get(bucketId) ?? 0) : split.free;
  const r = REASONS[reason];

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!cents) return setError("Please enter an amount, e.g. 5 or 2.50");
    setBusy(true);
    setError(null);
    const { error } = await supabase.from("transactions").insert({
      family_id: family!.id,
      child_id: child.id,
      amount_cents: signed,
      kind: withdrawal ? reason : "topup",
      note: note.trim() || null,
      occurred_on: date,
      ...(withdrawal && bucketId ? { bucket_id: bucketId } : {}),
    });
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
      {withdrawal && bucketsReady && (
        <Field label="Type">
          <div className="grid grid-cols-2 gap-2">
            {(["purchase", "penalty"] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setReason(k)}
                className={`rounded-xl py-3 text-sm font-semibold ring-1 transition ${
                  reason === k ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-200"
                }`}
              >
                {REASONS[k].icon} {REASONS[k].label}
              </button>
            ))}
          </div>
        </Field>
      )}
      <Field label="Amount">
        <AmountInput value={amount} onChange={setAmount} currency={currency} />
      </Field>
      {withdrawal && buckets.length > 0 && (
        <Field label="Take it from">
          <div className="flex flex-wrap gap-2">
            {[null, ...buckets.map((b) => b.id)].map((id) => {
              const b = buckets.find((x) => x.id === id);
              const bal = id ? (split.byBucket.get(id) ?? 0) : split.free;
              return (
                <button
                  key={id ?? "free"}
                  type="button"
                  onClick={() => setBucketId(id)}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium ring-1 ${
                    bucketId === id ? "bg-indigo-600 text-white ring-indigo-600" : "text-slate-700 ring-slate-200"
                  }`}
                >
                  {b ? `${b.emoji} ${b.name}` : "💰 Not in a bucket"} · {formatMoney(bal, currency)}
                </button>
              );
            })}
          </div>
          {cents && cents > fromBalance && (
            <p className="mt-1 text-xs text-amber-700">That’s more than is there — it will go below zero.</p>
          )}
        </Field>
      )}
      <Field label={withdrawal ? r.notePrompt : "Note (optional)"}>
        <input
          className={input}
          maxLength={120}
          required={withdrawal && reason === "penalty"}
          placeholder={withdrawal ? r.placeholder : "e.g. Birthday money from Grandma"}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <Field label="Date">
        <input className={input} type="date" max={todayISO()} required value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>

      {cents && (
        <p className={`rounded-lg px-3 py-2 text-sm ${newBalance < 0 ? "bg-rose-50 text-rose-700" : "bg-slate-50 text-slate-600"}`}>
          {child.name}’s new balance: <b>{formatMoney(newBalance, currency)}</b>
          {newBalance < 0 && " (in debt)"}
        </p>
      )}

      <ErrorText message={error} />
      <button className={`${withdrawal ? btn.danger : btn.primary} w-full`} disabled={busy}>
        {busy ? "Saving…" : withdrawal ? `Withdraw (${r.label.toLowerCase()})` : "Add top-up"}
      </button>
    </form>
  );
}

/** Recurring pocket money. */
export function ScheduleForm({ child, onDone }: { child: Child; onDone: () => void }) {
  const { family, refresh, checklistReady, schedules = [] } = useFamily();
  const [amount, setAmount] = useState("");
  const [frequency, setFrequency] = useState<Frequency>("weekly");
  const [start, setStart] = useState(todayISO());
  const [note, setNote] = useState("Pocket money");
  const [checklist, setChecklist] = useState(Boolean(checklistReady));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currency = family!.currency;
  const cents = parseAmount(amount);
  const linked = checklist && frequency === "weekly";
  const firstPay = linked ? addDays(start, 7) : start;
  const alreadyLinked = schedules.some((s) => s.child_id === child.id && s.active && s.uses_checklist);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!cents) return setError("Please enter an amount, e.g. 5 or 2.50");
    if (linked && alreadyLinked) return setError(`${child.name} already has checklist pocket money. Pause or delete it first.`);
    setBusy(true);
    setError(null);
    const { error } = await supabase.from("schedules").insert({
      family_id: family!.id,
      child_id: child.id,
      amount_cents: cents,
      frequency,
      start_date: start,
      // Checklist pocket money pays at the END of each week, for that week.
      next_run: firstPay,
      runs_done: linked ? 1 : 0,
      ...(checklistReady ? { uses_checklist: linked } : {}),
      note: note.trim() || null,
    });
    if (error) {
      setError(errorMessage(error));
      setBusy(false);
      return;
    }
    await refresh(true); // pays straight away if it starts today
    onDone();
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label="Amount each time">
        <AmountInput value={amount} onChange={setAmount} currency={currency} />
      </Field>
      <Field label="How often">
        <div className="grid grid-cols-3 gap-2">
          {(Object.keys(FREQUENCY_LABEL) as Frequency[]).map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFrequency(f)}
              className={`rounded-xl px-2 py-3 text-sm font-semibold ring-1 transition ${
                frequency === f ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-200"
              }`}
            >
              {f === "fortnightly" ? "2 weeks" : f[0].toUpperCase() + f.slice(1)}
            </button>
          ))}
        </div>
      </Field>
      {checklistReady && frequency === "weekly" && (
        <label className="flex cursor-pointer items-start gap-3 rounded-xl bg-indigo-50 p-3">
          <input type="checkbox" className="mt-1 h-5 w-5 accent-indigo-600" checked={checklist} onChange={(e) => setChecklist(e.target.checked)} />
          <span className="text-sm text-slate-700">
            <b>Based on the checklist</b>
            <br />
            The amount is for 100% of tasks done. Each week {child.name} gets that share of it.
          </span>
        </label>
      )}
      <Field
        label={linked ? "Week starts" : "First payment"}
        hint={linked ? "Paid at the end of each week, on this weekday." : "Later payments follow on the same weekday / day of the month."}
      >
        <input className={input} type="date" min={todayISO()} required value={start} onChange={(e) => setStart(e.target.value)} />
      </Field>
      <Field label="Label">
        <input className={input} maxLength={60} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>

      {cents && (
        <p className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          {linked ? (
            <>
              Up to <b>{formatMoney(cents, currency)}</b> every week, depending on tasks done. First pay day: <b>{formatDate(firstPay)}</b>.
              <br />
              e.g. 80% done → {formatMoney(Math.round(cents * 0.8), currency)}
            </>
          ) : (
            <>
              {child.name} will get <b>{formatMoney(cents, currency)}</b> {FREQUENCY_LABEL[frequency]}.
            </>
          )}
        </p>
      )}

      <ErrorText message={error} />
      <button className={`${btn.primary} w-full`} disabled={busy}>
        {busy ? "Saving…" : "Start schedule"}
      </button>
    </form>
  );
}

/** Add a new child, or edit an existing one. */
export function ChildForm({ child, onDone }: { child?: Child; onDone: () => void }) {
  const { family, refresh } = useFamily();
  const [name, setName] = useState(child?.name ?? "");
  const [emoji, setEmoji] = useState(child?.emoji ?? CHILD_EMOJIS[0]);
  const [color, setColor] = useState(child?.color ?? "sky");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const values = { name: name.trim(), emoji, color };
    const { error } = child
      ? await supabase.from("children").update(values).eq("id", child.id)
      : await supabase.from("children").insert({ ...values, family_id: family!.id });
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
        <input className={input} required maxLength={60} autoFocus value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label="Avatar">
        <div className="grid grid-cols-6 gap-2">
          {CHILD_EMOJIS.map((e) => (
            <button
              key={e}
              type="button"
              onClick={() => setEmoji(e)}
              className={`rounded-xl py-2 text-2xl ring-1 transition ${emoji === e ? "bg-indigo-50 ring-2 ring-indigo-500" : "ring-slate-200"}`}
            >
              {e}
            </button>
          ))}
        </div>
      </Field>
      <Field label="Colour">
        <div className="flex gap-3">
          {Object.entries(CHILD_COLORS).map(([key, c]) => (
            <button
              key={key}
              type="button"
              aria-label={key}
              onClick={() => setColor(key)}
              className={`h-9 w-9 rounded-full ${c.dot} ${color === key ? "ring-4 ring-indigo-200 ring-offset-2" : ""}`}
            />
          ))}
        </div>
      </Field>
      <ErrorText message={error} />
      <button className={`${btn.primary} w-full`} disabled={busy}>
        {busy ? "Saving…" : child ? "Save changes" : "Add child"}
      </button>
    </form>
  );
}
