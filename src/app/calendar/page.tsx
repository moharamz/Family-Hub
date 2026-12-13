import { AppGate } from "@/components/AppGate";
import { Calendar } from "@/components/Calendar";

export default function CalendarPage() {
  return (
    <AppGate>
      <Calendar />
    </AppGate>
  );
}
