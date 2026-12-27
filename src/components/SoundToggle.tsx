"use client";

import { useEffect, useSyncExternalStore } from "react";
import {
  initSound,
  subscribeSound,
  getSoundSnapshot,
  getServerSoundSnapshot,
  setSoundEnabled,
  playChip,
} from "@/lib/sound";

export function SoundToggle() {
  const on = useSyncExternalStore(subscribeSound, getSoundSnapshot, getServerSoundSnapshot);

  useEffect(() => {
    initSound();
  }, []);

  function toggle() {
    const next = !on;
    setSoundEnabled(next);
    if (next) playChip(40);
  }

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={on ? "Silenciar sonidos" : "Activar sonidos"}
      title={on ? "Sonido activado" : "Sonido silenciado"}
      className="flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-gold-soft transition hover:bg-white/10 hover:text-gold"
    >
      {on ? (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4V5Z" strokeLinejoin="round" />
          <path d="M15.5 8.5a5 5 0 0 1 0 7" strokeLinecap="round" />
          <path d="M18.5 5.5a9 9 0 0 1 0 13" strokeLinecap="round" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="h-5 w-5" aria-hidden="true">
          <path d="M11 5 6 9H3v6h3l5 4V5Z" strokeLinejoin="round" />
          <path d="m16 9 5 6m0-6-5 6" strokeLinecap="round" />
        </svg>
      )}
    </button>
  );
}
