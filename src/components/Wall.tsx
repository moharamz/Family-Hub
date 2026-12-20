"use client";

import { useEffect, useState } from "react";
import { useFamily } from "@/lib/family-context";
import { parseMedia } from "@/lib/media";
import { winText } from "@/lib/wall-text";
import { supabase } from "@/lib/supabase";
import type { Post, PostComment, PostReaction } from "@/lib/types";
import { PostMedia } from "./PostMedia";
import { btn, ErrorText, errorMessage, input } from "./ui";

export const REACTIONS = ["❤️", "👍", "😂", "🎉", "😮", "🙏"];
const QUICK_EMOJIS = ["😀", "😂", "😍", "🥳", "👍", "❤️", "🎉", "🙏", "😢", "😮", "🔥", "⭐", "🏆", "🍕", "⚽", "🎮"];
const SEEN_KEY = "famops-wall-seen";

/** Ask the server to send phone alerts now (the database also asks; each is only sent once). */
function pingAlerts(table: "posts" | "post_comments", id: string) {
  fetch("/api/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table, id }), keepalive: true }).catch(() => {});
}

/** When this person last looked at the wall (for the "new posts" badge). */
export function wallSeenAt(): string {
  if (typeof window === "undefined") return new Date().toISOString();
  return localStorage.getItem(SEEN_KEY) ?? "1970-01-01T00:00:00Z";
}

export function unreadPosts(posts: Post[], me: string | null): number {
  const seen = wallSeenAt();
  return posts.filter((p) => p.created_at > seen && (p.author_id !== me || p.kind === "win")).length;
}

function timeAgo(iso: string): string {
  const mins = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} h ago`;
  const d = new Date(iso);
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) +
    " · " + d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** The family wall: messages, reactions, comments and automatic wins. */
export function Wall() {
  const { posts = [], comments = [], reactions = [], wallReady, session, role, refresh } = useFamily();
  const me = session?.user.id ?? null;
  const [error, setError] = useState<string | null>(null);

  // Mark everything as seen while the wall is open.
  useEffect(() => {
    localStorage.setItem(SEEN_KEY, new Date().toISOString());
  }, [posts.length]);

  if (!wallReady) {
    return (
      <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
        Run database update <code>supabase/010_wall.sql</code> in Supabase to switch on the family wall.
      </p>
    );
  }

  async function run(action: PromiseLike<{ error: unknown }>) {
    setError(null);
    const { error } = await action;
    if (error) setError(errorMessage(error));
    await refresh();
  }

  return (
    <div className="space-y-4">
      <Composer onError={setError} />
      <ErrorText message={error} />
      {posts.length === 0 ? (
        <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 ring-1 ring-slate-100">
          Nothing here yet — say hello to the family! 👋
          <br />
          Wins like a finished checklist will show up here too.
        </p>
      ) : (
        <ul className="space-y-4">
          {posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              me={me}
              isParent={role === "parent"}
              comments={comments.filter((c) => c.post_id === p.id)}
              reactions={reactions.filter((r) => r.post_id === p.id)}
              run={run}
            />
          ))}
        </ul>
      )}
    </div>
  );
}

export function Avatar({ userId }: { userId: string | null }) {
  const { members = [], kids = [] } = useFamily();
  const m = members.find((x) => x.user_id === userId);
  const kid = m?.child_id ? kids.find((k) => k.id === m.child_id) : undefined;
  if (kid) return <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-2xl">{kid.emoji}</span>;
  const initial = (m?.display_name ?? "?").trim().charAt(0).toUpperCase();
  return (
    <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-base font-bold ${m?.role === "child" ? "bg-amber-100 text-amber-700" : "bg-indigo-100 text-indigo-700"}`}>
      {initial}
    </span>
  );
}

