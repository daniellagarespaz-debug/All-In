import { cookies } from "next/headers";
import { prisma } from "./prisma";

export const PLAYER_COOKIE = "allin_player_id";
export const START_BALANCE = 1000;

export async function getOrCreatePlayer() {
  const cookieStore = await cookies();
  const existingId = cookieStore.get(PLAYER_COOKIE)?.value;

  if (existingId) {
    const player = await prisma.player.findUnique({ where: { id: existingId } });
    if (player) return { player, created: false };
  }

  const player = await prisma.player.create({
    data: { name: "Jugador", balance: START_BALANCE },
  });

  // seed initial balance transaction
  await prisma.transaction.create({
    data: {
      playerId: player.id,
      type: "bonus",
      amount: START_BALANCE,
      balanceAfter: START_BALANCE,
      note: "Saldo inicial",
    },
  });

  cookieStore.set(PLAYER_COOKIE, player.id, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });

  return { player, created: true };
}

export async function getPlayerByCookie() {
  const cookieStore = await cookies();
  const id = cookieStore.get(PLAYER_COOKIE)?.value;
  if (!id) return null;
  return prisma.player.findUnique({ where: { id } });
}
