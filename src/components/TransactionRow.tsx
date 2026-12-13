"use client";

import { useFamily } from "@/lib/family-context";
import { formatDate, formatMoney } from "@/lib/format";
import type { Child, Transaction } from "@/lib/types";

const KIND: Record<Transaction["kind"], { icon: string; label: string; bg: string }> = {
  allowance: { icon: "↻", label: "Scheduled", bg: "bg-indigo-100 text-indigo-700" },
  topup: { icon: "＋", label: "Top-up", bg: "bg-emerald-100 text-emerald-700" },
  penalty: { icon: "⚠️", label: "Withdrawal · Penalty", bg: "bg-rose-100 text-rose-700" },
  purchase: { icon: "🛍️", label: "Withdrawal · Purchase", bg: "bg-amber-100 text-amber-700" },
  adjustment: { icon: "✎", label: "Adjustment", bg: "bg-slate-100 text-slate-700" },
};

export function TransactionRow({
  tx,
  child,
  onDelete,
}: {
  tx: Transaction;
  child?: Child;
  onDelete?: (tx: Transaction) => void;
}) {
  const { family, memberName, buckets = [] } = useFamily();
  const k = KIND[tx.kind];
  const bucket = tx.bucket_id ? buckets.find((b) => b.id === tx.bucket_id) : undefined;
  const who = tx.kind === "allowance" ? "Automatic" : memberName(tx.created_by);

  return (
    <li className="group flex items-center gap-3 py-3">
      <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-lg font-bold ${k.bg}`}>
        {child ? child.emoji : k.icon}
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium text-slate-900">
          {child ? `${child.name} · ` : ""}
          {tx.note || k.label}
        </p>
        <p className="truncate text-xs text-slate-500">
          {k.label}
          {bucket ? ` from ${bucket.emoji} ${bucket.name}` : ""} · {who} · {formatDate(tx.occurred_on)}
        </p>
      </div>
      <div className={`font-semibold tabular-nums ${tx.amount_cents < 0 ? "text-rose-600" : "text-emerald-600"}`}>
        {tx.amount_cents > 0 ? "+" : ""}
        {formatMoney(tx.amount_cents, family!.currency)}
      </div>
      {onDelete && (
        <button
          onClick={() => onDelete(tx)}
          className="rounded-lg px-2 py-1 text-slate-300 hover:bg-rose-50 hover:text-rose-600"
          aria-label="Delete entry"
          title="Delete entry"
        >
          🗑
        </button>
      )}
    </li>
  );
}
