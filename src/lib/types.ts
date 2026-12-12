export type Kind = "allowance" | "topup" | "penalty" | "adjustment";
export type Frequency = "weekly" | "fortnightly" | "monthly";

export interface Family {
  id: string;
  name: string;
  currency: string;
  /** Only visible to parents. */
  join_code?: string;
  timezone?: string;
  created_by: string;
}

export interface Member {
  family_id: string;
  user_id: string;
  display_name: string;
  role: "parent" | "child";
  child_id?: string | null;
  username?: string | null;
}

export interface Child {
  id: string;
  family_id: string;
  name: string;
  emoji: string;
  color: string;
  created_at: string;
}

export interface Schedule {
  id: string;
  family_id: string;
  child_id: string;
  amount_cents: number;
  frequency: Frequency;
  start_date: string;
  runs_done: number;
  next_run: string;
  active: boolean;
  note: string | null;
  created_by: string | null;
}

export interface Transaction {
  id: string;
  family_id: string;
  child_id: string;
  amount_cents: number;
  kind: Kind;
  note: string | null;
  schedule_id: string | null;
  occurred_on: string;
  created_by: string | null;
  created_at: string;
}
