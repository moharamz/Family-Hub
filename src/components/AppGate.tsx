"use client";

import { useFamily } from "@/lib/family-context";
import { AuthScreen } from "./AuthScreen";
import { KidHome } from "./KidHome";
import { Onboarding } from "./Onboarding";
import { btn, Centered } from "./ui";

/** Shows sign-in / family setup until the user has a family, then the page. */
export function AppGate({ children }: { children: React.ReactNode }) {
  const { status, error, refresh, role } = useFamily();

  switch (status) {
    case "loading":
      return (
        <Centered>
          <div className="animate-pulse text-5xl">🏡</div>
        </Centered>
      );
    case "not-configured":
      return (
        <Centered>
          <div className="max-w-md space-y-3 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
            <h1 className="text-xl font-bold">Almost ready</h1>
            <p className="text-slate-600">
              Paste your Supabase <b>publishable key</b> into the <code className="rounded bg-slate-100 px-1">.env.local</code> file
              in the project folder, then restart the app.
            </p>
          </div>
        </Centered>
      );
    case "signed-out":
      return <AuthScreen />;
    case "no-family":
      return <Onboarding />;
    case "error":
      return (
        <Centered>
          <div className="max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
            <h1 className="text-xl font-bold">Something went wrong</h1>
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
            <p className="text-sm text-slate-500">
              If this mentions a missing table or function, the database setup script (supabase/schema.sql) hasn’t been run yet.
            </p>
            <button className={btn.primary} onClick={() => refresh(true)}>
              Try again
            </button>
          </div>
        </Centered>
      );
    default:
      // Kids always get their own read-only screen, whatever page they open.
      return role === "child" ? <KidHome /> : <>{children}</>;
  }
}
