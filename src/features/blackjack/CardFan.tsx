"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import type { Card } from "@/engine/cards";
import type { PublicGameState } from "@/app/actions/blackjack";
import { CardView, EmptyCardSlot } from "@/components/CardView";

export type FlightPlan = { batch: number; delays: Record<string, number> };
export type DealSlot = {
  key: string;
  zone: "dealer" | "hand";
  handIndex: number;
  cardIndex: number;
  card: Card;
};

export function cardSlotKey(
  zone: "dealer" | "hand",
  handIndex: number,
  cardIndex: number,
  card: Card,
): string {
  return `${zone}-${handIndex}-${cardIndex}-${card.rank}${card.suit}`;
}

/** Detecta las cartas realmente nuevas en el orden en que las repartiría el croupier. */
export function computeNewDeals(prev: PublicGameState | null, next: PublicGameState): DealSlot[] {
  const cardId = (c: Card) => `${c.rank}${c.suit}`;
  const existing = new Map<string, number>();
  if (prev) {
    for (const c of prev.dealerCards) existing.set(cardId(c), (existing.get(cardId(c)) ?? 0) + 1);
    for (const h of prev.hands) {
      for (const c of h.cards) existing.set(cardId(c), (existing.get(cardId(c)) ?? 0) + 1);
    }
  }

  const slots: DealSlot[] = [];
  const handCount = Math.max(1, next.hands.length);
  const maxCards = Math.max(next.dealerCards.length, ...next.hands.map((h) => h.cards.length), 0);

  // Reparto alterno: jugador (manos de izquierda a derecha) -> banca, vuelta a vuelta.
  for (let i = 0; i < maxCards; i++) {
    for (let h = 0; h < handCount; h++) {
      const card = next.hands[h]?.cards[i];
      if (card) {
        slots.push({
          key: cardSlotKey("hand", h, i, card),
          zone: "hand",
          handIndex: h,
          cardIndex: i,
          card,
        });
      }
    }
    const dealerCard = next.dealerCards[i];
    if (dealerCard) {
      slots.push({
        key: cardSlotKey("dealer", 0, i, dealerCard),
        zone: "dealer",
        handIndex: 0,
        cardIndex: i,
        card: dealerCard,
      });
    }
  }

  return slots.filter((slot) => {
    const id = cardId(slot.card);
    const left = existing.get(id) ?? 0;
    if (left > 0) {
      existing.set(id, left - 1);
      return false;
    }
    return true;
  });
}

export function CardFan({
  cards,
  hiddenHole = false,
  zone,
  handIndex = 0,
  shoeRef,
  flight,
}: {
  cards: Card[];
  hiddenHole?: boolean;
  zone: "dealer" | "hand";
  handIndex?: number;
  shoeRef: RefObject<HTMLDivElement | null>;
  flight: FlightPlan;
}) {
  const slotRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const mid = (cards.length - 1) / 2;

  useLayoutEffect(() => {
    const shoe = shoeRef.current?.getBoundingClientRect();
    if (!shoe) return;
    const originX = shoe.left + shoe.width / 2;
    const originY = shoe.top + shoe.height / 2;

    for (const [key, delay] of Object.entries(flight.delays)) {
      const el = slotRefs.current[key];
      if (!el || el.dataset.dealt === String(flight.batch)) continue;
      const rect = el.getBoundingClientRect();
      el.style.setProperty("--from-x", `${originX - (rect.left + rect.width / 2)}px`);
      el.style.setProperty("--from-y", `${originY - (rect.top + rect.height / 2)}px`);
      el.style.setProperty("--deal-delay", `${delay}ms`);
      el.dataset.dealt = String(flight.batch);
      el.classList.remove("card-waiting", "card-flight");
      void el.offsetWidth;
      el.classList.add("card-flight");
    }
  }, [cards, flight, shoeRef]);

  if (cards.length === 0) {
    return (
      <div className="flex min-h-[110px] items-center gap-3 sm:min-h-[128px]">
        <EmptyCardSlot />
        <EmptyCardSlot />
      </div>
    );
  }

  return (
    <div className="flex min-h-[110px] items-center justify-center sm:min-h-[128px]">
      {cards.map((card, i) => {
        const key = cardSlotKey(zone, handIndex, i, card);
        return (
          <div
            key={key}
            ref={(el) => {
              slotRefs.current[key] = el;
            }}
            className={`card-slot ${flight.delays[key] !== undefined ? "card-waiting" : ""}`}
            style={{ marginLeft: i === 0 ? 0 : -20, zIndex: i }}
          >
            <div className="card-fan-tilt" style={{ transform: `rotate(${(i - mid) * 2.4}deg)` }}>
              <CardView card={card} hidden={hiddenHole && card.faceUp === false} />
            </div>
          </div>
        );
      })}
    </div>
  );
}
