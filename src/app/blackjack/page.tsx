import { redirect } from "next/navigation";
import { getCurrentPlayer, rescueAvailability } from "@/lib/player";
import { BlackjackTable } from "@/features/blackjack/BlackjackTable";

export const instant = false;

export default async function BlackjackPage() {
  const player = await getCurrentPlayer();
  if (!player) redirect("/login?next=/blackjack");

  const { canRescue, availableAt } = rescueAvailability(player);
  return (
    <BlackjackTable
      username={player.username!}
      initialBalance={player.balance}
      initialCanRescue={canRescue}
      initialRescueAvailableAt={availableAt}
    />
  );
}
