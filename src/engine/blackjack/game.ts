import type { Card } from "../cards";
import { createShoe, draw } from "../cards";
import { handValue } from "./rules";

export type Phase = "betting" | "insurance" | "playerTurn" | "settled";
export type Result = "win" | "lose" | "push" | "blackjack" | "surrender" | null;

export interface Hand {
  cards: Card[];
  bet: number;
  result: Result | null;
  doubled: boolean;
  fromSplit: boolean;
  stood: boolean;
}

export interface BlackjackState {
  shoe: Card[];
  hands: Hand[];
  activeHand: number;
  dealer: Card[];
  bet: number;
  balance: number;
  roundStartBalance: number;
  totalWagered: number;
  phase: Phase;
  result: Result | null;
  message: string;
  insuranceBet: number;
  insurancePending: boolean;
  /** Convenience alias of the active hand's cards. */
  player: Card[];
}

export interface BlackjackConfig {
  startingBalance?: number;
  minBet?: number;
  maxBet?: number;
  decks?: number;
  dealerHitsSoft17?: boolean;
  maxHands?: number;
  allowSurrender?: boolean;
  allowInsurance?: boolean;
  blackjackPayout?: number;
}

export const DEFAULT_CONFIG = {
  startingBalance: 1000,
  minBet: 10,
  maxBet: Number.MAX_SAFE_INTEGER,
  decks: 6,
  dealerHitsSoft17: false,
  maxHands: 4,
  allowSurrender: true,
  allowInsurance: true,
  blackjackPayout: 1.5,
} as const;

function cfgOf(config: BlackjackConfig = {}) {
  return { ...DEFAULT_CONFIG, ...config };
}

function makeHand(cards: Card[], bet: number, extra: Partial<Hand> = {}): Hand {
  return {
    cards,
    bet,
    result: null,
    doubled: false,
    fromSplit: false,
    stood: false,
    ...extra,
  };
}

/** Keeps legacy single-hand fields in sync with the multi-hand state. */
function sync(state: BlackjackState): BlackjackState {
  const active = state.hands[state.activeHand];
  return {
    ...state,
    player: active ? active.cards : [],
    bet: state.hands.reduce((sum, h) => sum + h.bet, 0),
  };
}

function ensureShoe(state: BlackjackState, config: BlackjackConfig): { state: BlackjackState; note: string } {
  if (state.shoe.length >= 15) return { state, note: "" };
  return {
    state: { ...state, shoe: createShoe(cfgOf(config).decks) },
    note: " (Baraja renovada)",
  };
}

/** Draws cards, reshuffling automatically if the shoe runs short. */
function takeCards(
  shoe: Card[],
  count: number,
  config: BlackjackConfig,
): { cards: Card[]; shoe: Card[]; reshuffled: boolean } {
  if (shoe.length >= count) {
    return { cards: shoe.slice(0, count), shoe: shoe.slice(count), reshuffled: false };
  }
  const fresh = createShoe(cfgOf(config).decks);
  const { drawn, remaining } = draw(fresh, count);
  return { cards: drawn, shoe: remaining, reshuffled: true };
}

function cardValue(rank: Card["rank"]): number {
  if (rank === "A") return 11;
  if (rank === "K" || rank === "Q" || rank === "J") return 10;
  return Number(rank);
}

function isNatural(hand: Hand): boolean {
  return hand.cards.length === 2 && !hand.fromSplit && handValue(hand.cards).blackjack;
}

/** Net chips won or lost across the whole round. */
export function netPayout(state: BlackjackState): number {
  return state.balance - state.roundStartBalance;
}

export function createGame(config: BlackjackConfig = {}): BlackjackState {
  const cfg = cfgOf(config);
  return sync({
    shoe: createShoe(cfg.decks),
    hands: [],
    activeHand: 0,
    dealer: [],
    bet: 0,
    balance: cfg.startingBalance,
    roundStartBalance: cfg.startingBalance,
    totalWagered: 0,
    phase: "betting",
    result: null,
    message: "Elige tu apuesta para empezar.",
    insuranceBet: 0,
    insurancePending: false,
    player: [],
  });
}

