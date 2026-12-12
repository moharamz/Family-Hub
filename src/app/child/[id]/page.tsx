import { Suspense } from "react";
import { AppGate } from "@/components/AppGate";
import { ChildDetail } from "@/components/ChildDetail";

export default function ChildPage() {
  return (
    <AppGate>
      <Suspense fallback={null}>
        <ChildDetail />
      </Suspense>
    </AppGate>
  );
}
