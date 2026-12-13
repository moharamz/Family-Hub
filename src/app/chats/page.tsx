import { AppGate } from "@/components/AppGate";
import { ChatsPage } from "@/components/ChatsPage";

export default function Page() {
  return (
    <AppGate>
      <ChatsPage />
    </AppGate>
  );
}