export function placeBet(state: BlackjackState, amount: number, config: BlackjackConfig = {}): BlackjackState {
  const cfg = cfgOf(config);
  if (state.phase !== "betting") throw new Error("No se puede apostar ahora");
  if (!Number.isFinite(amount) || amount < cfg.minBet) throw new Error(`Apuesta mínima: ${cfg.minBet}`);
  if (amount > cfg.maxBet) throw new Error(`Apuesta máxima: ${cfg.maxBet}`);
  if (amount > state.balance) throw new Error("Saldo insuficiente");

  const { state: ready, note } = ensureShoe(state, config);
  const d1 = draw(ready.shoe, 1);
  const d2 = draw(d1.remaining, 1);
  const d3 = draw(d2.remaining, 1);
  const d4 = draw(d3.remaining, 1);

  const hand = makeHand([d1.drawn[0], d3.drawn[0]], amount);
  const dealer: Card[] = [d2.drawn[0], { ...d4.drawn[0], faceUp: false }];
  const balance = ready.balance - amount;
  const insurancePending = cfg.allowInsurance && dealer[0].rank === "A";

  const dealt: BlackjackState = {
    ...ready,
    shoe: d4.remaining,
    hands: [hand],
    activeHand: 0,
    dealer,
    balance,
    roundStartBalance: ready.balance,
    totalWagered: amount,
    phase: insurancePending ? "insurance" : "playerTurn",
    result: null,
    insuranceBet: 0,
    insurancePending,
    message: insurancePending
      ? `La banca muestra un As${note}. ¿Quieres asegurarte?`
      : `Tu turno: pide, plántate, dobla o divídelas${note}.`,
    player: hand.cards,
  };

  if (insurancePending) return sync(dealt);
  return checkNaturals(dealt, config);
}

function checkNaturals(state: BlackjackState, config: BlackjackConfig): BlackjackState {
  const cfg = cfgOf(config);
  const dealerUp = handValue([state.dealer[0]]);
  const hand = state.hands[0];
  const playerBJ = isNatural(hand);
  // Casino peek: only check dealer natural when the upcard is an Ace or a 10-value card.
  const dealerBJ = dealerUp.total === 11 || dealerUp.total === 10
    ? handValue(state.dealer.map((c) => ({ ...c, faceUp: true }))).blackjack
    : false;
  if (!playerBJ && !dealerBJ) return sync(state);
  const revealed = { ...state, dealer: state.dealer.map((c) => ({ ...c, faceUp: true })) };

  if (playerBJ && dealerBJ) {
    return sync({
      ...revealed,
      hands: [{ ...hand, result: "push", stood: true }],
      balance: state.balance + hand.bet,
      phase: "settled",
      result: "push",
      message: "Empate: ambos tenéis Blackjack.",
    });
  }
  if (playerBJ) {
    return sync({
      ...revealed,
      hands: [{ ...hand, result: "blackjack", stood: true }],
      balance: state.balance + hand.bet + Math.floor(hand.bet * cfg.blackjackPayout),
      phase: "settled",
      result: "blackjack",
      message: `¡Blackjack! Cobras ${cfg.blackjackPayout}:1.`,
    });
  }
  if (dealerBJ) {
    return sync({
      ...revealed,
      hands: [{ ...hand, result: "lose", stood: true }],
      phase: "settled",
      result: "lose",
      message: "La banca tiene Blackjack. Pierdes la apuesta.",
    });
  }
  return sync({ ...revealed, phase: "playerTurn" });
}

