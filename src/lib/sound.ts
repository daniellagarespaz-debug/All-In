"use client";

/** Efectos de sonido sintetizados con Web Audio: sin archivos externos ni red. */

const STORAGE_KEY = "allin_sound_enabled";
const listeners = new Set<() => void>();
let initialized = false;
let enabled = true;
let ctx: AudioContext | null = null;
let noiseBuffer: AudioBuffer | null = null;

function notify() {
  listeners.forEach((listener) => listener());
}

export function subscribeSound(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function getSoundSnapshot() {
  return enabled;
}

export function getServerSoundSnapshot() {
  return true;
}

export function initSound() {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved !== null && (saved === "1") !== enabled) {
      enabled = saved === "1";
      notify();
    }
  } catch {
    // almacenamiento no disponible
  }
}

export function isSoundEnabled() {
  return enabled;
}

export function setSoundEnabled(value: boolean) {
  enabled = value;
  try {
    window.localStorage.setItem(STORAGE_KEY, value ? "1" : "0");
  } catch {
    // almacenamiento no disponible
  }
  notify();
  if (value) unlockSound();
}

function audio(): AudioContext | null {
  if (typeof window === "undefined") return null;
  if (!ctx) {
    const Ctor =
      window.AudioContext ||
      (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;
    ctx = new Ctor();
  }
  if (ctx.state === "suspended") void ctx.resume();
  return ctx;
}

/** Debe llamarse desde un gesto del usuario para habilitar el audio en el navegador. */
export function unlockSound() {
  audio();
}

function getNoise(ac: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ac.sampleRate) return noiseBuffer;
  const length = Math.floor(ac.sampleRate * 0.25);
  const buffer = ac.createBuffer(1, length, ac.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
  noiseBuffer = buffer;
  return buffer;
}

function noiseBurst(
  ac: AudioContext,
  when: number,
  opts: {
    freq: number;
    q?: number;
    gain: number;
    attack: number;
    decay: number;
    type?: BiquadFilterType;
  },
) {
  const src = ac.createBufferSource();
  src.buffer = getNoise(ac);
  const filter = ac.createBiquadFilter();
  filter.type = opts.type ?? "bandpass";
  filter.frequency.setValueAtTime(opts.freq, when);
  filter.Q.setValueAtTime(opts.q ?? 1, when);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.linearRampToValueAtTime(opts.gain, when + opts.attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + opts.attack + opts.decay);
  src.connect(filter).connect(gain).connect(ac.destination);
  src.start(when);
  src.stop(when + opts.attack + opts.decay + 0.02);
}

function tone(
  ac: AudioContext,
  when: number,
  freq: number,
  gain: number,
  decay: number,
  type: OscillatorType = "sine",
) {
  const osc = ac.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, when);
  const env = ac.createGain();
  env.gain.setValueAtTime(0.0001, when);
  env.gain.linearRampToValueAtTime(gain, when + 0.008);
  env.gain.exponentialRampToValueAtTime(0.0001, when + decay);
  osc.connect(env).connect(ac.destination);
  osc.start(when);
  osc.stop(when + decay + 0.02);
}

/** Deslizamiento de una carta saliendo de la zapatilla + aterrizaje en el fieltro. */
export function playCardDeal(delayMs = 0) {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delayMs / 1000;
  const jitter = 0.88 + Math.random() * 0.24;
  noiseBurst(ac, t, { freq: 2300 * jitter, q: 0.9, gain: 0.15, attack: 0.006, decay: 0.085 });
  noiseBurst(ac, t + 0.075, {
    freq: 1200 * jitter,
    q: 1.3,
    gain: 0.09,
    attack: 0.003,
    decay: 0.055,
    type: "lowpass",
  });
}

/** Chasquido seco de la carta tapada al girarse. */
export function playCardFlip(delayMs = 0) {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delayMs / 1000;
  noiseBurst(ac, t, { freq: 1700, q: 1.1, gain: 0.13, attack: 0.01, decay: 0.085 });
  noiseBurst(ac, t + 0.09, { freq: 3200, q: 1.8, gain: 0.1, attack: 0.002, decay: 0.045 });
}

/** Tinteo breve de ficha de casino. */
export function playChip(delayMs = 0) {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delayMs / 1000;
  const jitter = 0.94 + Math.random() * 0.12;
  tone(ac, t, 2400 * jitter, 0.05, 0.055, "triangle");
  tone(ac, t + 0.012, 3550 * jitter, 0.03, 0.04, "sine");
}

/** Arpeggio suave al ganar una mano. */
export function playWin(delayMs = 0) {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delayMs / 1000;
  [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
    tone(ac, t + i * 0.075, freq, 0.05, 0.26, "triangle");
  });
}

/** Dos notas neutras y suaves al empatar. */
export function playPush(delayMs = 0) {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delayMs / 1000;
  tone(ac, t, 440, 0.04, 0.2, "triangle");
  tone(ac, t + 0.1, 392, 0.035, 0.24, "triangle");
}

/** Dos notas graves y discretas al perder. */
export function playLose(delayMs = 0) {
  if (!enabled) return;
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + delayMs / 1000;
  tone(ac, t, 311.13, 0.04, 0.22, "sine");
  tone(ac, t + 0.1, 233.08, 0.035, 0.28, "sine");
}
