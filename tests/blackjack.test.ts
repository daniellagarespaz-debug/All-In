import { describe, it, expect } from "vitest";
import { createDeck, shuffle, createShoe, draw, type Card, type Rank, type Suit } from "@/engine/cards";
import { handValue as bjHandValue, isBlackjack } from "@/engine/blackjack/rules";
import {
  createGame,
  placeBet,
  hit,
  stand,
  doubleDown,
  canDouble,
  split,
  canSplit,
  surrender,
  canSurrender,
  resolveInsurance,
  newRound,
  netPayout,
  type BlackjackState,
  type Hand,
} from "@/engine/blackjack/game";

const c = (rank: Rank, suit: Suit = "spades"): Card => ({ rank, suit, faceUp: true });
const down = (rank: Rank, suit: Suit = "diamonds"): Card => ({ rank, suit, faceUp: false });
const hand = (cards: Card[], bet = 50, extra: Partial<Hand> = {}): Hand => ({
  cards,
  bet,
  result: null,
  doubled: false,
  fromSplit: false,
  stood: false,
  ...extra,
});

/** Pads a deterministic opening with filler cards so the shoe never triggers a reshuffle. */
const shoeWith = (...cards: Card[]): Card[] => [
  ...cards,
  ...Array.from({ length: 20 }, (_, i) => c(String((i % 9) + 2) as Rank, "clubs")),
];

function makeState(overrides: Partial<BlackjackState> = {}): BlackjackState {
  const base = createGame({ startingBalance: 1000 });
  const hands = overrides.hands ?? [hand([c("10"), c("6", "hearts")], 50)];
  const balance = overrides.balance ?? 950;
  const totalWagered = overrides.totalWagered ?? hands.reduce((sum, h) => sum + h.bet, 0);
  return {
    ...base,
    shoe: [c("2", "clubs"), c("3", "clubs")],
    hands,
    activeHand: 0,
    dealer: [c("9", "clubs"), down("7")],
    balance,
    roundStartBalance: balance + totalWagered,
    totalWagered,
    phase: "playerTurn",
    result: null,
    message: "",
    insuranceBet: 0,
    insurancePending: false,
    ...overrides,
    player: hands[overrides.activeHand ?? 0]?.cards ?? [],
    bet: hands.reduce((sum, h) => sum + h.bet, 0),
  };
}

describe("cards", () => {
  it("creates a 52-card deck", () => {
    const deck = createDeck();
    expect(deck).toHaveLength(52);
    const unique = new Set(deck.map((card) => `${card.rank}-${card.suit}`));
    expect(unique.size).toBe(52);
  });

  it("creates a multi-deck shoe", () => {
    const shoe = createShoe(6, () => 0.1);
    expect(shoe).toHaveLength(52 * 6);
  });

  it("draws cards from the top", () => {
    const deck = createDeck();
    const { drawn, remaining } = draw(deck, 2);
    expect(drawn).toHaveLength(2);
    expect(remaining).toHaveLength(50);
    expect(drawn[0]).toEqual(deck[0]);
  });

  it("shuffle keeps all cards", () => {
    const deck = createDeck();
    const shuffled = shuffle(deck, () => 0.3);
    expect(shuffled).toHaveLength(52);
    expect(shuffled).not.toEqual(deck);
  });
});

describe("blackjack rules", () => {
  it("calculates simple totals", () => {
    expect(bjHandValue([c("10"), c("7")]).total).toBe(17);
  });

  it("counts ace as 11 when soft", () => {
    const v = bjHandValue([c("A"), c("6")]);
    expect(v.total).toBe(17);
    expect(v.soft).toBe(true);
  });

  it("counts ace as 1 when it would bust", () => {
    const v = bjHandValue([c("A"), c("6"), c("10")]);
    expect(v.total).toBe(17);
    expect(v.soft).toBe(false);
  });

  it("detects blackjack", () => {
    expect(isBlackjack([c("A"), c("K")])).toBe(true);
    expect(isBlackjack([c("A"), c("5"), c("5")])).toBe(false);
  });

  it("detects bust", () => {
    const v = bjHandValue([c("10"), c("7"), c("8")]);
    expect(v.bust).toBe(true);
    expect(v.total).toBe(25);
  });
});

