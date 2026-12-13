"use client";

import { useEffect, useState } from "react";
import { pushState, turnOffPush, turnOnPush, type PushState } from "@/lib/push";
import { btn, errorMessage, Modal } from "./ui";

/** 🔔 button: switch phone alerts for the family wall on or off on this device. */
export function PushToggle() {
  const [state, setState] = useState<PushState | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    pushState().then(setState).catch(() => setState("unsupported"));
  }, []);

  if (state === null || state === "unsupported") return null;

  async function change(on: boolean) {
    setBusy(true);
    setError(null);
    try {
      setState(on ? await turnOnPush() : await turnOffPush());
    } catch (e) {
      setError(errorMessage(e));
    }
    setBusy(false);
  }

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className={`${btn.ghost} text-lg`}
        aria-label={state === "on" ? "Alerts are on" : "Alerts are off"}
        title="Phone alerts"
      >
        {state === "on" ? "🔔" : "🔕"}
      </button>
      <Modal open={open} title="Phone alerts" onClose={() => setOpen(false)}>
        <div className="space-y-4 text-sm text-slate-600">
          <p>Get an alert on this device when someone posts on the wall, comments on a post you’re part of, or there’s a family win.</p>
          {state === "needs-install" && (
            <p className="rounded-xl bg-amber-50 p-3 text-amber-800">
              On iPhone, alerts only work in the home-screen app. In Safari tap <b>Share</b> → <b>Add to Home Screen</b>, then open FamOps from
              there and come back here.
            </p>
          )}
          {state === "blocked" && (
            <p className="rounded-xl bg-amber-50 p-3 text-amber-800">
              Alerts are blocked for FamOps on this device. Allow them in your phone’s Settings → Notifications → FamOps (or your browser’s
              site settings), then try again.
            </p>
          )}
          {state === "on" && <p className="rounded-xl bg-emerald-50 p-3 text-emerald-800">✅ Alerts are on for this device.</p>}
          {error && <p className="rounded-xl bg-rose-50 p-3 text-rose-700">{error}</p>}
          {state === "on" ? (
            <button onClick={() => change(false)} disabled={busy} className={`${btn.secondary} w-full`}>
              Turn alerts off
            </button>
          ) : (
            state !== "needs-install" && (
              <button onClick={() => change(true)} disabled={busy} className={`${btn.primary} w-full`}>
                {busy ? "Turning on…" : "🔔 Turn alerts on"}
              </button>
            )
          )}
        </div>
      </Modal>
    </>
  );
}
