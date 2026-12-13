import { AppGate } from "@/components/AppGate";
import { Dashboard } from "@/components/Dashboard";

export default function MoneyPage() {
  return (
    <AppGate>
      <Dashboard />
    </AppGate>
  );
}
