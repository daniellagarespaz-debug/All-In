"use client";

import type { Card } from "@/engine/cards";
import { isRed } from "@/engine/cards";

const SUIT_SYMBOL: Record<Card["suit"], string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

export function CardView({
  card,
  hidden = false,
  delay = 0,
}: {
  card: Card;
  hidden?: boolean;
  delay?: number;
}) {
  const faceDown = hidden || card.faceUp === false;
  const red = !faceDown && isRed(card.suit);
  const symbol = SUIT_SYMBOL[card.suit];

  return (
    <div
      className="relative h-[112px] w-[78px] sm:h-[128px] sm:w-[90px] select-none [perspective:600px]"
      style={{ animation: `deal-in 280ms ease-out ${delay}ms both` }}
    >
      <div
        key={faceDown ? "down" : "up"}
        className={`relative h-full w-full rounded-xl border shadow-[0_8px_24px_rgba(0,0,0,0.35)] ${
          faceDown ? "" : "animate-pop"
        } ${
          faceDown
            ? "border-[#2a4a7a] bg-[#162a4a]"
            : "border-[#d7dbe3] bg-[#fafaf7]"
        }`}
      >
        {faceDown ? (
          <div className="absolute inset-0 rounded-xl overflow-hidden">
            <div className="absolute inset-[5px] rounded-lg border border-[#3a5f96] bg-[repeating-linear-gradient(45deg,#1a345c,#1a345c_6px,#183056_6px,#183056_12px)]" />
            <div className="absolute inset-0 flex items-center justify-center">
              <span className="text-gold/70 text-2xl font-black">A</span>
            </div>
          </div>
        ) : (
          <div className={`flex h-full flex-col justify-between p-2 ${red ? "text-[#d93645]" : "text-[#1a1f2b]"}`}>
            <div className="leading-none">
              <div className="text-[15px] font-bold">{card.rank}</div>
              <div className="text-[13px] -mt-0.5">{symbol}</div>
            </div>
            <div className="self-center text-3xl leading-none">{symbol}</div>
            <div className="self-end rotate-180 leading-none">
              <div className="text-[15px] font-bold">{card.rank}</div>
              <div className="text-[13px] -mt-0.5">{symbol}</div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyCardSlot() {
  return (
    <div className="h-[112px] w-[78px] sm:h-[128px] sm:w-[90px] rounded-xl border border-dashed border-white/15 bg-white/[0.03]" />
  );
}