function Composer({ onError }: { onError: (e: string | null) => void }) {
  const { family, refresh } = useFamily();
  const [text, setText] = useState("");
  const [showEmojis, setShowEmojis] = useState(false);
  const [busy, setBusy] = useState(false);

  async function post(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setBusy(true);
    onError(null);
    const { data, error } = await supabase.from("posts").insert({ family_id: family!.id, body }).select("id").single();
    setBusy(false);
    if (error) return onError(errorMessage(error));
    pingAlerts("posts", data.id);
    setText("");
    setShowEmojis(false);
    await refresh();
  }

  return (
    <form onSubmit={post} className="rounded-2xl bg-white p-3 shadow-sm ring-1 ring-slate-100">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={1000}
        rows={2}
        placeholder="Share something with the family… (paste a YouTube or Google Drive link to add a video or picture)"
        className={`${input} resize-none`}
      />
      <ComposerPreview text={text} />
      {showEmojis && (
        <div className="mt-2 flex flex-wrap gap-1">
          {QUICK_EMOJIS.map((em) => (
            <button key={em} type="button" onClick={() => setText((t) => t + em)} className="rounded-lg px-1.5 py-1 text-2xl hover:bg-slate-100">
              {em}
            </button>
          ))}
        </div>
      )}
      <div className="mt-2 flex items-center justify-between">
        <button type="button" onClick={() => setShowEmojis((s) => !s)} className={btn.ghost} aria-label="Add an emoji">
          😀 Emoji
        </button>
        <button type="submit" disabled={busy || !text.trim()} className={btn.primary}>
          {busy ? "Posting…" : "Post"}
        </button>
      </div>
    </form>
  );
}

