"use server";

import { revalidatePath } from "next/cache";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import {
  getCurrentPlayer,
  setPlayerCookie,
  clearPlayerCookie,
  START_BALANCE,
} from "@/lib/player";

function cleanUsername(input: string) {
  return input.trim().toLowerCase();
}

function validUsername(name: string) {
  return /^[a-z0-9_]{3,20}$/.test(name);
}

export async function registerAccount(usernameRaw: string, password: string) {
  const username = cleanUsername(usernameRaw);
  if (!validUsername(username)) {
    throw new Error("El usuario debe tener 3-20 caracteres (letras, números o _).");
  }
  if (!password || password.length < 4) {
    throw new Error("La contraseña debe tener al menos 4 caracteres.");
  }

  const existing = await prisma.player.findUnique({ where: { username } });
  if (existing) throw new Error("Ese nombre de usuario ya existe.");

  const passwordHash = await bcrypt.hash(password, 10);
  const player = await prisma.$transaction(async (tx) => {
    const created = await tx.player.create({
      data: {
        username,
        name: username,
        passwordHash,
        balance: START_BALANCE,
      },
    });
    await tx.transaction.create({
      data: {
        playerId: created.id,
        type: "bonus",
        amount: START_BALANCE,
        balanceAfter: START_BALANCE,
        note: "Saldo inicial",
      },
    });
    return created;
  });

  await setPlayerCookie(player.id);
  revalidatePath("/");
  revalidatePath("/blackjack");
  return { id: player.id, username: player.username, balance: player.balance };
}

export async function loginAccount(usernameRaw: string, password: string) {
  const username = cleanUsername(usernameRaw);
  if (!username || !password) throw new Error("Introduce usuario y contraseña.");

  const player = await prisma.player.findUnique({ where: { username } });
  if (!player || !player.passwordHash) throw new Error("Usuario o contraseña incorrectos.");

  const ok = await bcrypt.compare(password, player.passwordHash);
  if (!ok) throw new Error("Usuario o contraseña incorrectos.");

  await setPlayerCookie(player.id);
  revalidatePath("/");
  revalidatePath("/blackjack");
  return { id: player.id, username: player.username, balance: player.balance };
}

export async function logoutAccount() {
  await clearPlayerCookie();
  revalidatePath("/");
  revalidatePath("/blackjack");
}

export async function getSessionPlayer() {
  const player = await getCurrentPlayer();
  if (!player) return null;
  return {
    id: player.id,
    username: player.username,
    balance: player.balance,
  };
}
