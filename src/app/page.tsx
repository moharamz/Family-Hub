import { AppGate } from "@/components/AppGate";
import { HomePage } from "@/components/HomePage";

export default function Home() {
  return (
    <AppGate>
      <HomePage />
    </AppGate>
  );
}