function PostCard({
  post,
  me,
  isParent,
  comments,
  reactions,
  run,
}: {
  post: Post;
  me: string | null;
  isParent: boolean;
  comments: PostComment[];
  reactions: PostReaction[];
  run: (a: PromiseLike<{ error: unknown }>) => Promise<void>;
}) {
  const { family, memberName } = useFamily();
  const [showComments, setShowComments] = useState(comments.length > 0 && comments.length <= 2);
  const canDelete = isParent || (post.author_id !== null && post.author_id === me);
  const win = post.kind === "win" ? winText(post.meta, family!.currency) : null;

  function remove() {
    if (!confirm("Delete this post?")) return;
    run(supabase.from("posts").delete().eq("id", post.id));
  }

  return (
    <li className={`rounded-2xl p-4 shadow-sm ring-1 ${win ? "bg-gradient-to-br from-amber-50 to-yellow-50 ring-amber-200" : "bg-white ring-slate-100"}`}>
      <div className="flex items-start gap-3">
        {win ? (
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100 text-2xl">{post.meta?.child_emoji ?? "🏆"}</span>
        ) : (
          <Avatar userId={post.author_id} />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline justify-between gap-2">
            <p className="font-semibold text-slate-900">{win ? "🏆 Family win" : memberName(post.author_id)}</p>
            <p className="shrink-0 text-xs text-slate-400">{timeAgo(post.created_at)}</p>
          </div>
          {win ? (
            <p className="mt-1 text-[15px] text-slate-800">
              <span className="mr-1 text-xl">{win.icon}</span>
              {win.text}
            </p>
          ) : (
            <PostBody body={post.body ?? ""} />
          )}
        </div>
      </div>

      <Reactions postId={post.id} reactions={reactions} me={me} run={run} />

      <div className="mt-2 flex items-center gap-3 text-sm">
        <button onClick={() => setShowComments((s) => !s)} className="font-medium text-slate-500 hover:text-slate-700">
          💬 {comments.length === 0 ? "Comment" : `${comments.length} comment${comments.length === 1 ? "" : "s"}`}
        </button>
        {canDelete && (
          <button onClick={remove} className="ml-auto text-slate-400 hover:text-rose-600">
            Delete
          </button>
        )}
      </div>

      {showComments && <Comments post={post} comments={comments} me={me} isParent={isParent} run={run} />}
    </li>
  );
}

function Reactions({
  postId,
  reactions,
  me,
  run,
}: {
  postId: string;
  reactions: PostReaction[];
  me: string | null;
  run: (a: PromiseLike<{ error: unknown }>) => Promise<void>;
}) {
  const { family, memberName } = useFamily();

  function toggle(emoji: string) {
    const mine = reactions.some((r) => r.emoji === emoji && r.user_id === me);
    run(
      mine
        ? supabase.from("post_reactions").delete().eq("post_id", postId).eq("user_id", me!).eq("emoji", emoji)
        : supabase.from("post_reactions").insert({ family_id: family!.id, post_id: postId, emoji }),
    );
  }

  // "You" first, then everyone else, for each emoji that has reactions.
  const byEmoji = REACTIONS.map((emoji) => {
    const people = reactions
      .filter((r) => r.emoji === emoji)
      .sort((a, b) => Number(b.user_id === me) - Number(a.user_id === me) || a.created_at.localeCompare(b.created_at))
      .map((r) => memberName(r.user_id));
    return { emoji, people };
  }).filter((x) => x.people.length > 0);

  return (
    <>
    <div className="mt-3 flex flex-wrap gap-1.5">
      {REACTIONS.map((emoji) => {
        const who = reactions.filter((r) => r.emoji === emoji);
        const mine = who.some((r) => r.user_id === me);
        return (
          <button
            key={emoji}
            onClick={() => toggle(emoji)}
            title={who.map((r) => memberName(r.user_id)).join(", ")}
            aria-label={`React ${emoji}${who.length ? ` (${who.length})` : ""}`}
            aria-pressed={mine}
            className={`flex items-center gap-1 rounded-full px-2.5 py-1 text-sm transition ${
              mine ? "bg-indigo-100 ring-1 ring-indigo-300" : who.length ? "bg-slate-100" : "bg-slate-50 opacity-60 hover:opacity-100"
            }`}
          >
            <span className="text-base">{emoji}</span>
            {who.length > 0 && <span className="font-semibold text-slate-700">{who.length}</span>}
          </button>
        );
      })}
    </div>
    {byEmoji.length > 0 && (
      <p className="mt-2 text-xs leading-5 text-slate-500">
        {byEmoji.map(({ emoji, people }, i) => (
          <span key={emoji}>
            {i > 0 && <span className="mx-1.5 text-slate-300">·</span>}
            <span className="mr-0.5">{emoji}</span>
            {people.join(", ")}
          </span>
        ))}
      </p>
    )}
    </>
  );
}

function Comments({
  post,
  comments,
  me,
  isParent,
  run,
}: {
  post: Post;
  comments: PostComment[];
  me: string | null;
  isParent: boolean;
  run: (a: PromiseLike<{ error: unknown }>) => Promise<void>;
}) {
  const { memberName } = useFamily();
  const [text, setText] = useState("");

  async function add(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    await run(
      supabase
        .from("post_comments")
        .insert({ family_id: post.family_id, post_id: post.id, body })
        .select("id")
        .single()
        .then((r) => {
          if (r.data) pingAlerts("post_comments", r.data.id);
          return r;
        }),
    );
  }

  return (
    <div className="mt-3 space-y-2 border-t border-slate-100 pt-3">
      {comments.map((c) => (
        <div key={c.id} className="flex items-start gap-2">
          <div className="scale-75 origin-top-left -mr-2">
            <Avatar userId={c.author_id} />
          </div>
          <div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-2">
            <div className="flex items-baseline justify-between gap-2">
              <p className="text-sm font-semibold text-slate-900">{memberName(c.author_id)}</p>
              <p className="shrink-0 text-[11px] text-slate-400">{timeAgo(c.created_at)}</p>
            </div>
            <p className="whitespace-pre-wrap break-words text-sm text-slate-800">{c.body}</p>
            {(isParent || c.author_id === me) && (
              <button
                onClick={() => confirm("Delete this comment?") && run(supabase.from("post_comments").delete().eq("id", c.id))}
                className="text-xs text-slate-400 hover:text-rose-600"
              >
                Delete
              </button>
            )}
          </div>
        </div>
      ))}
      <form onSubmit={add} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={500} placeholder="Write a comment…" className={input} />
        <button type="submit" disabled={!text.trim()} className={btn.secondary}>
          Send
        </button>
      </form>
    </div>
  );
}

/** A post's text, with YouTube and Google Drive links shown as a player or picture. */
function PostBody({ body }: { body: string }) {
  const { text, media } = parseMedia(body);
  return (
    <>
      {text && <p className="mt-1 whitespace-pre-wrap break-words text-[15px] text-slate-800">{text}</p>}
      <PostMedia media={media} />
    </>
  );
}

/** While writing: show the videos and pictures the post will have. */
function ComposerPreview({ text }: { text: string }) {
  const { media } = parseMedia(text);
  if (media.length === 0) return null;
  const hasDrive = media.some((m) => m.kind === "drive");
  return (
    <div className="mt-2">
      <PostMedia media={media} />
      {hasDrive && <p className="mt-1 text-xs text-slate-500">Google Drive pictures show only if the picture is shared as “Anyone with the link”.</p>}
    </div>
  );
}