export function resolveInsurance(state: BlackjackState, take: boolean, config: BlackjackConfig = {}): BlackjackState {
  if (state.phase !== "insurance") throw new Error("No hay seguro pendiente");
  const cfg = cfgOf(config);
  const hand = state.hands[0];
  const insuranceBet = take ? Math.floor(hand.bet / 2) : 0;
  if (insuranceBet > state.balance) throw new Error("Saldo insuficiente para el seguro");
  // The dealer peeks only for natural blackjack; otherwise the hole card stays hidden until settlement.
  const dealerBJ = handValue(state.dealer.map((c) => ({ ...c, faceUp: true }))).blackjack;
  const dealer = dealerBJ ? state.dealer.map((c) => ({ ...c, faceUp: true })) : state.dealer;
  const playerBJ = isNatural(hand);
  let balance = state.balance - insuranceBet;
  const totalWagered = state.totalWagered + insuranceBet;
  let note = take ? `Seguro de ${insuranceBet} fichas: ` : "Sin seguro: ";

  if (dealerBJ) {
    if (take) {
      balance += insuranceBet * 3;
      note += "¡la banca tiene Blackjack y el seguro paga 2:1! ";
    } else {
      note += "la banca tiene Blackjack. ";
    }
    if (playerBJ) {
      return sync({
        ...state,
        dealer,
        hands: [{ ...hand, result: "push", stood: true }],
        balance: balance + hand.bet,
        totalWagered,
        phase: "settled",
        result: "push",
        insuranceBet,
        insurancePending: false,
        message: `${note}Empate: ambos tenéis Blackjack.`,
      });
    }
    return sync({
      ...state,
      dealer,
      hands: [{ ...hand, result: "lose", stood: true }],
      balance,
      totalWagered,
      phase: "settled",
      result: "lose",
      insuranceBet,
      insurancePending: false,
      message: `${note}Pierdes la apuesta principal.`,
    });
  }

  note += "la banca no tiene Blackjack";
  if (take) note += " y pierdes el seguro";

  if (playerBJ) {
    return sync({
      ...state,
      dealer,
      hands: [{ ...hand, result: "blackjack", stood: true }],
      balance: balance + hand.bet + Math.floor(hand.bet * cfg.blackjackPayout),
      totalWagered,
      phase: "settled",
      result: "blackjack",
      insuranceBet,
      insurancePending: false,
      message: `${note}. ¡Blackjack! Cobras ${cfg.blackjackPayout}:1.`,
    });
  }

  return sync({
    ...state,
    dealer,
    balance,
    totalWagered,
    phase: "playerTurn",
    insuranceBet,
    insurancePending: false,
    message: `${note}. Tu turno: pide, plántate, dobla o divídelas.`,
  });
}

export function canDouble(state: BlackjackState): boolean {
  const hand = state.hands[state.activeHand];
  return (
    state.phase === "playerTurn" &&
    !!hand &&
    hand.cards.length === 2 &&
    hand.result === null &&
    !hand.stood &&
    state.balance >= hand.bet
  );
}

export function doubleDown(state: BlackjackState, config: BlackjackConfig = {}): BlackjackState {
  if (!canDouble(state)) throw new Error("No puedes doblar ahora");
  const hand = state.hands[state.activeHand];
  const { cards: drawn, shoe } = takeCards(state.shoe, 1, config);
  const cards = [...hand.cards, drawn[0]];
  const bust = handValue(cards).bust;

  const hands = state.hands.map((h, i) =>
    i === state.activeHand
      ? makeHand(cards, h.bet * 2, { doubled: true, fromSplit: h.fromSplit, stood: !bust, result: bust ? "lose" : null })
      : h,
  );

  return advance(
    {
      ...state,
      shoe,
      hands,
      balance: state.balance - hand.bet,
      totalWagered: state.totalWagered + hand.bet,
      message: "Doblas la apuesta y recibes una carta.",
    },
    config,
  );
}

