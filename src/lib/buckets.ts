import type { Bucket, BucketMove, Transaction } from "./types";

export interface BucketSplit {
  /** Money not in any bucket yet. */
  free: number;
  /** Balance of each bucket, by bucket id. */
  byBucket: Map<string, number>;
}

/** Same rules as the database's bucket_balance() / unallocated_balance(). */
export function splitFor(childId: string, buckets: Bucket[], moves: BucketMove[], transactions: Transaction[]): BucketSplit {
  const byBucket = new Map(buckets.map((b) => [b.id, 0]));
  let total = 0;
  for (const t of transactions) {
    if (t.child_id !== childId) continue;
    total += t.amount_cents;
    if (t.bucket_id && byBucket.has(t.bucket_id)) byBucket.set(t.bucket_id, byBucket.get(t.bucket_id)! + t.amount_cents);
  }
  for (const m of moves) {
    if (m.child_id !== childId) continue;
    if (m.to_bucket && byBucket.has(m.to_bucket)) byBucket.set(m.to_bucket, byBucket.get(m.to_bucket)! + m.amount_cents);
    if (m.from_bucket && byBucket.has(m.from_bucket)) byBucket.set(m.from_bucket, byBucket.get(m.from_bucket)! - m.amount_cents);
  }
  const inBuckets = [...byBucket.values()].reduce((s, v) => s + v, 0);
  return { free: total - inBuckets, byBucket };
}

export const BUCKET_EMOJIS = ["🛍️", "❤️", "🐷", "🎮", "🎁", "📚", "✈️", "⚽", "🎨", "🫙"];

export const BUCKET_PRESETS: { name: string; emoji: string; kid_can_withdraw: boolean }[] = [
  { name: "Free purchase", emoji: "🛍️", kid_can_withdraw: true },
  { name: "Charity", emoji: "❤️", kid_can_withdraw: true },
  { name: "Savings", emoji: "🐷", kid_can_withdraw: false },
];
