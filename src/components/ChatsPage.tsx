"use client";

import { Chats } from "./Chats";
import { ParentHeader } from "./Dashboard";

/** The parents' chats page. */
export function ChatsPage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6">
      <ParentHeader active="chats" />
      <Chats />
    </main>
  );
}
