import { describe, it, expect } from "vitest";
import { createDeck, shuffle, createShoe, draw, type Card, type Rank, type Suit } from "@/engine/cards";
import { handValue as bjHandValue, isBlackjack } from "@/engine/blackjack/rules";
import { createGame, placeBet, hit, stand, newRound, type BlackjackState } from "@/engine/blackjack/game";

const c = (rank: Rank, suit: Suit = "spades"): Card => ({ rank, suit, faceUp: true });

function makeState(overrides: Partial<BlackjackState>): BlackjackState {
  return {
    ...createGame({ startingBalance: 1000 }),
    phase: "playerTurn",
    bet: 50,
    balance: 950,
    player: [c("10"), c("6", "hearts")],
    dealer: [c("9", "clubs"), { ...c("7", "diamonds"), faceUp: false }],
    shoe: [c("2", "clubs"), c("3", "clubs")],
    result: null,
    message: "",
    ...overrides,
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
    expect(shuffled).not.toEqual(deck); // very likely different order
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
    expect(g.player).toHaveLength(0);
  });

  it("deals cards on bet", () => {
    let g = createGame({ startingBalance: 1000, decks: 6 });
    g = placeBet(g, 100);
    expect(g.bet).toBe(100);
    expect(g.balance).toBe(900);
    expect(g.player.length).toBe(2);
    expect(g.dealer.length).toBe(2);
    expect(["playerTurn", "settled"]).toContain(g.phase);
  });

  it("rejects invalid bets", () => {
    const g = createGame({ startingBalance: 100 });
    expect(() => placeBet(g, 5)).toThrow();
    expect(() => placeBet(g, 200)).toThrow();
  });

  it("hit adds a card", () => {
    const after = hit(makeState({}));
    expect(after.player).toHaveLength(3);
    expect(after.phase).toBe("playerTurn");
    expect(after.player[2].rank).toBe("2");
  });

  it("busts on hit over 21", () => {
    const state = makeState({
      player: [c("10"), c("7", "hearts")],
      shoe: [c("K", "clubs")],
    });
    const after = hit(state);
    expect(after.phase).toBe("settled");
    expect(after.result).toBe("lose");
    expect(after.balance).toBe(950);
  });

  it("stand resolves against dealer", () => {
    const state = makeState({
      bet: 100,
      balance: 900,
      player: [c("10"), c("9", "hearts")], // 19
      dealer: [c("10", "clubs"), { ...c("7", "diamonds"), faceUp: false }], // 17
      shoe: [],
    });
    const after = stand(state);
    expect(after.phase).toBe("settled");
    expect(after.result).toBe("win");
    expect(after.balance).toBe(1100);
  });

  it("newRound resets hand but keeps balance", () => {
    const state = makeState({
      phase: "settled",
      bet: 100,
      balance: 1100,
      player: [c("10")],
      dealer: [c("9", "clubs")],
      result: "win",
      shoe: [],
    });
    const next = newRound(state);
    expect(next.phase).toBe("betting");
    expect(next.balance).toBe(1100);
    expect(next.player).toHaveLength(0);
    expect(next.bet).toBe(0);
  });
});
