import { formatMoney } from "./format";
import type { WinMeta } from "./types";

/** The sentence for an automatic win — used on the wall and in phone alerts. */
export function winText(meta: WinMeta | null, currency: string): { icon: string; text: string } {
  const m = meta ?? { type: "checklist" };
  const who = m.name ?? "Someone";
  switch (m.type) {
    case "bucket":
      return { icon: m.emoji ?? "🫙", text: `${who} put ${formatMoney(m.amount_cents ?? 0, currency)} into ${m.bucket ?? "a bucket"}.` };
    case "payday":
      return { icon: "💰", text: `${who} earned ${formatMoney(m.amount_cents ?? 0, currency)} pocket money with ${m.pct ?? 0}% of the checklist done!` };
    default:
      return { icon: "✅", text: `${who} ticked off every task this week${m.tasks ? ` (${m.tasks} of ${m.tasks})` : ""}! Amazing work!` };
  }
}
