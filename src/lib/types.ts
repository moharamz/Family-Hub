export type Kind = "allowance" | "topup" | "penalty" | "purchase" | "adjustment";
export type Frequency = "weekly" | "fortnightly" | "monthly";

export interface Family {
  id: string;
  name: string;
  currency: string;
  /** Only visible to parents. */
  join_code?: string;
  /** The code only works before this time (and only once). */
  join_code_expires_at?: string | null;
  /** Private calendar-feed link (parents only; needs update 016). */
  calendar_token?: string | null;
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
  /** false = parents can't read this kid's chats (needs update 013). */
  chats_supervised?: boolean;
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

export type ListKind = "todo" | "groceries" | "wishlist";

export interface ListItem {
  id: string;
  family_id: string;
  list: ListKind;
  title: string;
  note: string | null;
  quantity: string | null;
  due_on: string | null;
  assigned_to: string | null;
  for_child: string | null;
  for_member: string | null;
  price_cents: number | null;
  url: string | null;
  done: boolean;
  done_at: string | null;
  done_by: string | null;
  created_by: string | null;
  created_at: string;
  event_id?: string | null;
  /** Groceries only (needs update 015). */
  category?: GroceryCategory | null;
}

export type GroceryCategory = "breads" | "produce" | "dairy" | "frozen" | "snacks" | "clothes";

export type Repeat = "none" | "weekly" | "monthly" | "yearly";

export interface CalendarEvent {
  id: string;
  family_id: string;
  title: string;
  start_date: string;
  end_date: string | null;
  /** "HH:MM:SS", family local time. null = all day. */
  start_time: string | null;
  end_time: string | null;
  repeat: Repeat;
  repeat_until: string | null;
  location: string | null;
  note: string | null;
  child_ids: string[];
  member_ids: string[];
  created_by: string | null;
  created_at: string;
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

export type PostKind = "message" | "win";

/** Details for automatic wins, filled in by the database. */
export interface WinMeta {
  type: "checklist" | "bucket" | "payday";
  name?: string;
  child_emoji?: string;
  week?: string;
  tasks?: number;
  amount_cents?: number;
  bucket?: string;
  emoji?: string;
  pct?: number;
}

export interface Post {
  id: string;
  family_id: string;
  kind: PostKind;
  author_id: string | null;
  body: string | null;
  child_id: string | null;
  meta: WinMeta | null;
  created_at: string;
  notified_at?: string | null;
}

export interface PostComment {
  id: string;
  family_id: string;
  post_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  notified_at?: string | null;
}

export interface PostReaction {
  family_id: string;
  post_id: string;
  user_id: string;
  emoji: string;
  created_at: string;
}

export interface Chat {
  id: string;
  family_id: string;
  name: string | null;
  is_group: boolean;
  created_by: string | null;
  created_at: string;
  last_message_at: string;
}

export interface ChatMember {
  chat_id: string;
  family_id: string;
  user_id: string;
  last_read_at: string;
  muted: boolean;
  joined_at: string;
}

export interface Message {
  id: string;
  family_id: string;
  chat_id: string;
  author_id: string | null;
  body: string;
  created_at: string;
  notified_at?: string | null;
}
