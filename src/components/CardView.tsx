"use client";

import type { Card } from "@/engine/cards";
import { isRed } from "@/engine/cards";

const SUIT_SYMBOL: Record<Card["suit"], string> = {
  spades: "♠",
  hearts: "♥",
  diamonds: "♦",
  clubs: "♣",
};

export function CardView({ card, hidden = false }: { card: Card; hidden?: boolean }) {
  const faceDown = hidden || card.faceUp === false;
  const red = !faceDown && isRed(card.suit);
  const symbol = SUIT_SYMBOL[card.suit];

  return (
    <div className="relative h-[110px] w-[76px] select-none [perspective:800px] sm:h-[128px] sm:w-[90px]">
      <div className={`card-flipper ${faceDown ? "" : "is-face-up"}`}>
        {/* Dorso */}
        <div className="card-face absolute inset-0 overflow-hidden rounded-xl border border-[#c9a24a]/60 bg-[#142b52] shadow-[0_10px_22px_rgba(0,0,0,0.42)]">
          <div className="absolute inset-[5px] rounded-lg border border-[#f2c14e]/45 bg-[repeating-linear-gradient(45deg,#173864,#173864_6px,#1c4070_6px,#1c4070_12px)]" />
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex h-9 w-9 items-center justify-center rounded-full border border-gold/70 bg-[#102544]/90 text-gold shadow-[0_0_12px_rgba(242,193,78,0.25)]">
              <span className="text-base font-black">A</span>
            </div>
          </div>
        </div>
        {/* Cara */}
        <div className="card-face card-face-front absolute inset-0 overflow-hidden rounded-xl border border-[#d6dae2] bg-gradient-to-br from-white via-[#fbfaf6] to-[#f1eee6] shadow-[0_10px_22px_rgba(0,0,0,0.42)]">
          <div
            className={`flex h-full flex-col justify-between p-2 leading-none ${
              red ? "text-[#d93645]" : "text-[#1b2230]"
            }`}
          >
            <div>
              <div className="text-[15px] font-extrabold sm:text-[16px]">{card.rank}</div>
              <div className="-mt-0.5 text-[13px]">{symbol}</div>
            </div>
            <div className="self-center text-[34px] leading-none opacity-90 sm:text-[38px]">{symbol}</div>
            <div className="self-end rotate-180 text-right">
              <div className="text-[15px] font-extrabold sm:text-[16px]">{card.rank}</div>
              <div className="-mt-0.5 text-[13px]">{symbol}</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function EmptyCardSlot() {
  return (
    <div className="h-[110px] w-[76px] rounded-xl border border-dashed border-gold-soft/20 bg-black/10 sm:h-[128px] sm:w-[90px]" />
  );
}