export function canSplit(state: BlackjackState, config: BlackjackConfig = {}): boolean {
  const cfg = cfgOf(config);
  const hand = state.hands[state.activeHand];
  if (state.phase !== "playerTurn" || !hand) return false;
  if (state.hands.length >= cfg.maxHands) return false;
  if (hand.cards.length !== 2 || hand.result !== null || hand.stood) return false;
  if (hand.fromSplit && hand.cards[0].rank === "A") return false;
  if (state.balance < hand.bet) return false;
  return cardValue(hand.cards[0].rank) === cardValue(hand.cards[1].rank);
}

export function split(state: BlackjackState, config: BlackjackConfig = {}): BlackjackState {
  if (!canSplit(state, config)) throw new Error("No puedes dividir ahora");
  const hand = state.hands[state.activeHand];
  const isAces = hand.cards[0].rank === "A";
  const { cards: drawn, shoe } = takeCards(state.shoe, 2, config);

  const first = makeHand([hand.cards[0], drawn[0]], hand.bet, {
    fromSplit: true,
    stood: isAces,
  });
  const second = makeHand([hand.cards[1], drawn[1]], hand.bet, {
    fromSplit: true,
    stood: isAces,
  });
  const hands = [
    ...state.hands.slice(0, state.activeHand),
    first,
    second,
    ...state.hands.slice(state.activeHand + 1),
  ];

  const next: BlackjackState = {
    ...state,
    shoe,
    hands,
    activeHand: state.activeHand,
    balance: state.balance - hand.bet,
    totalWagered: state.totalWagered + hand.bet,
    message: isAces ? "Ases divididos: una carta por mano." : `Mano ${state.activeHand + 1} de ${hands.length}: juega esta mano.`,
  };

  return isAces ? settleRound(next, config) : sync(next);
}

export function canSurrender(state: BlackjackState, config: BlackjackConfig = {}): boolean {
  const cfg = cfgOf(config);
  const hand = state.hands[state.activeHand];
  return (
    cfg.allowSurrender &&
    state.phase === "playerTurn" &&
    state.hands.length === 1 &&
    !!hand &&
    hand.cards.length === 2 &&
    hand.result === null &&
    !hand.stood &&
    !hand.fromSplit
  );
}

export function surrender(state: BlackjackState, config: BlackjackConfig = {}): BlackjackState {
  if (!canSurrender(state, config)) throw new Error("No puedes rendirte ahora");
  const hand = state.hands[0];
  const refund = Math.floor(hand.bet / 2);
  return sync({
    ...state,
    hands: [{ ...hand, result: "surrender", stood: true }],
    balance: state.balance + refund,
    phase: "settled",
    result: "surrender",
    message: `Te rindes: recuperas ${refund} fichas.`,
  });
}

export function hit(state: BlackjackState, config: BlackjackConfig = {}): BlackjackState {
  if (state.phase !== "playerTurn") throw new Error("No puedes pedir carta ahora");
  const hand = state.hands[state.activeHand];
  if (!hand || hand.stood) throw new Error("Esta mano ya terminó");

  const { cards: drawn, shoe } = takeCards(state.shoe, 1, config);
  const cards = [...hand.cards, drawn[0]];
  const hv = handValue(cards);
  const hands = state.hands.map((h, i) =>
    i === state.activeHand
      ? makeHand(cards, h.bet, {
          doubled: h.doubled,
          fromSplit: h.fromSplit,
          stood: hv.total === 21,
          result: hv.bust ? "lose" : null,
        })
      : h,
  );

  return advance(
    {
      ...state,
      shoe,
      hands,
      message: hv.bust
        ? `Te pasas con ${hv.total}. Pierdes esta mano.`
        : hv.total === 21
          ? "Tienes 21. Te plantas automáticamente."
          : `Tienes ${hv.total}. ¿Pides o te plantas?`,
    },
    config,
  );
}

export function stand(state: BlackjackState, config: BlackjackConfig = {}): BlackjackState {
  if (state.phase !== "playerTurn") throw new Error("No puedes plantarte ahora");
  const hands = state.hands.map((h, i) => (i === state.activeHand ? { ...h, stood: true } : h));
  return advance({ ...state, hands }, config);
}

