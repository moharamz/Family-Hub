"use client";

import { useState } from "react";
import { useFamily } from "@/lib/family-context";
import { CURRENCIES } from "@/lib/format";
import { supabase } from "@/lib/supabase";
import { btn, Centered, ErrorText, Field, input, errorMessage } from "./ui";

export function Onboarding() {
  const { refresh } = useFamily();
  const [mode, setMode] = useState<"create" | "join">("create");
  const [yourName, setYourName] = useState("");
  const [familyName, setFamilyName] = useState("");
  const [currency, setCurrency] = useState("GBP");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { error } =
        mode === "create"
          ? await supabase.rpc("create_family", {
              p_name: familyName,
              p_display_name: yourName,
              p_currency: currency,
              p_timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            })
          : await supabase.rpc("join_family", { p_code: code, p_display_name: yourName }).then((r) => {
              // join_family answers {"error": "…"} for a wrong or expired code.
              const msg = (r.data as { error?: string } | null)?.error;
              return msg ? { error: new Error(msg) } : r;
            });
      if (error) throw error;
      await refresh(true);
    } catch (err) {
      setError(errorMessage(err));
      setBusy(false);
    }
  }

  return (
    <Centered>
      <div className="w-full max-w-sm">
        <div className="mb-6 text-center">
          <div className="mb-3 text-5xl">👋</div>
          <h1 className="text-2xl font-bold text-slate-900">Set up your family</h1>
          <p className="mt-1 text-slate-500">Start a new family space, or join the one your partner made.</p>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
            {(["create", "join"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`rounded-lg py-2 text-sm font-semibold transition ${
                  mode === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                {m === "create" ? "Start new" : "Join with code"}
              </button>
            ))}
          </div>

          <Field label="Your name" hint="What your family will see, e.g. Mum, Dad, Ali.">
            <input className={input} required maxLength={60} value={yourName} onChange={(e) => setYourName(e.target.value)} />
          </Field>

          {mode === "create" ? (
            <>
              <Field label="Family name">
                <input className={input} required maxLength={80} placeholder="e.g. The Khan Family" value={familyName} onChange={(e) => setFamilyName(e.target.value)} />
              </Field>
              <Field label="Currency">
                <select className={input} value={currency} onChange={(e) => setCurrency(e.target.value)}>
                  {CURRENCIES.map((c) => (
                    <option key={c}>{c}</option>
                  ))}
                </select>
              </Field>
            </>
          ) : (
            <Field label="Invite code" hint="Your partner makes one under “👥 Family”. It works once, for 24 hours.">
              <input
                className={`${input} font-mono uppercase tracking-widest`}
                required
                maxLength={14}
                autoComplete="off"
                placeholder="ABCDE-FGH23"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
          )}

          <ErrorText message={error} />
          <button className={`${btn.primary} w-full`} disabled={busy}>
            {busy ? "Please wait…" : mode === "create" ? "Create family" : "Join family"}
          </button>
          <button type="button" onClick={() => supabase.auth.signOut({ scope: "local" })} className={`${btn.ghost} w-full`}>
            Sign out
          </button>
        </form>
      </div>
    </Centered>
  );
}
