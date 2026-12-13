import { AppGate } from "@/components/AppGate";
import { Lists } from "@/components/Lists";

export default function ListsPage() {
  return (
    <AppGate>
      <Lists />
    </AppGate>
  );
}
