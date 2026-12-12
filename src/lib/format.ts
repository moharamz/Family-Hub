import type { Frequency } from "./types";

export const CURRENCIES = ["GBP", "USD", "EUR", "PKR", "AED", "SAR", "CAD", "AUD", "INR", "NZD"];

export function formatMoney(cents: number, currency: string): string {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency }).format(cents / 100);
  } catch {
    return `${(cents / 100).toFixed(2)} ${currency}`;
  }
}

/** Turns "5", "5.5", "5.50" into 550. Returns null if not a positive amount. */
export function parseAmount(input: string): number | null {
  const cleaned = input.replace(/[^0-9.,]/g, "").replace(",", ".");
  if (!/^\d+(\.\d{0,2})?$/.test(cleaned)) return null;
  const cents = Math.round(parseFloat(cleaned) * 100);
  return cents > 0 && cents <= 100_000_00 ? cents : null;
}

/** Today's date as YYYY-MM-DD in the user's local time zone. */
export function todayISO(): string {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export function formatDate(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = todayISO();
  if (iso.slice(0, 10) === today) return "Today";
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: y === new Date().getFullYear() ? undefined : "numeric",
  });
}

export const FREQUENCY_LABEL: Record<Frequency, string> = {
  weekly: "every week",
  fortnightly: "every 2 weeks",
  monthly: "every month",
};

/** Full Tailwind class strings so the build keeps them. */
export const CHILD_COLORS: Record<string, { card: string; dot: string }> = {
  sky: { card: "from-sky-400 to-blue-500", dot: "bg-sky-400" },
  rose: { card: "from-rose-400 to-pink-500", dot: "bg-rose-400" },
  amber: { card: "from-amber-400 to-orange-500", dot: "bg-amber-400" },
  emerald: { card: "from-emerald-400 to-teal-500", dot: "bg-emerald-400" },
  violet: { card: "from-violet-400 to-purple-500", dot: "bg-violet-400" },
  slate: { card: "from-slate-500 to-slate-700", dot: "bg-slate-500" },
};

export const CHILD_EMOJIS = ["🙂", "😎", "🦄", "🐯", "🚀", "⚽", "🎨", "🌸", "🦖", "🎮", "🐱", "⭐"];
