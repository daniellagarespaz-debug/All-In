"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getOrCreatePlayer, START_BALANCE } from "@/lib/player";
import {
  createGame,
  placeBet,
  hit as engineHit,
  stand as engineStand,
  type BlackjackState,
} from "@/engine/blackjack/game";

export type PublicGameState = {
  playerCards: BlackjackState["player"];
  dealerCards: BlackjackState["dealer"];
  bet: number;
  balance: number;
  phase: BlackjackState["phase"];
  result: BlackjackState["result"];
  message: string;
  sessionId: string | null;
};

function toPublic(state: BlackjackState, balance: number, sessionId: string | null): PublicGameState {
  return {
    playerCards: state.player,
    dealerCards: state.dealer,
    bet: state.bet,
    balance,
    phase: state.phase,
    result: state.result,
    message: state.message,
    sessionId,
  };
}

function parseState(raw: string): BlackjackState {
  return JSON.parse(raw) as BlackjackState;
}

export async function getMe(): Promise<{ balance: number; playerId: string }> {
  const { player } = await getOrCreatePlayer();
  return { balance: player.balance, playerId: player.id };
}

export async function recharge(): Promise<{ balance: number }> {
  const { player } = await getOrCreatePlayer();
  const oldBalance = player.balance;
  const updated = await prisma.player.update({
    where: { id: player.id },
    data: { balance: START_BALANCE },
  });
  await prisma.transaction.create({
    data: {
      playerId: player.id,
      type: "recharge",
      amount: START_BALANCE - oldBalance,
      balanceAfter: START_BALANCE,
      note: "Recarga manual",
    },
  });
  await prisma.gameSession.updateMany({
    where: { playerId: player.id, status: "active" },
    data: { status: "abandoned" },
  });
  revalidatePath("/blackjack");
  return { balance: updated.balance };
}

export async function startHand(bet: number): Promise<PublicGameState> {
  const { player } = await getOrCreatePlayer();
  if (!Number.isFinite(bet) || bet <= 0) throw new Error("Apuesta no válida");
  if (bet > player.balance) throw new Error("Saldo insuficiente");

  await prisma.gameSession.updateMany({
    where: { playerId: player.id, game: "blackjack", status: "active" },
    data: { status: "abandoned" },
  });

  const base = createGame({ startingBalance: player.balance });
  const game = placeBet({ ...base, balance: player.balance }, bet);
  const balanceAfterBet = player.balance - bet;

  const session = await prisma.$transaction(async (tx) => {
    await tx.player.update({
      where: { id: player.id },
      data: { balance: balanceAfterBet },
    });
    await tx.transaction.create({
      data: {
        playerId: player.id,
        type: "bet",
        amount: -bet,
        balanceAfter: balanceAfterBet,
        note: "Apuesta blackjack",
      },
    });
    const s = await tx.gameSession.create({
      data: {
        playerId: player.id,
        game: "blackjack",
        bet,
        result: game.result,
        payout: 0,
        state: JSON.stringify(game),
        status: game.phase === "settled" ? "settled" : "active",
      },
    });

    if (game.phase === "settled") {
      const payout = game.balance - balanceAfterBet; // amount returned to player
      if (payout !== 0) {
        await tx.player.update({ where: { id: player.id }, data: { balance: game.balance } });
        await tx.transaction.create({
          data: {
            playerId: player.id,
            type: "payout",
            amount: payout,
            balanceAfter: game.balance,
            note: game.result === "blackjack" ? "Blackjack (3:2)" : game.result === "push" ? "Empate (devolución)" : "Resultado",
          },
        });
      }
      const net = game.balance - player.balance;
      await tx.gameSession.update({
        where: { id: s.id },
        data: { payout: net, result: game.result, status: "settled", state: JSON.stringify(game) },
      });
    }

    return s;
  });

  const freshPlayer = await prisma.player.findUniqueOrThrow({ where: { id: player.id } });
  return toPublic(game, freshPlayer.balance, session.id);
}

export async function hitHand(sessionId: string): Promise<PublicGameState> {
  const { player } = await getOrCreatePlayer();
  const session = await prisma.gameSession.findUnique({ where: { id: sessionId } });
  if (!session || session.playerId !== player.id) throw new Error("Sesión no encontrada");
  if (session.status !== "active") throw new Error("La mano ya terminó");

  const state = parseState(session.state);
  const next = engineHit(state);
  return persistStep(player.id, player.balance, sessionId, next);
}

export async function standHand(sessionId: string): Promise<PublicGameState> {
  const { player } = await getOrCreatePlayer();
  const session = await prisma.gameSession.findUnique({ where: { id: sessionId } });
  if (!session || session.playerId !== player.id) throw new Error("Sesión no encontrada");
  if (session.status !== "active") throw new Error("La mano ya terminó");

  const state = parseState(session.state);
  const next = engineStand(state);
  return persistStep(player.id, player.balance, sessionId, next);
}

async function persistStep(playerId: string, balanceBefore: number, sessionId: string, next: BlackjackState): Promise<PublicGameState> {
  if (next.phase === "settled") {
    const payout = next.balance - balanceBefore; // amount to credit back (0 on lose)
    await prisma.$transaction(async (tx) => {
      if (payout !== 0) {
        const newBalance = balanceBefore + payout;
        await tx.player.update({ where: { id: playerId }, data: { balance: newBalance } });
        await tx.transaction.create({
          data: {
            playerId,
            type: "payout",
            amount: payout,
            balanceAfter: newBalance,
            note:
              next.result === "blackjack" ? "Blackjack (3:2)" :
              next.result === "win" ? "Ganancia" :
              next.result === "push" ? "Empate (devolución)" : "Resultado",
          },
        });
      }
      await tx.gameSession.update({
        where: { id: sessionId },
        data: {
          state: JSON.stringify(next),
          status: "settled",
          result: next.result,
          payout: payout - next.bet,
        },
      });
    });
    const fresh = await prisma.player.findUniqueOrThrow({ where: { id: playerId } });
    return toPublic(next, fresh.balance, sessionId);
  }

  await prisma.gameSession.update({
    where: { id: sessionId },
    data: { state: JSON.stringify(next) },
  });
  return toPublic(next, balanceBefore, sessionId);
}

export async function getActiveHand(): Promise<PublicGameState | null> {
  const { player } = await getOrCreatePlayer();
  const session = await prisma.gameSession.findFirst({
    where: { playerId: player.id, game: "blackjack", status: "active" },
    orderBy: { createdAt: "desc" },
  });
  if (!session) return null;
  const state = parseState(session.state);
  return toPublic(state, player.balance, session.id);
}

export async function getHistory(limit = 10) {
  const { player } = await getOrCreatePlayer();
  const sessions = await prisma.gameSession.findMany({
    where: { playerId: player.id, game: "blackjack", status: "settled" },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, bet: true, result: true, payout: true, createdAt: true },
  });
  return sessions.map((s) => ({
    ...s,
    createdAt: s.createdAt.toISOString(),
  }));
}
