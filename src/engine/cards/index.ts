export type Suit = "spades" | "hearts" | "diamonds" | "clubs";
export type Rank = "A" | "2" | "3" | "4" | "5" | "6" | "7" | "8" | "9" | "10" | "J" | "Q" | "K";

export interface Card {
  suit: Suit;
  rank: Rank;
  faceUp: boolean;
}

export const SUITS: Suit[] = ["spades", "hearts", "diamonds", "clubs"];
export const RANKS: Rank[] = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];

export function createDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank, faceUp: true });
    }
  }
  return deck;
}

export function shuffle<T>(items: T[], rng: () => number = Math.random): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createShoe(decks = 6, rng: () => number = Math.random): Card[] {
  let shoe: Card[] = [];
  for (let i = 0; i < decks; i++) shoe = shoe.concat(createDeck());
  return shuffle(shoe, rng);
}

export function draw(shoe: Card[], count = 1): { drawn: Card[]; remaining: Card[] } {
  if (count > shoe.length) throw new Error("Not enough cards in shoe");
  return { drawn: shoe.slice(0, count), remaining: shoe.slice(count) };
}

export function cardLabel(card: Card): string {
  const symbols: Record<Suit, string> = { spades: "♠", hearts: "♥", diamonds: "♦", clubs: "♣" };
  return `${card.rank}${symbols[card.suit]}`;
}

export function isRed(suit: Suit): boolean {
  return suit === "hearts" || suit === "diamonds";
}
