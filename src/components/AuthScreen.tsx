"use client";

import { useState } from "react";
import { kidEmail, pinPassword, validateKidLogin } from "@/lib/kid-auth";
import { supabase } from "@/lib/supabase";
import { btn, Centered, ErrorText, Field, input, errorMessage } from "./ui";

export function AuthScreen() {
  const [mode, setMode] = useState<"signin" | "signup" | "kid">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setInfo(null);
    try {
      if (mode === "kid") {
        const invalid = validateKidLogin(email, password);
        if (invalid) throw new Error(invalid);
        const { error } = await supabase.auth.signInWithPassword({ email: kidEmail(email), password: pinPassword(password) });
        if (error) throw new Error("That username and PIN don’t match. Ask a parent if you’ve forgotten your PIN.");
      } else if (mode === "signin") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email,
          password,
          options: { emailRedirectTo: window.location.origin },
        });
        if (error) throw error;
        if (!data.session) {
          setInfo("Almost there! Check your email and click the confirmation link, then sign in.");
          setMode("signin");
        }
      }
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Centered>
      <div className="w-full max-w-sm">
        <div className="mb-8 text-center">
          <div className="mb-3 text-5xl">🏡</div>
          <h1 className="text-3xl font-bold text-slate-900">FamOps</h1>
          <p className="mt-1 text-slate-500">Family operations: messages, money, lists and calendar.</p>
        </div>

        <form onSubmit={submit} className="space-y-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
          <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
            {(["signin", "signup", "kid"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => {
                  setMode(m);
                  setError(null);
                  setEmail("");
                  setPassword("");
                }}
                className={`rounded-lg py-2 text-sm font-semibold transition ${
                  mode === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-500"
                }`}
              >
                {m === "signin" ? "Sign in" : m === "signup" ? "New account" : "I’m a kid"}
              </button>
            ))}
          </div>

          {mode === "kid" ? (
            <>
              <Field label="Username">
                <input
                  className={input}
                  required
                  autoCapitalize="none"
                  autoCorrect="off"
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              <Field label="PIN">
                <input
                  className={`${input} text-center text-2xl tracking-[0.5em]`}
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,6}"
                  maxLength={6}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value.replace(/\D/g, ""))}
                />
              </Field>
            </>
          ) : (
            <>
              <Field label="Email">
                <input className={input} type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </Field>
              <Field label="Password" hint={mode === "signup" ? "At least 6 characters." : undefined}>
                <input
                  className={input}
                  type="password"
                  required
                  minLength={6}
                  autoComplete={mode === "signin" ? "current-password" : "new-password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </Field>
            </>
          )}

          <ErrorText message={error} />
          {info && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{info}</p>}

          <button className={`${btn.primary} w-full`} disabled={busy}>
            {busy ? "Please wait…" : mode === "signup" ? "Create account" : "Sign in"}
          </button>
        </form>
      </div>
    </Centered>
  );
}