describe("blackjack game", () => {
  it("creates initial game", () => {
    const g = createGame({ startingBalance: 500 });
    expect(g.balance).toBe(500);
    expect(g.phase).toBe("betting");
    expect(g.hands).toHaveLength(0);
  });

  it("deals cards on bet", () => {
    const start = makeState({
      phase: "betting",
      hands: [],
      activeHand: 0,
      dealer: [],
      balance: 1000,
      shoe: shoeWith(c("10", "spades"), c("9", "clubs"), c("6", "hearts"), down("7")),
    });
    const g = placeBet(start, 100);
    expect(g.bet).toBe(100);
    expect(g.balance).toBe(900);
    expect(g.hands[0].cards).toHaveLength(2);
    expect(g.dealer).toHaveLength(2);
    expect(g.dealer[1].faceUp).toBe(false);
    expect(g.phase).toBe("playerTurn");
  });

  it("rejects invalid bets", () => {
    const g = createGame({ startingBalance: 100 });
    expect(() => placeBet(g, 5)).toThrow();
    expect(() => placeBet(g, 200)).toThrow();
  });

  it("allows betting more than 1000 when the player has won enough chips", () => {
    const betting = makeState({
      phase: "betting",
      hands: [],
      activeHand: 0,
      dealer: [],
      balance: 2500,
      shoe: shoeWith(c("10", "spades"), c("9", "clubs"), c("6", "hearts"), down("7")),
    });
    const g = placeBet(betting, 2000);
    expect(g.bet).toBe(2000);
    expect(g.balance).toBe(500);
    expect(g.phase).toBe("playerTurn");
  });

  it("hit adds a card", () => {
    const after = hit(makeState({ shoe: shoeWith(c("2", "clubs"), c("3", "clubs")) }));
    expect(after.hands[0].cards).toHaveLength(3);
    expect(after.phase).toBe("playerTurn");
    expect(after.hands[0].cards[2].rank).toBe("2");
  });

  it("busts on hit over 21", () => {
    const state = makeState({
      hands: [hand([c("10"), c("7", "hearts")], 50)],
      shoe: shoeWith(c("K", "clubs")),
    });
    const after = hit(state);
    expect(after.phase).toBe("settled");
    expect(after.result).toBe("lose");
    expect(after.balance).toBe(950);
    expect(netPayout(after)).toBe(-50);
  });

  it("stand resolves against dealer", () => {
    const state = makeState({
      hands: [hand([c("10"), c("9", "hearts")], 100)],
      balance: 900,
      dealer: [c("10", "clubs"), down("7")],
      shoe: [],
    });
    const after = stand(state);
    expect(after.phase).toBe("settled");
    expect(after.result).toBe("win");
    expect(after.balance).toBe(1100);
    expect(netPayout(after)).toBe(100);
  });

  it("hits soft 17 only when configured", () => {
    const state = makeState({
      hands: [hand([c("10"), c("9", "hearts")], 50)],
      dealer: [c("A", "clubs"), down("6")], // soft 17
      shoe: [c("3", "hearts")],
    });
    const standPat = stand(state, { dealerHitsSoft17: false });
    expect(standPat.dealer).toHaveLength(2);
    expect(standPat.result).toBe("win");

    const hitsSoft = stand(state, { dealerHitsSoft17: true });
    expect(hitsSoft.dealer).toHaveLength(3);
    expect(hitsSoft.result).toBe("lose"); // dealer 20, player 19
  });

  it("dealer hits soft 17 and stops at hard 17", () => {
    const state = makeState({
      hands: [hand([c("10"), c("9", "hearts")], 50)],
      dealer: [c("A", "clubs"), down("6")],
      shoe: shoeWith(c("K", "hearts")), // A + 6 + K -> hard 17
    });
    const after = stand(state, { dealerHitsSoft17: true });
    expect(after.dealer).toHaveLength(3);
    expect(after.result).toBe("win"); // player 19 > dealer 17
  });

  it("pays natural blackjack 3:2", () => {
    const state = makeState({
      hands: [hand([c("A"), c("K", "hearts")], 100)],
      balance: 900,
      dealer: [c("9", "clubs"), down("7")],
      shoe: shoeWith(),
    });
    const after = stand(state);
    expect(after.result).toBe("blackjack");
    expect(after.balance).toBe(1150); // 900 + 100 + 150
    expect(netPayout(after)).toBe(150);
  });

  it("newRound resets hand but keeps balance", () => {
    const state = makeState({
      phase: "settled",
      hands: [hand([c("10")], 100, { result: "win", stood: true })],
      balance: 1100,
      dealer: [c("9", "clubs")],
      result: "win",
      shoe: [],
    });
    const next = newRound(state);
    expect(next.phase).toBe("betting");
    expect(next.balance).toBe(1100);
    expect(next.hands).toHaveLength(0);
    expect(next.bet).toBe(0);
  });
});

