import { createClient } from "@supabase/supabase-js";
import { kidEmail, normalizeUsername, pinPassword, validateKidLogin } from "@/lib/kid-auth";

/**
 * Parents create, reset or remove a child's login here. Runs on the server
 * because it needs the Supabase SECRET key (never sent to the browser).
 */

type Body = { action: "create" | "reset" | "remove"; childId: string; username?: string; pin?: string };

function reply(status: number, body: Record<string, unknown>) {
  return Response.json(body, { status });
}

export async function POST(request: Request) {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) {
    return reply(500, { error: "Kid logins aren’t switched on yet: the server is missing SUPABASE_SECRET_KEY." });
  }
  const admin = createClient(url, secret, { auth: { persistSession: false, autoRefreshToken: false } });

  // 1. Who is asking?
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return reply(401, { error: "Please sign in again." });
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  if (!auth.user) {
    console.error("kid-login: could not verify caller:", authError?.message);
    return reply(401, { error: "Please sign in again." });
  }

  let body: Body;
  try {
    body = await request.json();
  } catch {
    return reply(400, { error: "Bad request" });
  }

  // 2. They must be a parent in this child's family.
  const { data: child } = await admin.from("children").select("id, family_id, name").eq("id", body.childId).maybeSingle();
  if (!child) return reply(404, { error: "Child not found" });
  const { data: me } = await admin
    .from("family_members")
    .select("role")
    .eq("family_id", child.family_id)
    .eq("user_id", auth.user.id)
    .maybeSingle();
  if (me?.role !== "parent") return reply(403, { error: "Only parents can manage kid logins." });

  const { data: existing } = await admin
    .from("family_members")
    .select("user_id, username")
    .eq("family_id", child.family_id)
    .eq("child_id", child.id)
    .maybeSingle();

  // 3. Do it.
  if (body.action === "create") {
    if (existing) return reply(409, { error: `${child.name} already has a login.` });
    const username = normalizeUsername(body.username ?? "");
    const pin = body.pin ?? "";
    const invalid = validateKidLogin(username, pin);
    if (invalid) return reply(400, { error: invalid });

    const { data: created, error } = await admin.auth.admin.createUser({
      email: kidEmail(username),
      password: pinPassword(pin),
      email_confirm: true,
      user_metadata: { kid: true, username },
    });
    if (error || !created.user) {
      const taken = /already|exists|registered/i.test(error?.message ?? "");
      return reply(taken ? 409 : 500, { error: taken ? "That username is taken — try another." : error?.message ?? "Could not create login" });
    }
    const { error: memberErr } = await admin.from("family_members").insert({
      family_id: child.family_id,
      user_id: created.user.id,
      display_name: child.name,
      role: "child",
      child_id: child.id,
      username,
    });
    if (memberErr) {
      await admin.auth.admin.deleteUser(created.user.id);
      return reply(500, { error: memberErr.message });
    }
    return reply(200, { ok: true, username });
  }

  if (!existing) return reply(404, { error: `${child.name} doesn’t have a login yet.` });

  if (body.action === "reset") {
    const pin = body.pin ?? "";
    const invalid = validateKidLogin(existing.username ?? "kid", pin);
    if (invalid) return reply(400, { error: invalid });
    const { error } = await admin.auth.admin.updateUserById(existing.user_id, { password: pinPassword(pin) });
    if (error) return reply(500, { error: error.message });
    return reply(200, { ok: true });
  }

  if (body.action === "remove") {
    const { error } = await admin.auth.admin.deleteUser(existing.user_id);
    if (error) return reply(500, { error: error.message });
    return reply(200, { ok: true });
  }

  return reply(400, { error: "Unknown action" });
}