function advance(state: BlackjackState, config: BlackjackConfig): BlackjackState {
  const current = state.hands[state.activeHand];
  const currentDone = current.stood || current.result !== null;
  if (currentDone) {
    const nextIndex = state.hands.findIndex(
      (h, i) => i > state.activeHand && h.result === null && !h.stood,
    );
    if (nextIndex >= 0) {
      return sync({
        ...state,
        activeHand: nextIndex,
        message: `Mano ${nextIndex + 1} de ${state.hands.length}: pide, plántate o dobla.`,
      });
    }
    if (state.hands.every((h) => h.stood || h.result !== null)) {
      return settleRound(state, config);
    }
  }
  return sync(state);
}

function settleRound(state: BlackjackState, config: BlackjackConfig): BlackjackState {
  const cfg = cfgOf(config);
  let dealer = state.dealer.map((c) => ({ ...c, faceUp: true }));
  let shoe = state.shoe;
  let dv = handValue(dealer);
  const anyLiveHand = state.hands.some((h) => h.result !== "lose" && h.result !== "surrender");

  // If every hand already lost or surrendered, reveal the hole card without burning extra cards.
  if (anyLiveHand) {
    while (dv.total < 17 || (cfg.dealerHitsSoft17 && dv.total === 17 && dv.soft)) {
      const { cards, shoe: remaining } = takeCards(shoe, 1, config);
      dealer = [...dealer, cards[0]];
      shoe = remaining;
      dv = handValue(dealer);
    }
  }

  let balance = state.balance;
  const hands = state.hands.map((h) => {
    if (h.result === "surrender" || h.result === "lose") return h;
    const hv = handValue(h.cards);
    if (isNatural(h)) {
      balance += h.bet + Math.floor(h.bet * cfg.blackjackPayout);
      return { ...h, result: "blackjack" as Result, stood: true };
    }
    if (hv.bust) return { ...h, result: "lose" as Result, stood: true };
    if (dv.bust || hv.total > dv.total) {
      balance += h.bet * 2;
      return { ...h, result: "win" as Result, stood: true };
    }
    if (hv.total === dv.total) {
      balance += h.bet;
      return { ...h, result: "push" as Result, stood: true };
    }
    return { ...h, result: "lose" as Result, stood: true };
  });

  const results = hands.map((h) => h.result);
  let result: Result;
  if (hands.length === 1) {
    result = results[0];
  } else if (results.every((r) => r === "lose" || r === "surrender")) {
    result = "lose";
  } else if (results.includes("blackjack")) {
    result = "blackjack";
  } else if (results.includes("win")) {
    result = "win";
  } else {
    result = "push";
  }

  const summary =
    hands.length > 1
      ? hands.map((h, i) => `Mano ${i + 1}: ${resultText(h.result)}`).join(" · ")
      : dv.bust
        ? `La banca se pasa con ${dv.total}. ¡Ganas!`
        : `${resultText(results[0])} (banca ${dv.total}).`;

  return sync({
    ...state,
    shoe,
    dealer,
    hands,
    balance,
    phase: "settled",
    result,
    message: summary,
  });
}

function resultText(result: Result): string {
  if (result === "blackjack") return "Blackjack";
  if (result === "win") return "Ganada";
  if (result === "surrender") return "Rendida";
  if (result === "push") return "Empate";
  return "Perdida";
}

export function newRound(state: BlackjackState): BlackjackState {
  if (state.phase !== "settled") throw new Error("La ronda no ha terminado");
  return sync({
    ...state,
    hands: [],
    activeHand: 0,
    dealer: [],
    bet: 0,
    phase: "betting",
    result: null,
    insuranceBet: 0,
    insurancePending: false,
    roundStartBalance: state.balance,
    totalWagered: 0,
    message:
      state.balance >= DEFAULT_CONFIG.minBet
        ? "Elige tu apuesta para la siguiente mano."
        : "Sin saldo suficiente. Usa la recarga de rescate para seguir jugando.",
  });
}
