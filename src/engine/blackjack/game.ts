import type { Card } from "../cards";
import { createShoe, draw } from "../cards";
import { handValue } from "./rules";

export type Phase = "betting" | "playerTurn" | "dealerTurn" | "settled";
export type Result = "win" | "lose" | "push" | "blackjack" | null;

export interface BlackjackState {
  shoe: Card[];
  player: Card[];
  dealer: Card[];
  bet: number;
  balance: number;
  phase: Phase;
  result: Result;
  message: string;
}

export interface BlackjackConfig {
  startingBalance?: number;
  minBet?: number;
  decks?: number;
  dealerHitsSoft17?: boolean;
}

const DEFAULTS = { startingBalance: 1000, minBet: 10, decks: 6, dealerHitsSoft17: false };

export function createGame(config: BlackjackConfig = {}): BlackjackState {
  const cfg = { ...DEFAULTS, ...config };
  return {
    shoe: createShoe(cfg.decks),
    player: [],
    dealer: [],
    bet: 0,
    balance: cfg.startingBalance,
    phase: "betting",
    result: null,
    message: "Elige tu apuesta para empezar.",
  };
}

function ensureShoe(state: BlackjackState, decks: number): BlackjackState {
  if (state.shoe.length >= 15) return state;
  return { ...state, shoe: createShoe(decks), message: state.message + " (Baraja renovada)" };
}

export function placeBet(state: BlackjackState, amount: number, config: BlackjackConfig = {}): BlackjackState {
  const cfg = { ...DEFAULTS, ...config };
  if (state.phase !== "betting") throw new Error("No se puede apostar ahora");
  if (!Number.isFinite(amount) || amount < cfg.minBet) throw new Error(`Apuesta mínima: ${cfg.minBet}`);
  if (amount > state.balance) throw new Error("Saldo insuficiente");

  let next = ensureShoe(state, cfg.decks);
  const d1 = draw(next.shoe, 1);
  const d2 = draw(d1.remaining, 1);
  const d3 = draw(d2.remaining, 1);
  const d4 = draw(d3.remaining, 1);

  const player = [d1.drawn[0], d3.drawn[0]];
  const dealer = [d2.drawn[0], { ...d4.drawn[0], faceUp: false }];

  next = {
    ...next,
    shoe: d4.remaining,
    player,
    dealer,
    bet: amount,
    balance: state.balance - amount,
    phase: "playerTurn",
    result: null,
    message: "Tu turno: pide carta o plántate.",
  };

  const pVal = handValue(player);
  const dValVisible = handValue([dealer[0]]);
  // Natural blackjack check (dealer peek simplified: check both)
  const dealerActual = [dealer[0], { ...dealer[1], faceUp: true }];
  const dNatural = handValue(dealerActual).blackjack;
  if (pVal.blackjack || dNatural) {
    return settleNaturals({ ...next, dealer: dealerActual }, pVal.blackjack, dNatural);
  }
  // avoid unused warning
  void dValVisible;
  return next;
}

function settleNaturals(state: BlackjackState, playerBJ: boolean, dealerBJ: boolean): BlackjackState {
  if (playerBJ && dealerBJ) {
    return {
      ...state,
      phase: "settled",
      result: "push",
      balance: state.balance + state.bet,
      message: "Empate: ambos tenéis Blackjack.",
    };
  }
  if (playerBJ) {
    // 3:2 payout => return bet + 1.5*bet
    const payout = state.bet + Math.floor(state.bet * 1.5);
    return {
      ...state,
      phase: "settled",
      result: "blackjack",
      balance: state.balance + payout,
      message: "¡Blackjack! Cobras 3:2.",
    };
  }
  return {
    ...state,
    phase: "settled",
    result: "lose",
    message: "La banca tiene Blackjack. Pierdes la apuesta.",
  };
}

export function hit(state: BlackjackState): BlackjackState {
  if (state.phase !== "playerTurn") throw new Error("No puedes pedir carta ahora");
  const d = draw(state.shoe, 1);
  const player = [...state.player, d.drawn[0]];
  const pv = handValue(player);
  if (pv.bust) {
    return {
      ...state,
      shoe: d.remaining,
      player,
      phase: "settled",
      result: "lose",
      message: `Te pasas con ${pv.total}. Pierdes la apuesta.`,
    };
  }
  if (pv.total === 21) {
    // auto-stand on 21
    return stand({ ...state, shoe: d.remaining, player });
  }
  return { ...state, shoe: d.remaining, player, message: `Tienes ${pv.total}. ¿Pides o te plantas?` };
}

export function stand(state: BlackjackState, config: BlackjackConfig = {}): BlackjackState {
  if (state.phase !== "playerTurn") throw new Error("No puedes plantarte ahora");
  const cfg = { ...DEFAULTS, ...config };
  let dealer = state.dealer.map((c) => ({ ...c, faceUp: true }));
  let shoe = state.shoe;
  let dv = handValue(dealer);

  while (dv.total < 17 || (cfg.dealerHitsSoft17 && dv.total === 17 && dv.soft)) {
    const d = draw(shoe, 1);
    dealer = [...dealer, d.drawn[0]];
    shoe = d.remaining;
    dv = handValue(dealer);
  }

  const pv = handValue(state.player);
  let result: Result;
  let balance = state.balance;
  let message: string;

  if (dv.bust) {
    result = "win";
    balance += state.bet * 2;
    message = `La banca se pasa con ${dv.total}. ¡Ganas!`;
  } else if (pv.total > dv.total) {
    result = "win";
    balance += state.bet * 2;
    message = `Ganas ${pv.total} contra ${dv.total}.`;
  } else if (pv.total < dv.total) {
    result = "lose";
    message = `La banca gana ${dv.total} contra ${pv.total}.`;
  } else {
    result = "push";
    balance += state.bet;
    message = `Empate a ${pv.total}. Recuperas tu apuesta.`;
  }

  return { ...state, shoe, dealer, phase: "settled", result, balance, message };
}

export function newRound(state: BlackjackState): BlackjackState {
  if (state.phase !== "settled") throw new Error("La ronda no ha terminado");
  return {
    ...state,
    player: [],
    dealer: [],
    bet: 0,
    phase: "betting",
    result: null,
    message: state.balance > 0 ? "Elige tu apuesta para la siguiente mano." : "Sin saldo. Recarga para seguir jugando.",
  };
}

export function resetBalance(state: BlackjackState, amount = DEFAULTS.startingBalance): BlackjackState {
  return {
    ...createGame({ startingBalance: amount, decks: DEFAULTS.decks }),
    message: "Saldo recargado. ¡A jugar!",
  };
}
