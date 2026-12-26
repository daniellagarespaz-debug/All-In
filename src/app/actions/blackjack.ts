"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import {
  requirePlayer,
  MIN_BET,
  RESCUE_BALANCE,
  RESCUE_COOLDOWN_MS,
  rescueAvailability,
} from "@/lib/player";
import {
  createGame,
  placeBet,
  hit as engineHit,
  stand as engineStand,
  doubleDown as engineDoubleDown,
  split as engineSplit,
  surrender as engineSurrender,
  resolveInsurance as engineResolveInsurance,
  canDouble,
  canSplit,
  canSurrender,
  netPayout,
  type BlackjackState,
  type Hand,
  type Phase,
  type Result,
} from "@/engine/blackjack/game";
import type { Card } from "@/engine/cards";

export type PublicHand = Hand;

export type PublicGameState = {
  hands: PublicHand[];
  activeHand: number;
  dealerCards: Card[];
  bet: number;
  balance: number;
  phase: Phase;
  result: Result | null;
  message: string;
  sessionId: string | null;
  canDouble: boolean;
  canSplit: boolean;
  canSurrender: boolean;
  insurancePending: boolean;
  insuranceBet: number;
  netPayout: number;
};

export type HistoryItem = {
  id: string;
  bet: number;
  result: string | null;
  payout: number;
  createdAt: string;
};

export type TransactionItem = {
  id: string;
  type: string;
  amount: number;
  balanceAfter: number;
  note: string | null;
  createdAt: string;
};

function toPublic(state: BlackjackState, sessionId: string | null): PublicGameState {
  return {
    hands: state.hands,
    activeHand: state.activeHand,
    dealerCards: state.dealer,
    bet: state.bet,
    balance: state.balance,
    phase: state.phase,
    result: state.result,
    message: state.message,
    sessionId,
    canDouble: canDouble(state),
    canSplit: canSplit(state),
    canSurrender: canSurrender(state),
    insurancePending: state.insurancePending,
    insuranceBet: state.insuranceBet,
    netPayout: netPayout(state),
  };
}

function parseState(raw: string): BlackjackState {
  return JSON.parse(raw) as BlackjackState;
}

export async function getMe(): Promise<{
  balance: number;
  username: string;
  canRescue: boolean;
  rescueAvailableAt: string | null;
}> {
  const player = await requirePlayer();
  const { canRescue, availableAt } = rescueAvailability(player);
  return {
    balance: player.balance,
    username: player.username!,
    canRescue,
    rescueAvailableAt: availableAt,
  };
}

/** Small rescue only when the player cannot make the minimum bet, at most once every 24h. */
export async function requestRescue(): Promise<{
  balance: number;
  amount: number;
  rescueAvailableAt: string | null;
}> {
  const player = await requirePlayer();
  const { canRescue, availableAt } = rescueAvailability(player);
  if (player.balance >= MIN_BET) {
    throw new Error("El rescate solo está disponible si tienes menos de 10 fichas.");
  }
  if (!canRescue) {
    throw new Error("Ya usaste el rescate. Vuelve a intentarlo pasadas 24 horas.");
  }

  const amount = RESCUE_BALANCE - player.balance;
  const updated = await prisma.$transaction(async (tx) => {
    await tx.gameSession.updateMany({
      where: { playerId: player.id, status: "active" },
      data: { status: "abandoned" },
    });
    const p = await tx.player.update({
      where: { id: player.id },
      data: { balance: RESCUE_BALANCE, lastRescueAt: new Date() },
    });
    await tx.transaction.create({
      data: {
        playerId: player.id,
        type: "recharge",
        amount,
        balanceAfter: RESCUE_BALANCE,
        note: "Rescate de fichas",
      },
    });
    return p;
  });

  revalidatePath("/");
  revalidatePath("/blackjack");
  return {
    balance: updated.balance,
    amount,
    rescueAvailableAt: availableAt ?? new Date(Date.now() + RESCUE_COOLDOWN_MS).toISOString(),
  };
}

