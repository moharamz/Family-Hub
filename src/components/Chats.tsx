"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useFamily } from "@/lib/family-context";
import { formatDate } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import type { Chat, ChatMember, Member, Message } from "@/lib/types";
import { btn, ErrorText, errorMessage, input, Modal } from "./ui";
import { Avatar } from "./Wall";

/** Ask the server to send phone alerts now (the database also asks; each is only sent once). */
function pingAlerts(id: string) {
  fetch("/api/notify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ table: "messages", id }), keepalive: true }).catch(() => {});
}

function timeOf(iso: string) {
  return new Date(iso).toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

function localDay(iso: string) {
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function shortWhen(iso: string) {
  const day = localDay(iso);
  return formatDate(day) === "Today" ? timeOf(iso) : formatDate(day);
}

/** Number of chats you're in with messages you haven't read. */
export function unreadChats(chatMembers: ChatMember[], messages: Message[], me: string | null): number {
  if (!me) return 0;
  const mine = chatMembers.filter((m) => m.user_id === me);
  return mine.filter((m) => messages.some((x) => x.chat_id === m.chat_id && x.author_id !== me && x.created_at > m.last_read_at)).length;
}

function chatTitle(chat: Chat, members: ChatMember[], name: (u: string | null) => string, me: string | null) {
  if (chat.name) return chat.name;
  const others = members.filter((m) => m.user_id !== me).map((m) => name(m.user_id));
  return others.length ? others.join(", ") : "Just you";
}

/** The chats screen: your conversations, kids' chats parents can read, and one open chat. */
export function Chats() {
  const { chats = [], chatMembers = [], chatsReady, session, role } = useFamily();
  const me = session?.user.id ?? null;
  const [openId, setOpenId] = useState<string | null>(() =>
    typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("c"),
  );
  const [starting, setStarting] = useState(false);

  if (!chatsReady) {
    return (
      <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-800">
        Run database update <code>supabase/013_chats.sql</code> in Supabase to switch on chats.
      </p>
    );
  }

  const open = chats.find((c) => c.id === openId);
  if (open) {
    return (
      <ChatView
        chat={open}
        onBack={() => {
          setOpenId(null);
          if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
        }}
      />
    );
  }

  const isMember = (c: Chat) => chatMembers.some((m) => m.chat_id === c.id && m.user_id === me);
  const mine = chats.filter(isMember);
  const watched = chats.filter((c) => !isMember(c));

  return (
    <div className="space-y-6">
      {role === "child" && <KidPrivacyNote />}

      <section>
        <div className="mb-2 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-900">Your chats</h2>
          <button onClick={() => setStarting(true)} className={`${btn.primary} py-2 text-sm`}>
            ✏️ New chat
          </button>
        </div>
        {mine.length === 0 ? (
          <p className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 ring-1 ring-slate-100">
            No chats yet. Tap <b>New chat</b> to message someone in the family.
          </p>
        ) : (
          <ChatList chats={mine} onOpen={setOpenId} />
        )}
      </section>

      {role === "parent" && watched.length > 0 && (
        <section>
          <h2 className="text-lg font-bold text-slate-900">Kids’ chats</h2>
          <p className="mb-2 text-sm text-slate-500">You can read these because every kid in them has “parents can read” switched on.</p>
          <ChatList chats={watched} onOpen={setOpenId} readOnly />
        </section>
      )}

      {role === "parent" && <PrivacySwitches />}

      <Modal open={starting} title="New chat" onClose={() => setStarting(false)}>
        <NewChat
          onStarted={(id) => {
            setStarting(false);
            setOpenId(id);
          }}
        />
      </Modal>
    </div>
  );
}

function ChatList({ chats, onOpen, readOnly }: { chats: Chat[]; onOpen: (id: string) => void; readOnly?: boolean }) {
  const { chatMembers = [], messages = [], memberName, session } = useFamily();
  const me = session?.user.id ?? null;
  return (
    <ul className="divide-y divide-slate-100 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
      {chats.map((c) => {
        const people = chatMembers.filter((m) => m.chat_id === c.id);
        const mine = people.find((m) => m.user_id === me);
        const thread = messages.filter((m) => m.chat_id === c.id);
        const last = thread.at(-1);
        const unread = mine ? thread.filter((m) => m.author_id !== me && m.created_at > mine.last_read_at).length : 0;
        const other = c.is_group ? null : people.find((m) => m.user_id !== me);
        return (
          <li key={c.id}>
            <button onClick={() => onOpen(c.id)} className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-slate-50">
              {other ? <Avatar userId={other.user_id} /> : <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xl">👥</span>}
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p className={`truncate ${unread ? "font-bold" : "font-semibold"} text-slate-900`}>
                    {readOnly ? people.map((p) => memberName(p.user_id)).join(", ") : chatTitle(c, people, memberName, me)}
                  </p>
                  {last && <span className="shrink-0 text-xs text-slate-400">{shortWhen(last.created_at)}</span>}
                </div>
                <p className={`truncate text-sm ${unread ? "font-semibold text-slate-800" : "text-slate-500"}`}>
                  {last ? `${last.author_id === me ? "You: " : c.is_group || readOnly ? `${memberName(last.author_id)}: ` : ""}${last.body}` : "No messages yet"}
                </p>
              </div>
              {mine?.muted && <span title="Muted">🔕</span>}
              {unread > 0 && <span className="rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">{unread}</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function NewChat({ onStarted }: { onStarted: (chatId: string) => void }) {
  const { members = [], session, refresh } = useFamily();
  const me = session?.user.id ?? null;
  const [picked, setPicked] = useState<string[]>([]);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const others = members.filter((m) => m.user_id !== me);

  async function start() {
    setBusy(true);
    setError(null);
    const { data, error } = await supabase.rpc("start_chat", { p_others: picked, p_name: picked.length > 1 ? name.trim() || null : null });
    setBusy(false);
    if (error) return setError(errorMessage(error));
    await refresh();
    onStarted(data as string);
  }

  const toggle = (m: Member) => setPicked((p) => (p.includes(m.user_id) ? p.filter((x) => x !== m.user_id) : [...p, m.user_id]));

  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">Who do you want to chat with? Pick one person, or several for a group.</p>
      <div className="flex flex-wrap gap-2">
        {others.map((m) => {
          const on = picked.includes(m.user_id);
          return (
            <button
              key={m.user_id}
              onClick={() => toggle(m)}
              className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-semibold ring-1 transition ${
                on ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white text-slate-700 ring-slate-200"
              }`}
            >
              <span className="scale-75">
                <Avatar userId={m.user_id} />
              </span>
              {m.display_name}
            </button>
          );
        })}
        {others.length === 0 && <p className="text-sm text-slate-500">No one else is in the family yet.</p>}
      </div>
      {picked.length > 1 && (
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="Group name (optional), e.g. Parents" className={input} />
      )}
      <ErrorText message={error} />
      <button onClick={start} disabled={busy || picked.length === 0} className={`${btn.primary} w-full`}>
        {busy ? "Starting…" : picked.length > 1 ? "Start group chat" : "Start chat"}
      </button>
    </div>
  );
}

function ChatView({ chat, onBack }: { chat: Chat; onBack: () => void }) {
  const { chatMembers = [], messages = [], memberName, session, refresh, family } = useFamily();
  const me = session?.user.id ?? null;
  const people = useMemo(() => chatMembers.filter((m) => m.chat_id === chat.id), [chatMembers, chat.id]);
  const mine = people.find((m) => m.user_id === me);
  const thread = useMemo(() => messages.filter((m) => m.chat_id === chat.id), [messages, chat.id]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const bottom = useRef<HTMLDivElement>(null);

  // Mark as read (only when there is something new, so this doesn't loop).
  const lastOther = thread.filter((m) => m.author_id !== me).at(-1);
  useEffect(() => {
    if (!mine || !lastOther || lastOther.created_at <= mine.last_read_at) return;
    supabase.from("chat_members").update({ last_read_at: new Date().toISOString() }).eq("chat_id", chat.id).eq("user_id", me!).then(() => refresh());
  }, [mine, lastOther, chat.id, me, refresh]);

  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [thread.length]);

  async function send(e: React.FormEvent) {
    e.preventDefault();
    const body = text.trim();
    if (!body) return;
    setText("");
    setError(null);
    const { data, error } = await supabase.from("messages").insert({ family_id: family!.id, chat_id: chat.id, body }).select("id").single();
    if (error) {
      setText(body);
      return setError(errorMessage(error));
    }
    pingAlerts(data.id);
    await refresh();
  }

  async function act(action: PromiseLike<{ error: unknown }>, after?: () => void) {
    setError(null);
    const { error } = await action;
    if (error) return setError(errorMessage(error));
    after?.();
    await refresh();
  }

  // "Seen": under your latest message, who has read up to it.
  const myLast = thread.filter((m) => m.author_id === me).at(-1);
  const seenBy = myLast ? people.filter((p) => p.user_id !== me && p.last_read_at >= myLast.created_at).map((p) => memberName(p.user_id)) : [];
  const title = mine ? chatTitle(chat, people, memberName, me) : people.map((p) => memberName(p.user_id)).join(", ");

  return (
    <div className="flex min-h-[60vh] flex-col">
      <div className="mb-3 flex items-center gap-2">
        <button onClick={onBack} className={btn.ghost} aria-label="Back to chats">
          ← Chats
        </button>
        <h2 className="min-w-0 flex-1 truncate text-lg font-bold text-slate-900">{title}</h2>
        {mine && (
          <button
            onClick={() => act(supabase.from("chat_members").update({ muted: !mine.muted }).eq("chat_id", chat.id).eq("user_id", me!))}
            className={btn.ghost}
            title={mine.muted ? "Alerts are muted for this chat" : "Mute alerts for this chat"}
          >
            {mine.muted ? "🔕 Muted" : "🔔"}
          </button>
        )}
      </div>
      {chat.is_group && (
        <p className="-mt-2 mb-3 text-xs text-slate-500">
          {people.map((p) => memberName(p.user_id)).join(", ")}
          {mine && (
            <button
              onClick={() => confirm("Leave this group chat?") && act(supabase.rpc("leave_chat", { p_chat: chat.id }), onBack)}
              className="ml-2 text-slate-400 underline hover:text-rose-600"
            >
              Leave
            </button>
          )}
        </p>
      )}
      {!mine && (
        <p className="mb-3 rounded-xl bg-slate-100 px-3 py-2 text-xs text-slate-600">👀 You’re reading this as a parent. Only the people in the chat can send messages.</p>
      )}

      <div className="flex-1 space-y-1.5 rounded-3xl bg-white p-3 shadow-sm ring-1 ring-slate-100">
        {thread.length === 0 && <p className="py-8 text-center text-sm text-slate-400">Say hi! 👋</p>}
        {thread.map((m, i) => {
          const prev = thread[i - 1];
          const newDay = !prev || localDay(prev.created_at) !== localDay(m.created_at);
          const isMine = m.author_id === me;
          const showName = !isMine && (chat.is_group || !mine) && (!prev || prev.author_id !== m.author_id || newDay);
          return (
            <div key={m.id}>
              {newDay && <p className="py-2 text-center text-xs font-semibold text-slate-400">{formatDate(localDay(m.created_at))}</p>}
              <div className={`flex ${isMine ? "justify-end" : "justify-start"}`}>
                <div className="max-w-[80%]">
                  {showName && <p className="mb-0.5 ml-3 text-xs font-semibold text-slate-500">{memberName(m.author_id)}</p>}
                  <button
                    onClick={() => setSelected(selected === m.id ? null : m.id)}
                    className={`whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-left text-[15px] ${
                      isMine ? "rounded-br-md bg-indigo-600 text-white" : "rounded-bl-md bg-slate-100 text-slate-900"
                    }`}
                  >
                    {m.body}
                  </button>
                  {selected === m.id && (
                    <p className={`mt-0.5 flex gap-3 px-2 text-[11px] text-slate-400 ${isMine ? "justify-end" : ""}`}>
                      {timeOf(m.created_at)}
                      {isMine && (
                        <button
                          onClick={() => confirm("Delete this message?") && act(supabase.from("messages").delete().eq("id", m.id))}
                          className="hover:text-rose-600"
                        >
                          Delete
                        </button>
                      )}
                    </p>
                  )}
                </div>
              </div>
              {myLast?.id === m.id && seenBy.length > 0 && (
                <p className="mt-0.5 pr-2 text-right text-[11px] text-slate-400">Seen{chat.is_group ? ` by ${seenBy.join(", ")}` : ""}</p>
              )}
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      <ErrorText message={error} />
      {mine && (
        <form onSubmit={send} className="sticky bottom-2 mt-3 flex gap-2 rounded-2xl bg-white p-2 shadow-md ring-1 ring-slate-100">
          <input value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} placeholder="Message…" className={input} />
          <button type="submit" disabled={!text.trim()} className={btn.primary}>
            Send
          </button>
        </form>
      )}
    </div>
  );
}

/** What kids see about their privacy setting. */
function KidPrivacyNote() {
  const { kids = [], myChildId } = useFamily();
  const me = kids.find((k) => k.id === myChildId);
  const watched = me?.chats_supervised !== false;
  return (
    <p className={`rounded-2xl px-4 py-3 text-sm ${watched ? "bg-sky-50 text-sky-800" : "bg-emerald-50 text-emerald-800"}`}>
      {watched ? "👀 Your parents can read your chats." : "🔒 Your chats are private."}
    </p>
  );
}

/** Parents: one switch per kid for whether parents can read their chats. */
function PrivacySwitches() {
  const { kids = [], refresh } = useFamily();
  const [error, setError] = useState<string | null>(null);
  if (kids.length === 0) return null;

  async function flip(id: string, value: boolean) {
    setError(null);
    const { error } = await supabase.from("children").update({ chats_supervised: value }).eq("id", id);
    if (error) setError(errorMessage(error));
    await refresh();
  }

  return (
    <section>
      <h2 className="text-lg font-bold text-slate-900">Kids’ chat privacy</h2>
      <p className="mb-2 text-sm text-slate-500">When on, parents can read that kid’s chats. A chat with more than one kid is only readable if every kid in it has their switch on. Kids can see which way it’s set.</p>
      <ul className="divide-y divide-slate-100 rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
        {kids.map((k) => {
          const on = k.chats_supervised !== false;
          return (
            <li key={k.id} className="flex items-center gap-3 px-4 py-3">
              <span className="text-2xl">{k.emoji}</span>
              <p className="flex-1 font-medium text-slate-900">Parents can read {k.name}’s chats</p>
              <button
                role="switch"
                aria-checked={on}
                aria-label={`Parents can read ${k.name}'s chats`}
                onClick={() => flip(k.id, !on)}
                className={`relative h-7 w-12 rounded-full transition ${on ? "bg-indigo-600" : "bg-slate-300"}`}
              >
                <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? "left-[22px]" : "left-0.5"}`} />
              </button>
            </li>
          );
        })}
      </ul>
      <ErrorText message={error} />
    </section>
  );
}
