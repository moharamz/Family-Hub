"use client";

import { ParentHeader } from "./Dashboard";
import { Wall } from "./Wall";

/** The parents' home: the family wall. */
export function HomePage() {
  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-16 pt-6">
      <ParentHeader active="home" />
      <Wall />
    </main>
  );
}
