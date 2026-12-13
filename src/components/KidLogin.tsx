"use client";

import { useState } from "react";
import { useFamily } from "@/lib/family-context";
import { normalizeUsername, validateKidLogin } from "@/lib/kid-auth";
import { supabase } from "@/lib/supabase";
import type { Child } from "@/lib/types";
import { btn, ErrorText, Field, input, Modal } from "./ui";

export async function callKidLogin(body: Record<string, string>) {
  const send = (token: string | undefined) =>
    fetch("/api/kid-login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token ?? ""}` },
      body: JSON.stringify(body),
    });

  const { data } = await supabase.auth.getSession();
  let res = await send(data.session?.access_token);

  // The sign-in may have expired or been ended elsewhere: refresh once and retry.
  if (res.status === 401) {
    const { data: refreshed, error } = await supabase.auth.refreshSession();
    if (error || !refreshed.session) {
      await supabase.auth.signOut({ scope: "local" });
      throw new Error("Your sign-in has expired. Please sign in again.");
    }
    res = await send(refreshed.session.access_token);
  }

  const json = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new Error(json.error ?? `Something went wrong (${res.status})`);
}

/** Parent-only panel on a child's page: give the child a username + PIN login. */
export function KidLoginSection({ child }: { child: Child }) {
  const { members = [], refresh } = useFamily();
  const login = members.find((m) => m.role === "child" && m.child_id === child.id);
  const [dialog, setDialog] = useState<"create" | "reset" | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!confirm(`Remove ${child.name}’s login? They won’t be able to sign in any more. Their money and history stay.`)) return;
    setError(null);
    try {
      await callKidLogin({ action: "remove", childId: child.id });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <section className="mt-8">
      <h2 className="mb-2 text-lg font-bold text-slate-900">{child.name}’s login</h2>
      <div className="rounded-3xl bg-white p-4 shadow-sm ring-1 ring-slate-100">
        {login ? (
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex-1">
              <p className="text-sm text-slate-500">Username</p>
              <p className="font-mono text-lg font-bold text-slate-900">{login.username}</p>
              <p className="mt-1 text-xs text-slate-500">They sign in with “I’m a kid”. They can see their money and share it between buckets — nothing else.</p>
            </div>
            <button onClick={() => setDialog("reset")} className={btn.ghost}>
              New PIN
            </button>
            <button onClick={remove} className="rounded-lg px-2 py-1 text-sm font-medium text-rose-500 hover:bg-rose-50">
              Remove
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-3">
            <p className="flex-1 text-sm text-slate-600">
              Let {child.name} see their own balance and history, and share their money between buckets, with a username and PIN.
            </p>
            <button onClick={() => setDialog("create")} className={`${btn.primary} py-2 text-sm`}>
              Give {child.name} a login
            </button>
          </div>
        )}
        {error && <p className="mt-3 text-sm text-rose-600">{error}</p>}
      </div>

      <Modal
        open={dialog !== null}
        title={dialog === "reset" ? `New PIN for ${child.name}` : `Login for ${child.name}`}
        onClose={() => setDialog(null)}
      >
        {dialog && (
          <KidLoginForm
            child={child}
            mode={dialog}
            existingUsername={login?.username ?? undefined}
            onDone={async () => {
              setDialog(null);
              await refresh();
            }}
          />
        )}
      </Modal>
    </section>
  );
}

function KidLoginForm({
  child,
  mode,
  existingUsername,
  onDone,
}: {
  child: Child;
  mode: "create" | "reset";
  existingUsername?: string;
  onDone: () => void;
}) {
  const [username, setUsername] = useState(existingUsername ?? normalizeUsername(child.name).replace(/[^a-z0-9_]/g, ""));
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateKidLogin(username, pin);
    if (invalid) return setError(invalid);
    if (pin !== pin2) return setError("The two PINs don’t match");
    setBusy(true);
    setError(null);
    try {
      await callKidLogin({ action: mode, childId: child.id, username: normalizeUsername(username), pin });
      onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  const pinInput = `${input} text-center text-2xl tracking-[0.5em]`;
  return (
    <form onSubmit={submit} className="space-y-4">
      {mode === "create" ? (
        <Field label="Username" hint="3–20 characters: lowercase letters, numbers or _. Must be unique.">
          <input
            className={`${input} font-mono`}
            required
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            value={username}
            onChange={(e) => setUsername(e.target.value.toLowerCase())}
          />
        </Field>
      ) : (
        <p className="text-sm text-slate-600">
          Username: <b className="font-mono">{existingUsername}</b>
        </p>
      )}
      <Field label="PIN" hint="4–6 digits. Pick something they’ll remember.">
        <input
          className={pinInput}
          type="password"
          inputMode="numeric"
          maxLength={6}
          required
          autoComplete="new-password"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))}
        />
      </Field>
      <Field label="PIN again">
        <input
          className={pinInput}
          type="password"
          inputMode="numeric"
          maxLength={6}
          required
          autoComplete="new-password"
          value={pin2}
          onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))}
        />
      </Field>
      <ErrorText message={error} />
      <button className={`${btn.primary} w-full`} disabled={busy}>
        {busy ? "Saving…" : mode === "create" ? "Create login" : "Save new PIN"}
      </button>
    </form>
  );
}