describe("double down", () => {
  it("doubles the bet, draws one card and stands", () => {
    const state = makeState({
      hands: [hand([c("10"), c("6", "hearts")], 50)],
      balance: 950,
      dealer: [c("9", "clubs"), down("7")],
      shoe: [c("3", "clubs"), c("9", "hearts")], // player 19, dealer 17
    });
    expect(canDouble(state)).toBe(true);
    const after = doubleDown(state);
    expect(after.hands[0].bet).toBe(100);
    expect(after.hands[0].cards).toHaveLength(3);
    expect(after.balance).toBe(1100); // 950 - 50 + 200
    expect(after.result).toBe("win");
    expect(netPayout(after)).toBe(100);
  });

  it("loses double bet on bust", () => {
    const state = makeState({
      hands: [hand([c("10"), c("6", "hearts")], 50)],
      dealer: [c("9", "clubs"), down("7")],
      shoe: shoeWith(c("K", "clubs")),
    });
    const after = doubleDown(state);
    expect(after.result).toBe("lose");
    expect(after.balance).toBe(900);
    expect(netPayout(after)).toBe(-100);
  });

  it("is not allowed with 3 cards or without chips", () => {
    expect(canDouble(makeState({ hands: [hand([c("10"), c("6"), c("2")], 50)] }))).toBe(false);
    expect(canDouble(makeState({ balance: 20 }))).toBe(false);
  });
});

describe("split", () => {
  it("splits a pair into two hands and plays them in order", () => {
    const state = makeState({
      hands: [hand([c("8"), c("8", "hearts")], 50)],
      balance: 950,
      dealer: [c("9", "clubs"), down("7")],
      shoe: shoeWith(c("3", "clubs"), c("10", "hearts"), c("9", "diamonds")),
      // hand1: 8+3=11 -> hit 9 = 20; hand2: 8+10=18; dealer: 9+7+2=18
    });
    expect(canSplit(state)).toBe(true);
    let after = split(state);
    expect(after.hands).toHaveLength(2);
    expect(after.balance).toBe(900);
    expect(after.hands[0].cards).toHaveLength(2);
    expect(after.hands[1].cards).toHaveLength(2);
    expect(after.bet).toBe(100);
    expect(after.phase).toBe("playerTurn");
    expect(after.activeHand).toBe(0);

    after = hit(after); // hand 1: 8 + 3 + 9 = 20
    expect(after.hands[0].result).toBeNull();
    expect(after.activeHand).toBe(0);

    after = stand(after); // stand first hand
    expect(after.activeHand).toBe(1);
    after = stand(after); // stand second hand
    expect(after.phase).toBe("settled");
    expect(after.hands.map((h) => h.result)).toEqual(["win", "push"]);
    expect(after.balance).toBe(1050); // 900 + 100 (ganada) + 50 (empate)
    expect(netPayout(after)).toBe(50);
  });

  it("rejects non-pairs and allows up to 4 hands", () => {
    expect(canSplit(makeState({ hands: [hand([c("10"), c("6")], 50)] }))).toBe(false);
    const four = makeState({
      hands: [
        hand([c("8"), c("8", "hearts")], 50, { fromSplit: true }),
        hand([c("8", "clubs"), c("8", "diamonds")], 50, { fromSplit: true }),
        hand([c("8", "spades"), c("8", "hearts")], 50, { fromSplit: true }),
        hand([c("8", "clubs"), c("8", "diamonds")], 50, { fromSplit: true }),
      ],
      activeHand: 0,
    });
    expect(canSplit(four)).toBe(false);
  });

  it("splits aces with one card each and settles immediately", () => {
    const state = makeState({
      hands: [hand([c("A"), c("A", "hearts")], 50)],
      dealer: [c("9", "clubs"), down("7")],
      shoe: shoeWith(c("K", "clubs"), c("Q", "hearts"), c("9", "diamonds")),
    });
    const after = split(state);
    expect(after.phase).toBe("settled");
    expect(after.hands).toHaveLength(2);
    expect(after.hands.every((h) => h.cards.length === 2)).toBe(true);
    expect(after.result).toBe("win");
  });
});