export async function startHand(bet: number): Promise<PublicGameState> {
  const player = await requirePlayer();
  if (!Number.isFinite(bet) || bet < MIN_BET) throw new Error(`Apuesta mínima: ${MIN_BET}`);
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
        bet: game.bet,
        result: game.result,
        payout: 0,
        state: JSON.stringify(game),
        status: game.phase === "settled" ? "settled" : "active",
      },
    });

    if (game.phase === "settled") {
      const credit = game.balance - balanceAfterBet;
      if (credit !== 0) {
        await tx.player.update({ where: { id: player.id }, data: { balance: game.balance } });
        await tx.transaction.create({
          data: {
            playerId: player.id,
            type: "payout",
            amount: credit,
            balanceAfter: game.balance,
            note: noteForResult(game),
          },
        });
      }
      await tx.gameSession.update({
        where: { id: s.id },
        data: {
          payout: netPayout(game),
          result: game.result,
          state: JSON.stringify(game),
        },
      });
    }
    return s;
  });

  revalidatePath("/");
  revalidatePath("/blackjack");
  return toPublic(game, session.id);
}

/** Applies an engine action and persists every chip movement in one transaction. */
async function applyAction(
  sessionId: string,
  run: (state: BlackjackState) => BlackjackState,
  debitNote: string,
): Promise<PublicGameState> {
  const player = await requirePlayer();
  const session = await prisma.gameSession.findUnique({ where: { id: sessionId } });
  if (!session || session.playerId !== player.id) throw new Error("Sesión no encontrada");
  if (session.status !== "active") throw new Error("La mano ya terminó");

  const before = { ...parseState(session.state), balance: player.balance };
  const next = run(before);
  const delta = next.balance - player.balance;

  await prisma.$transaction(async (tx) => {
    if (delta !== 0) {
      await tx.player.update({
        where: { id: player.id },
        data: { balance: next.balance },
      });
      await tx.transaction.create({
        data: {
          playerId: player.id,
          type: delta < 0 ? "bet" : "payout",
          amount: delta,
          balanceAfter: next.balance,
          note: delta < 0 ? debitNote : next.phase === "settled" ? noteForResult(next) : "Devolución",
        },
      });
    }
    await tx.gameSession.update({
      where: { id: sessionId },
      data: {
        state: JSON.stringify(next),
        bet: next.bet,
        status: next.phase === "settled" ? "settled" : "active",
        result: next.result,
        payout: next.phase === "settled" ? netPayout(next) : 0,
      },
    });
  });

  revalidatePath("/");
  revalidatePath("/blackjack");
  return toPublic(next, sessionId);
}

function noteForResult(state: BlackjackState): string {
  if (state.result === "blackjack") return "Blackjack (3:2)";
  if (state.result === "surrender") return "Rendición (devolución)";
  if (state.result === "push") return "Empate (devolución)";
  if (state.result === "win") return "Ganancia blackjack";
  if (state.insuranceBet > 0) return "Resultado blackjack + seguro";
  return "Resultado blackjack";
}

export async function hitHand(sessionId: string): Promise<PublicGameState> {
  return applyAction(sessionId, (state) => engineHit(state), "Apuesta adicional");
}

export async function standHand(sessionId: string): Promise<PublicGameState> {
  return applyAction(sessionId, (state) => engineStand(state), "Apuesta adicional");
}

export async function doubleHand(sessionId: string): Promise<PublicGameState> {
  return applyAction(sessionId, (state) => engineDoubleDown(state), "Doblar apuesta (blackjack)");
}

export async function splitHand(sessionId: string): Promise<PublicGameState> {
  return applyAction(sessionId, (state) => engineSplit(state), "Dividir mano (blackjack)");
}

export async function surrenderHand(sessionId: string): Promise<PublicGameState> {
  return applyAction(sessionId, (state) => engineSurrender(state), "Rendirse");
}

export async function insuranceHand(sessionId: string, take: boolean): Promise<PublicGameState> {
  return applyAction(
    sessionId,
    (state) => engineResolveInsurance(state, take),
    "Seguro (blackjack)",
  );
}

export async function getActiveHand(): Promise<PublicGameState | null> {
  const player = await requirePlayer();
  const session = await prisma.gameSession.findFirst({
    where: { playerId: player.id, game: "blackjack", status: "active" },
    orderBy: { createdAt: "desc" },
  });
  if (!session) return null;
  const state = { ...parseState(session.state), balance: player.balance };
  return toPublic(state, session.id);
}

export async function getHistory(limit = 10): Promise<HistoryItem[]> {
  const player = await requirePlayer();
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

export async function getTransactions(limit = 10): Promise<TransactionItem[]> {
  const player = await requirePlayer();
  const txs = await prisma.transaction.findMany({
    where: { playerId: player.id },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { id: true, type: true, amount: true, balanceAfter: true, note: true, createdAt: true },
  });
  return txs.map((t) => ({ ...t, createdAt: t.createdAt.toISOString() }));
}
