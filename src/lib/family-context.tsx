"use client";

import type { Session } from "@supabase/supabase-js";
import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { supabase, supabaseConfigured } from "./supabase";
import { addDays } from "./checklist";
import { todayISO } from "./format";
import type { Bucket, BucketMove, CalendarEvent, Child, Family, ListItem, Member, Chat, ChatMember, Message, Post, PostComment, PostReaction, Schedule, Task, TaskCheck, Transaction } from "./types";

type Status = "loading" | "not-configured" | "signed-out" | "no-family" | "ready" | "error";

interface FamilyData {
  /** "parent" can do everything; "child" sees only their own money. */
  role: Member["role"];
  myChildId: string | null;
  family: Family;
  members: Member[];
  kids: Child[];
  schedules: Schedule[];
  transactions: Transaction[];
  tasks: Task[];
  checks: TaskCheck[];
  /** False until database update 004 has been run. */
  checklistReady: boolean;
  buckets: Bucket[];
  moves: BucketMove[];
  /** False until database update 005 has been run. */
  bucketsReady: boolean;
  listItems: ListItem[];
  /** False until database update 006 has been run. */
  listsReady: boolean;
  events: CalendarEvent[];
  /** False until database update 009 has been run. */
  calendarReady: boolean;
  posts: Post[];
  comments: PostComment[];
  reactions: PostReaction[];
  /** False until database update 010 has been run. */
  wallReady: boolean;
  chats: Chat[];
  chatMembers: ChatMember[];
  messages: Message[];
  /** False until database update 013 has been run. */
  chatsReady: boolean;
}

interface FamilyContextValue extends Partial<FamilyData> {
  status: Status;
  session: Session | null;
  error: string | null;
  /** Reload everything. Pass true to also pay out any due scheduled contributions. */
  refresh: (payDue?: boolean) => Promise<void>;
  memberName: (userId: string | null) => string;
  balanceOf: (childId: string) => number;
}

const FamilyContext = createContext<FamilyContextValue | null>(null);

export function useFamily() {
  const ctx = useContext(FamilyContext);
  if (!ctx) throw new Error("useFamily must be used inside FamilyProvider");
  return ctx;
}

