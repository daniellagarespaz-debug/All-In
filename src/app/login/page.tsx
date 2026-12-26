import { redirect } from "next/navigation";
import { getCurrentPlayer } from "@/lib/player";
import { AuthForm } from "@/components/AuthForm";

export const instant = false;

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const player = await getCurrentPlayer();
  if (player) redirect(next?.startsWith("/") && !next.startsWith("//") ? next : "/blackjack");

  return <AuthForm mode="login" next={next} />;
}
