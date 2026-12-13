"use client";

import { useState } from "react";
import type { Child } from "@/lib/types";
import { MoneyForm, ScheduleForm } from "./forms";
import { Modal } from "./ui";

type Action = "topup" | "withdrawal" | "schedule";

const TITLES: Record<Action, (name: string) => string> = {
  topup: (n) => `Top up ${n}`,
  withdrawal: (n) => `Withdraw from ${n}’s money`,
  schedule: (n) => `Schedule pocket money for ${n}`,
};

/** The three action buttons, plus the pop-up form they open. */
export function ChildActions({ child, variant = "light" }: { child: Child; variant?: "light" | "solid" }) {
  const [action, setAction] = useState<Action | null>(null);
  const close = () => setAction(null);

  const base =
    variant === "light"
      ? "bg-white/20 text-white hover:bg-white/30 backdrop-blur"
      : "bg-white text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50";

  const buttons: { key: Action; label: string; icon: string }[] = [
    { key: "topup", label: "Top up", icon: "＋" },
    { key: "withdrawal", label: "Withdraw", icon: "−" },
    { key: "schedule", label: "Schedule", icon: "↻" },
  ];

  return (
    <>
      <div className="grid grid-cols-3 gap-2">
        {buttons.map((b) => (
          <button
            key={b.key}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setAction(b.key);
            }}
            className={`flex flex-col items-center gap-0.5 rounded-xl py-2 text-xs font-semibold transition active:scale-95 ${base}`}
          >
            <span className="text-lg leading-none">{b.icon}</span>
            {b.label}
          </button>
        ))}
      </div>

      <Modal open={action !== null} title={action ? TITLES[action](child.name) : ""} onClose={close}>
        {action === "schedule" ? (
          <ScheduleForm child={child} onDone={close} />
        ) : action ? (
          <MoneyForm key={action} child={child} kind={action} onDone={close} />
        ) : null}
      </Modal>
    </>
  );
}
