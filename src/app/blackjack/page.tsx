import { redirect } from "next/navigation";
import { getCurrentPlayer } from "@/lib/player";
import { BlackjackTable } from "@/features/blackjack/BlackjackTable";

export const instant = false;

export default async function BlackjackPage() {
  const player = await getCurrentPlayer();
  if (!player) redirect("/login?next=/blackjack");

  return <BlackjackTable username={player.username!} initialBalance={player.balance} />;
}