export function FamilyProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [status, setStatus] = useState<Status>(supabaseConfigured ? "loading" : "not-configured");
  const [data, setData] = useState<FamilyData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const userId = session?.user.id ?? null;

  // 1. Track who is signed in.
  useEffect(() => {
    if (!supabaseConfigured) return;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (!s) {
        setData(null);
        setStatus("signed-out");
      }
    });
    return () => sub.subscription.unsubscribe();
  }, []);

  // 2. Load the family's data.
  const refresh = useCallback(
    async (payDue = false) => {
      if (!userId) return;
      try {
        const { data: mem, error: memErr } = await supabase
          .from("family_members")
          .select("family_id, role, child_id")
          .eq("user_id", userId)
          .order("joined_at")
          .limit(1);
        if (memErr) throw memErr;
        if (!mem || mem.length === 0) {
          setData(null);
          setStatus("no-family");
          return;
        }
        const fid = mem[0].family_id as string;
        const role = (mem[0].role ?? "parent") as Member["role"];
        const myChildId = (mem[0].child_id ?? null) as string | null;

        // Families created before time zones existed: adopt this device's time zone once.
        if (payDue && role === "parent") {
          const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
          await supabase.from("families").update({ timezone: tz }).eq("id", fid).eq("timezone", "UTC").neq("timezone", tz);
        }

        if (payDue) {
          const { error: payErr } = await supabase.rpc("process_due_schedules");
          if (payErr) console.warn("Could not process schedules:", payErr.message);
        }

        const since = addDays(todayISO(), -180);
        const doneSince = addDays(todayISO(), -30);
        const wallSince = new Date(Date.now() - 120 * 86400000).toISOString();
        const [f, m, c, s, t, tk, ck, bk, bm, li, ev, po, pc, pr, ch, cm, ms] = await Promise.all([
          // Kids can't read the family row (it holds the join code), so they get the basics.
          role === "parent"
            ? supabase.from("families").select("*").eq("id", fid).single()
            : supabase.rpc("family_basics", { p_family: fid }).single(),
          supabase.from("family_members").select("*").eq("family_id", fid).order("joined_at"),
          supabase.from("children").select("*").eq("family_id", fid).order("created_at"),
          supabase.from("schedules").select("*").eq("family_id", fid).order("created_at"),
          supabase
            .from("transactions")
            .select("*")
            .eq("family_id", fid)
            .order("occurred_on", { ascending: false })
            .order("created_at", { ascending: false }),
          supabase.from("tasks").select("*").eq("family_id", fid).order("created_at"),
          supabase.from("task_checks").select("*").eq("family_id", fid).gte("on_date", since),
          supabase.from("buckets").select("*").eq("family_id", fid).order("sort").order("created_at"),
          supabase.from("bucket_moves").select("*").eq("family_id", fid).order("created_at", { ascending: false }),
          // Family lists are for parents. Ticked-off items drop away after 30 days.
          role === "parent"
            ? supabase.from("list_items").select("*").eq("family_id", fid).or(`done.eq.false,done_at.gte.${doneSince}`).order("created_at")
            : Promise.resolve({ data: [], error: null }),
          role === "parent"
            ? supabase.from("events").select("*").eq("family_id", fid).order("start_date")
            : Promise.resolve({ data: [], error: null }),
          // The family wall: everyone, kids included. Last 4 months.
          supabase.from("posts").select("*").eq("family_id", fid).gte("created_at", wallSince).order("created_at", { ascending: false }),
          supabase.from("post_comments").select("*").eq("family_id", fid).gte("created_at", wallSince).order("created_at"),
          supabase.from("post_reactions").select("*").eq("family_id", fid).gte("created_at", wallSince),
          // Chats: the ones you are in, plus (parents) kids' chats whose switch is on.
          supabase.from("chats").select("*").eq("family_id", fid).order("last_message_at", { ascending: false }),
          supabase.from("chat_members").select("*").eq("family_id", fid),
          supabase.from("messages").select("*").eq("family_id", fid).gte("created_at", wallSince).order("created_at"),
        ]);
        const firstError = [f, m, c, s, t].find((r) => r.error)?.error;
        if (firstError) throw firstError;
        // Checklists are optional: before database update 004 the tables don't exist yet.
        if (tk.error) console.warn("Checklist not available:", tk.error.message);

        setData({
          role,
          myChildId,
          family: f.data as Family,
          members: m.data as Member[],
          kids: c.data as Child[],
          schedules: s.data as Schedule[],
          transactions: t.data as Transaction[],
          tasks: tk.error ? [] : (tk.data as Task[]),
          checks: ck.error ? [] : (ck.data as TaskCheck[]),
          checklistReady: !tk.error,
          buckets: bk.error ? [] : (bk.data as Bucket[]),
          moves: bm.error ? [] : (bm.data as BucketMove[]),
          bucketsReady: !bk.error,
          listItems: li.error ? [] : (li.data as ListItem[]),
          listsReady: !li.error,
          events: ev.error ? [] : (ev.data as CalendarEvent[]),
          calendarReady: !ev.error,
          posts: po.error ? [] : (po.data as Post[]),
          comments: pc.error ? [] : (pc.data as PostComment[]),
          reactions: pr.error ? [] : (pr.data as PostReaction[]),
          wallReady: !po.error,
          chats: ch.error ? [] : (ch.data as Chat[]),
          chatMembers: cm.error ? [] : (cm.data as ChatMember[]),
          messages: ms.error ? [] : (ms.data as Message[]),
          chatsReady: !ch.error,
        });
        setError(null);
        setStatus("ready");
      } catch (e) {
        const message = e instanceof Error ? e.message : (e as { message?: string })?.message ?? String(e);
        setError(message);
        setStatus("error");
      }
    },
    [userId],
  );

  useEffect(() => {
    if (!userId) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading data when the signed-in user changes
    refresh(true);
    // Catch up on scheduled payments when the app comes back to the foreground.
    const onVisible = () => {
      if (document.visibilityState === "visible") refresh(true);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => document.removeEventListener("visibilitychange", onVisible);
  }, [userId, refresh]);

  // Phone alerts: the database pings the server for each new post/comment, but
  // that ping can fail. Any device that sees one still unsent nudges the server
  // (the server only ever sends each one once, and only while it is fresh).
  const nudged = useRef(new Set<string>());
  useEffect(() => {
    if (!data) return;
    const fresh = Date.now() - 9 * 60 * 1000;
    const pending: [string, string][] = [
      ...data.posts.map((p) => ["posts", p] as const),
      ...data.comments.map((c) => ["post_comments", c] as const),
      ...data.messages.map((m) => ["messages", m] as const),
    ]
      .filter(([, r]) => r.notified_at === null && new Date(r.created_at).getTime() > fresh && !nudged.current.has(r.id))
      .map(([table, r]) => [table, r.id]);
    for (const [table, id] of pending) {
      nudged.current.add(id);
      fetch("/api/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table, id }) }).catch(() => {});
    }
  }, [data]);

  // 3. Live updates: when the other parent changes something, reload.
  const familyId = data?.family.id;
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (!familyId) return;
    const reload = () => {
      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => refresh(false), 300);
    };
    let channel = supabase.channel(`family-${familyId}`);
    for (const table of ["transactions", "children", "schedules", "family_members", "families", "tasks", "task_checks", "buckets", "bucket_moves", "list_items", "events", "posts", "post_comments", "post_reactions", "chats", "chat_members", "messages"]) {
      channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, reload);
    }
    channel.subscribe();
    return () => {
      if (timer.current) clearTimeout(timer.current);
      supabase.removeChannel(channel);
    };
  }, [familyId, refresh]);

  const memberName = useCallback(
    (uid: string | null) => {
      if (!uid) return "Someone";
      if (uid === userId) return "You";
      return data?.members.find((m) => m.user_id === uid)?.display_name ?? "A former member";
    },
    [data, userId],
  );

  const balanceOf = useCallback(
    (childId: string) =>
      (data?.transactions ?? [])
        .filter((t) => t.child_id === childId)
        .reduce((sum, t) => sum + t.amount_cents, 0),
    [data],
  );

  return (
    <FamilyContext.Provider
      value={{ status, session, error, refresh, memberName, balanceOf, ...(data ?? {}) }}
    >
      {children}
    </FamilyContext.Provider>
  );
}