describe("surrender", () => {
  it("returns half the bet when surrendering", () => {
    const state = makeState({ hands: [hand([c("10"), c("6")], 50)] });
    expect(canSurrender(state)).toBe(true);
    const after = surrender(state);
    expect(after.phase).toBe("settled");
    expect(after.result).toBe("surrender");
    expect(after.balance).toBe(975);
    expect(netPayout(after)).toBe(-25);
  });

  it("refunds half the bet rounded down for odd bets", () => {
    const state = makeState({ hands: [hand([c("10"), c("6")], 25)], balance: 975, totalWagered: 25 });
    const after = surrender(state);
    expect(after.balance).toBe(987); // 975 + 12
    expect(netPayout(after)).toBe(-13);
  });

  it("is not allowed after splitting or with 3 cards", () => {
    expect(canSurrender(makeState({ hands: [hand([c("8", "spades"), c("8", "hearts")], 50, { fromSplit: true })] }))).toBe(false);
    expect(canSurrender(makeState({ hands: [hand([c("10"), c("6"), c("2")], 50)] }))).toBe(false);
  });
});

describe("insurance", () => {
  it("offers insurance when dealer shows an ace", () => {
    const state = makeState({
      dealer: [c("A", "clubs"), down("K")],
      hands: [hand([c("10"), c("9", "hearts")], 100)],
      balance: 900,
    });
    const betting = makeState({
      phase: "betting",
      hands: [],
      activeHand: 0,
      dealer: [],
      balance: 1000,
      shoe: shoeWith(c("10", "spades"), c("A", "clubs"), c("9", "hearts"), down("K")),
    });
    const dealt = placeBet(betting, 100);
    expect(dealt.phase).toBe("insurance");
    expect(dealt.insurancePending).toBe(true);

    const offered: BlackjackState = { ...state, phase: "insurance", insurancePending: true };
    const declined = resolveInsurance(offered, false);
    expect(declined.phase).toBe("settled");
    expect(declined.result).toBe("lose");
    expect(declined.balance).toBe(900);

    const insured = resolveInsurance(offered, true);
    expect(insured.insuranceBet).toBe(50);
    expect(insured.phase).toBe("settled");
    expect(insured.result).toBe("lose");
    expect(insured.balance).toBe(1000); // -50 premium + 150 payout
    expect(netPayout(insured)).toBe(0);
  });

  it("insurance is lost when dealer has no blackjack and play continues", () => {
    const state = makeState({
      dealer: [c("A", "clubs"), down("6")],
      hands: [hand([c("10"), c("9", "hearts")], 100)],
      balance: 900,
      phase: "insurance",
      insurancePending: true,
      shoe: shoeWith(c("9", "diamonds")), // dealer 16 -> 25 bust
    });
    const after = resolveInsurance(state, true);
    expect(after.phase).toBe("playerTurn");
    expect(after.insuranceBet).toBe(50);
    expect(after.balance).toBe(850);
    expect(after.dealer[1].faceUp).toBe(false); // hole card stays hidden during play

    const finished = stand(after);
    expect(finished.result).toBe("win");
    expect(finished.balance).toBe(1050); // 850 + 200
    expect(netPayout(finished)).toBe(50);
  });

  it("player blackjack with dealer ace settles 3:2 after insurance decision", () => {
    const state = makeState({
      dealer: [c("A", "clubs"), down("6")],
      hands: [hand([c("A", "spades"), c("K", "hearts")], 100)],
      balance: 900,
      phase: "insurance",
      insurancePending: true,
    });
    const after = resolveInsurance(state, false);
    expect(after.result).toBe("blackjack");
    expect(after.balance).toBe(1150);
  });

  it("rejects insurance when there are not enough chips", () => {
    const state = makeState({
      dealer: [c("A", "clubs"), down("K")],
      hands: [hand([c("10"), c("9", "hearts")], 100)],
      balance: 20,
      phase: "insurance",
      insurancePending: true,
    });
    expect(() => resolveInsurance(state, true)).toThrow(/Saldo insuficiente/);
  });
});

describe("settlement polish", () => {
  it("does not draw extra dealer cards when every hand busted", () => {
    const state = makeState({
      hands: [hand([c("10"), c("7", "hearts")], 50)],
      dealer: [c("9", "clubs"), down("7")],
      shoe: shoeWith(c("K", "clubs")),
    });
    const after = hit(state);
    expect(after.phase).toBe("settled");
    expect(after.result).toBe("lose");
    expect(after.dealer).toHaveLength(2);
    expect(after.dealer[1].faceUp).toBe(true);
    expect(after.shoe[0].rank).toBe("2"); // dealer drew nothing
  });
});
