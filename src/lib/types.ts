export type Kind = "allowance" | "topup" | "penalty" | "purchase" | "adjustment";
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
  uses_checklist?: boolean;
}

export type TaskCategory = "homework" | "chores" | "behaviour" | "other";

export interface Task {
  id: string;
  family_id: string;
  child_id: string;
  title: string;
  category: TaskCategory;
  /** 0 = Sunday … 6 = Saturday. null = once a week (any day). */
  days: number[] | null;
  starts_on: string;
  archived_on: string | null;
  created_at: string;
}

export interface TaskCheck {
  id: string;
  family_id: string;
  child_id: string;
  task_id: string;
  on_date: string;
  checked_by: string | null;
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
  bucket_id?: string | null;
}

export interface Bucket {
  id: string;
  family_id: string;
  name: string;
  emoji: string;
  kid_can_withdraw: boolean;
  sort: number;
  created_at: string;
}

export interface BucketMove {
  id: string;
  family_id: string;
  child_id: string;
  from_bucket: string | null;
  to_bucket: string | null;
  amount_cents: number;
  created_by: string | null;
  created_at: string;
}
