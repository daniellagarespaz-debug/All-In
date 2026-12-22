import type { Card } from "../cards";

export interface HandValue {
  total: number; // best total <= 21, or smallest bust total
  soft: boolean; // counting an ace as 11
  bust: boolean;
  blackjack: boolean;
}

export function handValue(cards: Card[]): HandValue {
  const upCards = cards.filter((c) => c.faceUp !== false);
  let total = 0;
  let aces = 0;
  for (const card of upCards) {
    if (card.rank === "A") {
      aces += 1;
      total += 11;
    } else if (["K", "Q", "J"].includes(card.rank)) {
      total += 10;
    } else {
      total += Number(card.rank);
    }
  }
  while (total > 21 && aces > 0) {
    total -= 10;
    aces -= 1;
  }
  const soft = aces > 0 && total <= 21;
  const bust = total > 21;
  const blackjack = cards.length === 2 && total === 21;
  return { total, soft, bust, blackjack };
}

export function isBlackjack(cards: Card[]): boolean {
  return handValue(cards).blackjack;
}
