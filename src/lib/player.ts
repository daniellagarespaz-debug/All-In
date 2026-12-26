import { cookies } from "next/headers";
import { prisma } from "./prisma";
import type { Player } from "@prisma/client";

export const PLAYER_COOKIE = "allin_player_id";
export const START_BALANCE = 1000;
export const MIN_BET = 10;
export const RESCUE_BALANCE = 50;
export const RESCUE_COOLDOWN_MS = 24 * 60 * 60 * 1000;

/** Returns the authenticated player, or null if there is no valid session. */
export async function getCurrentPlayer(): Promise<Player | null> {
  const cookieStore = await cookies();
  const id = cookieStore.get(PLAYER_COOKIE)?.value;
  if (!id) return null;

  const player = await prisma.player.findUnique({ where: { id } });
  if (!player || !player.username || !player.passwordHash) return null;
  return player;
}

/** Use inside server actions that require an authenticated account. */
export async function requirePlayer(): Promise<Player> {
  const player = await getCurrentPlayer();
  if (!player) throw new Error("Inicia sesión para jugar.");
  return player;
}

export function rescueAvailability(player: Player): {
  canRescue: boolean;
  availableAt: string | null;
} {
  if (player.balance >= MIN_BET) return { canRescue: false, availableAt: null };
  if (!player.lastRescueAt) return { canRescue: true, availableAt: null };
  const readyAt = player.lastRescueAt.getTime() + RESCUE_COOLDOWN_MS;
  if (Date.now() >= readyAt) return { canRescue: true, availableAt: null };
  return { canRescue: false, availableAt: new Date(readyAt).toISOString() };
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
