import { AppGate } from "@/components/AppGate";
import { Dashboard } from "@/components/Dashboard";

export default function Home() {
  return (
    <AppGate>
      <Dashboard />
    </AppGate>
  );
}
