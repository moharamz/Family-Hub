import { createClient } from "@supabase/supabase-js";
import { mediaSummary } from "@/lib/media";
import { sendNotification, setVapidDetails } from "web-push";
import { winText } from "@/lib/wall-text";
import type { WinMeta } from "@/lib/types";

/**
 * The database pings this with the id of a new post or comment. Nothing in the
 * ping is trusted: the row is read back with the secret key, must be under
 * 10 minutes old, and is claimed (notified_at) so each one is alerted once.
 */

type Ping = { table?: string; id?: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function cut(text: string, max = 140) {
  return text.length > max ? text.slice(0, max - 1) + "…" : text;
}

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  const vapidPublic = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const vapidPrivate = process.env.VAPID_PRIVATE_KEY;
  if (!url || !secret || !vapidPublic || !vapidPrivate) return Response.json({ skipped: "not configured" });

  let ping: Ping;
  try {
    ping = await request.json();
  } catch {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }
  if (!ping.id || !UUID.test(ping.id) || (ping.table !== "posts" && ping.table !== "post_comments" && ping.table !== "messages")) {
    return Response.json({ error: "Bad request" }, { status: 400 });
  }

  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });
  const recent = new Date(Date.now() - 10 * 60 * 1000).toISOString();

  // Claim the row: only the first ping for a fresh row gets through.
  const { data: claimed } = await admin
    .from(ping.table)
    .update({ notified_at: new Date().toISOString() })
    .eq("id", ping.id)
    .is("notified_at", null)
    .gt("created_at", recent)
    .select("*");
  const row = claimed?.[0];
  if (!row) return Response.json({ skipped: "already sent or too old" });

  const familyId: string = row.family_id;
  const [{ data: members }, { data: family }] = await Promise.all([
    admin.from("family_members").select("user_id, display_name").eq("family_id", familyId),
    admin.from("families").select("currency").eq("id", familyId).single(),
  ]);
  const name = (uid: string | null) => members?.find((m) => m.user_id === uid)?.display_name ?? "Someone";

  let title: string;
  let body: string;
  let recipients: string[];
  let openUrl = "/";
  let tag = `post-${ping.table === "posts" ? row.id : row.post_id}`;
  const everyone = (members ?? []).map((m) => m.user_id as string);

  if (ping.table === "messages") {
    // Chat messages: everyone in the chat except the sender and anyone who muted it.
    // (Parents reading a kid's chat aren't in it, so they don't get alerts.)
    const [{ data: chat }, { data: people }] = await Promise.all([
      admin.from("chats").select("name, is_group").eq("id", row.chat_id).single(),
      admin.from("chat_members").select("user_id, muted").eq("chat_id", row.chat_id),
    ]);
    title = chat?.is_group ? `💬 ${name(row.author_id)} in ${chat.name ?? "your group"}` : `💬 ${name(row.author_id)}`;
    body = cut(row.body ?? "");
    recipients = (people ?? []).filter((p) => !p.muted && p.user_id !== row.author_id).map((p) => p.user_id as string);
    openUrl = `/chats?c=${row.chat_id}`;
    tag = `chat-${row.chat_id}`;
  } else if (ping.table === "posts") {
    if (row.kind === "win") {
      const w = winText(row.meta as WinMeta, family?.currency ?? "CAD");
      title = "🏆 Family win";
      body = `${w.icon} ${w.text}`;
      recipients = everyone;
    } else {
      title = `${name(row.author_id)} posted`;
      body = cut(mediaSummary(row.body ?? ""));
      recipients = everyone.filter((u) => u !== row.author_id);
    }
  } else {
    // Comments: tell the post's author and everyone else in the conversation.
    const [{ data: post }, { data: others }] = await Promise.all([
      admin.from("posts").select("author_id, kind, body").eq("id", row.post_id).single(),
      admin.from("post_comments").select("author_id").eq("post_id", row.post_id),
    ]);
    const involved = new Set<string>();
    if (post?.author_id) involved.add(post.author_id);
    if (post?.kind === "win") everyone.forEach((u) => involved.add(u));
    others?.forEach((c) => c.author_id && involved.add(c.author_id));
    involved.delete(row.author_id);
    title = `💬 ${name(row.author_id)} commented`;
    body = cut(row.body ?? "");
    recipients = [...involved];
  }

  if (recipients.length === 0) return Response.json({ sent: 0 });

  const { data: devices } = await admin
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("family_id", familyId)
    .in("user_id", recipients);

  setVapidDetails("https://famops-app.vercel.app", vapidPublic, vapidPrivate);
  const payload = JSON.stringify({ title, body, url: openUrl, tag });

  let sent = 0;
  await Promise.all(
    (devices ?? []).map(async (d) => {
      try {
        await sendNotification({ endpoint: d.endpoint, keys: { p256dh: d.p256dh, auth: d.auth } }, payload, { TTL: 60 * 60 * 24 });
        sent++;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        // The phone switched alerts off or the app was removed: forget it.
        if (status === 404 || status === 410) await admin.from("push_subscriptions").delete().eq("endpoint", d.endpoint);
        else console.warn("notify: push failed", status);
      }
    }),
  );
  return Response.json({ sent });
}
