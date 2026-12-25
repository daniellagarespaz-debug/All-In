import { cookies } from "next/headers";
import { prisma } from "./prisma";

export const PLAYER_COOKIE = "allin_player_id";
export const START_BALANCE = 1000;
export const RESCUE_BALANCE = 100;

export async function getOrCreatePlayer() {
  const cookieStore = await cookies();
  const existingId = cookieStore.get(PLAYER_COOKIE)?.value;

  if (existingId) {
    const player = await prisma.player.findUnique({ where: { id: existingId } });
    if (player) return { player, created: false };
  }

  const player = await prisma.player.create({
    data: { name: "Invitado", balance: START_BALANCE },
  });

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

export async function setPlayerCookie(playerId: string) {
  const cookieStore = await cookies();
  cookieStore.set(PLAYER_COOKIE, playerId, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
}

export async function clearPlayerCookie() {
  const cookieStore = await cookies();
  cookieStore.delete(PLAYER_COOKIE);
}
