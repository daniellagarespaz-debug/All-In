"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import Image from "next/image";
import { EmptyCardSlot } from "@/components/CardView";
import { LogoMark } from "@/components/Logo";
import { AuthHeader } from "@/components/AuthHeader";
import { SoundToggle } from "@/components/SoundToggle";
import { handValue } from "@/engine/blackjack/rules";
import { CardFan, computeNewDeals, type FlightPlan } from "./CardFan";
import {
  initSound,
  unlockSound,
  isSoundEnabled,
  playCardDeal,
  playCardFlip,
  playChip,
  playWin,
  playLose,
  playPush,
} from "@/lib/sound";
import type { PublicGameState, HistoryItem, TransactionItem } from "@/app/actions/blackjack";
import {
  getActiveHand,
  startHand,
  hitHand,
  standHand,
  doubleHand,
  splitHand,
  surrenderHand,
  insuranceHand,
  requestRescue,
  getHistory,
  getTransactions,
} from "@/app/actions/blackjack";

const CHIPS = [
  { value: 10, img: "/Ficha10.png" },
  { value: 25, img: "/Ficha25.png" },
  { value: 50, img: "/Ficha50.png" },
  { value: 100, img: "/Ficha100.png" },
  { value: 250, img: "/Ficha250.png" },
  { value: 500, img: "/Ficha500.png" },
  { value: 1000, img: "/Ficha1000.png" },
] as const;

const MIN_BET = 10;
const RESCUE_BALANCE = 100;
const DEAL_STEP_MS = 360;
const FLIGHT_DURATION_MS = 850;
const HOLE_FLIP_OFFSET_MS = 360;
const BASE_REVEAL_MS = 900;

function formatChips(n: number) {
  return n.toLocaleString("es-ES");
}

function emptyState(balance: number): PublicGameState {
  return {
    hands: [],
    activeHand: 0,
    dealerCards: [],
    bet: 0,
    balance,
    phase: "betting",
    result: null,
    message: "Cargando...",
    sessionId: null,
    canDouble: false,
    canSplit: false,
    canSurrender: false,
    insurancePending: false,
    insuranceBet: 0,
    netPayout: 0,
  };
}

function resultLabel(r: string | null) {
  if (r === "blackjack") return "Blackjack";
  if (r === "win") return "Ganada";
  if (r === "lose") return "Perdida";
  if (r === "push") return "Empate";
  if (r === "surrender") return "Rendida";
  return "-";
}

function resultBadgeClass(r: string | null) {
  if (r === "win" || r === "blackjack") return "bg-emerald-400/20 text-emerald-200 border-emerald-300/30";
  if (r === "lose" || r === "surrender") return "bg-rose-400/20 text-rose-200 border-rose-300/30";
  return "bg-white/10 text-white/80 border-white/20";
}

function resultTextClass(r: string | null) {
  if (r === "win" || r === "blackjack") return "text-emerald-300";
  if (r === "lose" || r === "surrender") return "text-rose-300";
  return "text-gold-soft";
}

function resultHeadline(r: string | null) {
  if (r === "blackjack") return "¡Blackjack!";
  if (r === "win") return "¡Mano ganada!";
  if (r === "lose") return "Mano perdida";
  if (r === "push") return "Empate";
  if (r === "surrender") return "Te rendiste";
  return "";
}

export function BlackjackTable({
  username,
  initialBalance,
}: {
  username: string;
  initialBalance: number;
}) {
  const [game, setGame] = useState<PublicGameState>(emptyState(initialBalance));
  const gameRef = useRef<PublicGameState>(game);
  const shoeRef = useRef<HTMLDivElement | null>(null);
  // El saldo llega desde el servidor y cambia tras cada jugada; lo fijamos al montar
  // para que la revalidación no reinicie la carga ni corte la animación en curso.
  const [mountBalance] = useState(initialBalance);
  const [flight, setFlight] = useState<FlightPlan>({ batch: 0, delays: {} });
  const [revealDone, setRevealDone] = useState(true);
  const [revealLabel, setRevealLabel] = useState("");
  const revealTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [betAmount, setBetAmount] = useState(Math.min(25, Math.max(MIN_BET, mountBalance)));
  const [ready, setReady] = useState(false);
  const [pending, startTransition] = useTransition();
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [txs, setTxs] = useState<TransactionItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<"history" | "txs" | "rules">("history");

  function applyGame(next: PublicGameState) {
    gameRef.current = next;
    setGame(next);
  }

  function cancelReveal() {
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    revealTimerRef.current = null;
    setRevealDone(true);
    setRevealLabel("");
  }

  /** Mantiene oculto el veredicto hasta que terminen el giro y los vuelos de la banca. */
  function scheduleReveal(ms: number, verdict: string | null, label: string) {
    if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    setRevealDone(false);
    setRevealLabel(label);
    revealTimerRef.current = setTimeout(() => {
      revealTimerRef.current = null;
      setRevealDone(true);
      setRevealLabel("");
      if (!isSoundEnabled()) return;
      if (verdict === "win" || verdict === "blackjack") playWin();
      else if (verdict === "lose" || verdict === "surrender") playLose();
      else if (verdict === "push") playPush();
    }, ms);
  }

  /** Reparte carta por carta desde la zapatilla y sincroniza el sonido con cada llegada. */
  function animateTransition(prev: PublicGameState, next: PublicGameState) {
    const newDeals = computeNewDeals(prev, next);
    const holeReveal =
      prev.dealerCards.some((c) => c.faceUp === false) &&
      next.dealerCards.every((c) => c.faceUp !== false);
    const verdict = next.phase === "settled" ? next.result : null;
    if (newDeals.length === 0 && !holeReveal && !verdict) return;

    const baseOffset = holeReveal ? HOLE_FLIP_OFFSET_MS : 0;
    const delays: Record<string, number> = {};
    newDeals.forEach((slot, i) => {
      delays[slot.key] = baseOffset + i * DEAL_STEP_MS;
    });
    if (newDeals.length > 0 || holeReveal) {
      setFlight((f) => ({ batch: f.batch + 1, delays }));
    }

    if (isSoundEnabled()) {
      if (holeReveal) playCardFlip(0);
      newDeals.forEach((_, i) => playCardDeal(baseOffset + i * DEAL_STEP_MS));
    }

    const sequenceMs = Math.max(
      BASE_REVEAL_MS,
      baseOffset + newDeals.length * DEAL_STEP_MS + FLIGHT_DURATION_MS + 140,
    );
    scheduleReveal(
      sequenceMs,
      verdict,
      verdict
        ? "La banca descubre sus cartas..."
        : "El croupier reparte las cartas...",
    );
  }

  async function refreshLists() {
    try {
      const [h, t] = await Promise.all([getHistory(8), getTransactions(8)]);
      setHistory(h);
      setTxs(t);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    initSound();
    let mounted = true;
    (async () => {
      try {
        const active = await getActiveHand();
        if (!mounted) return;
        if (active) {
          applyGame(active);
        } else {
          applyGame({
            ...emptyState(mountBalance),
            message:
              mountBalance >= MIN_BET
                ? "Elige tu apuesta para empezar."
                : `Sin fichas para apostar. Recibe ${RESCUE_BALANCE} fichas de rescate y sigue jugando.`,
          });
        }
        const [h, t] = await Promise.all([getHistory(8), getTransactions(8)]);
        if (mounted) {
          setHistory(h);
          setTxs(t);
        }
      } catch {
        if (mounted) setGame((g) => ({ ...g, message: "Error al cargar la partida. Recarga la página." }));
      } finally {
        if (mounted) setReady(true);
      }
    })();
    return () => {
      mounted = false;
      if (revealTimerRef.current) clearTimeout(revealTimerRef.current);
    };
    // Solo al montar: el saldo del servidor cambia en cada jugada y no debe recargar la mesa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selectedBet = Math.max(MIN_BET, Math.min(betAmount, game.balance));

  const dealerValue = useMemo(() => {
    if (!game.dealerCards.length) return null;
    const visible =
      game.phase === "playerTurn" || game.phase === "insurance"
        ? game.dealerCards.filter((c) => c.faceUp !== false)
        : game.dealerCards;
    return handValue(visible);
  }, [game.dealerCards, game.phase]);

  const canBet = ready && !pending && revealDone && game.phase === "betting" && game.balance >= MIN_BET;
  const canAct = ready && !pending && revealDone && game.phase === "playerTurn" && !!game.sessionId;
  const canInsurance = ready && !pending && revealDone && game.phase === "insurance" && !!game.sessionId;
  const canNext = ready && !pending && revealDone && game.phase === "settled";
  const needsRescue = ready && !pending && revealDone && game.balance < MIN_BET;
  const insuranceCost = Math.floor((game.hands[0]?.bet ?? 0) / 2);

  function runAction(fn: () => Promise<PublicGameState>) {
    setError(null);
    const prev = gameRef.current;
    startTransition(async () => {
      try {
        const next = await fn();
        applyGame(next);
        animateTransition(prev, next);
        if (next.phase === "settled") await refreshLists();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Error al procesar la jugada.");
      }
    });
  }

  function onDeal() {
    if (selectedBet > game.balance) return;
    playChip();
    runAction(() => startHand(selectedBet));
  }
  function onHit() {
    if (game.sessionId) runAction(() => hitHand(game.sessionId!));
  }
  function onStand() {
    if (game.sessionId) runAction(() => standHand(game.sessionId!));
  }
  function onDouble() {
    if (game.sessionId) {
      playChip();
      runAction(() => doubleHand(game.sessionId!));
    }
  }
  function onSplit() {
    if (game.sessionId) {
      playChip();
      runAction(() => splitHand(game.sessionId!));
    }
  }
  function onSurrender() {
    if (game.sessionId) runAction(() => surrenderHand(game.sessionId!));
  }
  function onInsurance(take: boolean) {
    if (game.sessionId) {
      if (take) playChip();
      runAction(() => insuranceHand(game.sessionId!, take));
    }
  }
  function onNewRound() {
    setError(null);
    cancelReveal();
    const g = gameRef.current;
    applyGame({
      ...g,
      hands: [],
      activeHand: 0,
      dealerCards: [],
      bet: 0,
      phase: "betting",
      result: null,
      sessionId: null,
      canDouble: false,
      canSplit: false,
      canSurrender: false,
      insurancePending: false,
      insuranceBet: 0,
      netPayout: 0,
      message:
        g.balance >= MIN_BET
          ? "Elige tu apuesta para la siguiente mano."
          : `Sin fichas para apostar. Recibe ${RESCUE_BALANCE} fichas de rescate y sigue jugando.`,
    });
    setFlight((f) => ({ batch: f.batch + 1, delays: {} }));
  }
  function onRescue() {
    setError(null);
    cancelReveal();
    playChip();
    startTransition(async () => {
      try {
        const res = await requestRescue();
        applyGame({
          ...emptyState(res.balance),
          message: `Rescate recibido: +${formatChips(res.amount)} fichas. ¡A jugar!`,
        });
        setFlight((f) => ({ batch: f.batch + 1, delays: {} }));
        setBetAmount(Math.min(25, res.balance));
        await refreshLists();
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "No se pudo solicitar el rescate.");
      }
    });
  }

  function setBet(value: number) {
    if (!canBet || !Number.isFinite(value)) return;
    setBetAmount(Math.max(MIN_BET, Math.min(Math.floor(value), game.balance)));
  }
  function addChip(v: number) {
    if (!canBet) return;
    playChip();
    setBetAmount(Math.min(selectedBet + v, game.balance));
  }

  const rescueButton = (
    <button
      onClick={onRescue}
      disabled={pending}
      className="rounded-xl border border-emerald-300/40 bg-emerald-500 px-4 py-2 text-sm font-bold text-white shadow-[0_6px_20px_rgba(16,185,129,0.3)] transition hover:bg-emerald-400 disabled:opacity-50"
    >
      Rescate +{RESCUE_BALANCE} fichas
    </button>
  );

  return (
    <div
      onPointerDown={unlockSound}
      className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-5 px-4 py-5 sm:px-6"
    >
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <LogoMark />
          <span className="hidden md:inline-block rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted">
            Fichas ficticias · Solo entretenimiento
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 rounded-2xl border border-gold/30 bg-gradient-to-br from-gold/15 to-gold/5 px-4 py-2 shadow-[0_8px_24px_rgba(0,0,0,0.25)]">
            <Image
              src="/FichaUniversal.png"
              alt="Ficha"
              width={40}
              height={40}
              loading="eager"
              className="h-10 w-10 drop-shadow-[0_4px_10px_rgba(0,0,0,0.4)]"
            />
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-[0.2em] text-gold-soft/80">Saldo</div>
              <div key={game.balance} className="animate-pop text-xl font-black leading-tight text-gold">
                {formatChips(game.balance)}
              </div>
              <div className="text-[11px] font-medium text-gold-soft">fichas · {username}</div>
            </div>
          </div>
          {needsRescue && rescueButton}
          <SoundToggle />
          <AuthHeader username={username} />
        </div>
      </header>

      <main className="grid flex-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_340px]">
        {/* Mesa de blackjack */}
        <section className="casino-rail table-sheen relative rounded-[36px] p-3 sm:rounded-[120px] sm:p-4">
          {canNext && (game.result === "win" || game.result === "blackjack") && (
            <div className="felt-glow-win pointer-events-none absolute inset-3 rounded-[28px] sm:inset-4 sm:rounded-[108px]" />
          )}
          <div className="casino-felt relative flex min-h-[570px] flex-col justify-between gap-3 overflow-hidden rounded-[28px] px-4 py-5 sm:min-h-[620px] sm:rounded-[108px] sm:px-10 sm:py-7">
            {/* Inscripción superior en arco */}
            <svg viewBox="0 0 600 70" className="pointer-events-none absolute inset-x-0 top-1 h-14 w-full opacity-70" aria-hidden="true">
              <defs>
                <path id="allin-arc-top" d="M 40 66 Q 300 -8 560 66" />
              </defs>
              <text fill="#f7d98a" fontSize="13" fontWeight="700" letterSpacing="4" fontFamily="sans-serif">
                <textPath href="#allin-arc-top" startOffset="50%" textAnchor="middle">
                  BLACKJACK PAYS 3 TO 2
                </textPath>
              </text>
            </svg>

            {/* Zapatilla del croupier: origen de todas las cartas repartidas */}
            <div
              ref={shoeRef}
              className="pointer-events-none absolute right-4 top-4 z-20 flex flex-col items-center gap-1.5 sm:right-8 sm:top-5"
              aria-hidden="true"
            >
              <div
                key={flight.batch}
                className={`shoe-stack relative h-[62px] w-[44px] rounded-lg border border-[#c9a24a]/60 bg-[#142b52] sm:h-[70px] sm:w-[50px] ${
                  flight.batch > 0 ? "shoe-deal" : ""
                }`}
              >
                <div className="absolute inset-[4px] rounded-md border border-[#f2c14e]/40 bg-[repeating-linear-gradient(45deg,#173864,#173864_6px,#1c4070_6px,#1c4070_12px)]" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="flex h-7 w-7 items-center justify-center rounded-full border border-gold/70 bg-[#102544]/90 text-xs font-black text-gold">
                    A
                  </div>
                </div>
              </div>
              <span className="rounded-full bg-black/35 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-gold-soft/80">
                Croupier
              </span>
            </div>

            {/* Banca */}
            <div className="relative z-10 flex flex-col items-center gap-2 pt-7 sm:pt-8">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.28em] text-emerald-100/75">Banca</span>
                {dealerValue && game.dealerCards.length > 0 && revealDone && (
                  <span className="animate-pop rounded-full border border-white/15 bg-black/30 px-2.5 py-0.5 text-sm font-bold text-white">
                    {dealerValue.total}{(game.phase === "playerTurn" || game.phase === "insurance") ? " + ?" : ""}
                  </span>
                )}
              </div>
              <CardFan cards={game.dealerCards} hiddenHole zone="dealer" shoeRef={shoeRef} flight={flight} />
            </div>

            {/* Centro: círculo de apuesta + placa de estado */}
            <div className="relative z-10 flex flex-col items-center gap-3">
              {game.bet > 0 && (
                <div className="felt-center-mark flex h-[74px] w-[74px] flex-col items-center justify-center rounded-full sm:h-[84px] sm:w-[84px]">
                  <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-gold-soft/80">Apuesta</span>
                  <span className="text-lg font-black text-gold sm:text-xl">{formatChips(game.bet)}</span>
                </div>
              )}

              {canInsurance && (
                <div className="animate-pop flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-gold/40 bg-black/40 px-4 py-2.5 backdrop-blur-sm">
                  <span className="text-sm font-semibold text-gold-soft">¿Seguro contra Blackjack?</span>
                  <button
                    onClick={() => onInsurance(true)}
                    disabled={insuranceCost > game.balance}
                    className="rounded-lg bg-gold px-3 py-1.5 text-xs font-bold text-[#1a1408] transition hover:bg-gold-soft disabled:opacity-40"
                  >
                    Sí ({insuranceCost})
                  </button>
                  <button
                    onClick={() => onInsurance(false)}
                    className="rounded-lg border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-white/20"
                  >
                    No
                  </button>
                </div>
              )}

              <div
                key={`${game.sessionId ?? "idle"}-${game.phase}-${game.result}-${revealDone}`}
                className={`animate-result flex min-h-[76px] w-full max-w-xl flex-col items-center justify-center gap-1 rounded-2xl border px-4 py-2.5 text-center backdrop-blur-sm ${
                  canNext
                    ? "border-gold/25 bg-black/35"
                    : "border-white/10 bg-black/15"
                }`}
              >
                {pending ? (
                  <p className="text-sm font-medium text-emerald-50">Procesando jugada...</p>
                ) : !revealDone ? (
                  <p className="flex items-center gap-2 text-sm font-medium text-gold-soft">
                    <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-gold" />
                    {revealLabel}
                  </p>
                ) : canNext && game.result ? (
                  <>
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      <span className={`text-lg font-black tracking-wide sm:text-xl ${resultTextClass(game.result)}`}>
                        {resultHeadline(game.result)}
                      </span>
                      <span
                        className={`rounded-full border px-2.5 py-0.5 text-xs font-bold ${
                          game.netPayout > 0
                            ? "border-emerald-300/30 bg-emerald-400/20 text-emerald-200"
                            : game.netPayout < 0
                              ? "border-rose-300/30 bg-rose-400/20 text-rose-200"
                              : "border-white/20 bg-white/10 text-white/80"
                        }`}
                      >
                        {game.netPayout > 0 ? "+" : ""}{formatChips(game.netPayout)} fichas
                      </span>
                    </div>
                    <p className="text-xs text-emerald-50/80 sm:text-sm">{game.message}</p>
                  </>
                ) : (
                  <p className="text-sm font-medium text-emerald-50 sm:text-base">{game.message}</p>
                )}
              </div>
            </div>

            {/* Manos del jugador */}
            <div className="relative z-10 flex flex-wrap items-end justify-center gap-3 pb-6 sm:gap-5 sm:pb-7">
              {game.hands.length === 0 ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="flex min-h-[110px] items-center gap-3 sm:min-h-[128px]">
                    <EmptyCardSlot /><EmptyCardSlot />
                  </div>
                  <span className="text-[11px] font-bold uppercase tracking-[0.26em] text-emerald-100/70">Tú</span>
                </div>
              ) : (
                game.hands.map((h, hi) => {
                  const hv = handValue(h.cards);
                  const isActive = game.phase === "playerTurn" && hi === game.activeHand;
                  return (
                    <div
                      key={`hand-${hi}`}
                      className={`flex flex-col items-center gap-2 rounded-2xl p-2.5 transition-all sm:p-3 ${
                        isActive ? "active-hand-glow" : "bg-black/10"
                      }`}
                    >
                      <div className="flex items-center gap-1.5">
                        {game.hands.length > 1 && (
                          <span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-100/80">
                            Mano {hi + 1}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full border border-gold/25 bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-gold-soft">
                          <Image src="/FichaUniversal.png" alt="" width={13} height={13} className="h-3.5 w-3.5" />
                          {formatChips(h.bet)}
                        </span>
                        {h.result && (
                          <span className={`animate-pop rounded-full border px-2 py-0.5 text-[11px] font-bold ${resultBadgeClass(h.result)}`}>
                            {resultLabel(h.result)}
                          </span>
                        )}
                      </div>
                      <CardFan cards={h.cards} zone="hand" handIndex={hi} shoeRef={shoeRef} flight={flight} />
                      <div className="flex items-center gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-[0.18em] text-emerald-100/75">
                          {isActive ? "Tu turno" : "Tú"}
                        </span>
                        <span className="rounded-full bg-black/30 px-2.5 py-0.5 text-sm font-bold text-white">
                          {hv.total}{hv.soft ? " suave" : ""}{hv.bust ? " · pasada" : ""}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Inscripción inferior */}
            <svg viewBox="0 0 600 44" className="pointer-events-none absolute inset-x-0 bottom-1 h-10 w-full opacity-60" aria-hidden="true">
              <defs>
                <path id="allin-arc-bottom" d="M 90 6 Q 300 62 510 6" />
              </defs>
              <text fill="#f7d98a" fontSize="11" fontWeight="700" letterSpacing="3" fontFamily="sans-serif">
                <textPath href="#allin-arc-bottom" startOffset="50%" textAnchor="middle">
                  DEALER STANDS ON ALL 17s · INSURANCE PAYS 2 TO 1
                </textPath>
              </text>
            </svg>
          </div>
        </section>

        {/* Panel lateral */}
        <aside className="flex flex-col gap-4">
          <div className="rounded-3xl border border-white/10 bg-panel p-5 shadow-[0_14px_40px_rgba(0,0,0,0.3)]">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold uppercase tracking-[0.2em] text-muted">Tu apuesta</h2>
              <span className="text-[11px] text-muted/70">Mín. {MIN_BET}</span>
            </div>

            <div className="mt-4 flex items-center gap-3">
              <Image src="/FichaUniversal.png" alt="" width={44} height={44} className="h-11 w-11 drop-shadow-[0_6px_12px_rgba(0,0,0,0.35)]" />
              <div>
                <label htmlFor="bet-input" className="sr-only">Importe de la apuesta</label>
                <input
                  id="bet-input"
                  type="number"
                  inputMode="numeric"
                  min={MIN_BET}
                  max={game.balance}
                  step={1}
                  value={canBet ? selectedBet : game.bet}
                  onChange={(e) => setBet(Number(e.target.value))}
                  onFocus={(e) => e.currentTarget.select()}
                  disabled={!canBet}
                  className="w-28 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-3xl font-black text-white outline-none focus:border-gold/60 disabled:border-transparent disabled:bg-transparent disabled:opacity-100"
                />
                <span className="ml-2 text-sm text-muted">fichas</span>
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-muted/70">
              Máximo: todo tu saldo ({formatChips(game.balance)} fichas)
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {CHIPS.map((chip) => (
                <button
                  key={chip.value}
                  onClick={() => addChip(chip.value)}
                  disabled={!canBet || selectedBet + chip.value > game.balance}
                  className="animate-chip-tap relative rounded-full transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-35 disabled:hover:scale-100"
                  title={`Añadir ${chip.value} fichas`}
                >
                  <Image
                    src={chip.img}
                    alt={`+${chip.value}`}
                    width={56}
                    height={56}
                    className="h-11 w-11 drop-shadow-[0_5px_9px_rgba(0,0,0,0.4)] sm:h-12 sm:w-12"
                  />
                  <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-black/75 px-1.5 py-0.5 text-[10px] font-semibold text-white/90">
                    +{chip.value}
                  </span>
                </button>
              ))}
            </div>

            <div className="mt-4 flex gap-2">
              <button onClick={() => canBet && (playChip(), setBetAmount(MIN_BET))} disabled={!canBet} className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs text-muted transition hover:bg-white/10 disabled:opacity-35">Limpiar</button>
              <button onClick={() => canBet && (playChip(), setBetAmount(Math.max(MIN_BET, Math.floor(game.balance / 2))))} disabled={!canBet} className="flex-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1.5 text-xs text-muted transition hover:bg-white/10 disabled:opacity-35">1/2</button>
              <button onClick={() => canBet && (playChip(), setBetAmount(game.balance))} disabled={!canBet} className="flex-1 rounded-lg border border-gold/30 bg-gold/10 px-2 py-1.5 text-xs font-bold text-gold transition hover:bg-gold/20 disabled:opacity-35">All-in</button>
            </div>

            {error && (
              <p role="alert" className="mt-4 rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">
                {error}
              </p>
            )}

            <div className="mt-5 flex flex-col gap-2">
              {canBet && (
                <button
                  onClick={onDeal}
                  disabled={pending}
                  className="w-full rounded-xl bg-gradient-to-b from-gold-soft to-gold px-4 py-3 text-base font-black text-[#1a1408] shadow-[0_6px_20px_rgba(242,193,78,0.25)] transition hover:brightness-105 disabled:opacity-40"
                >
                  Repartir cartas
                </button>
              )}
              {canInsurance && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => onInsurance(true)}
                    disabled={insuranceCost > game.balance}
                    className="rounded-xl bg-gold px-3 py-2.5 text-sm font-bold text-[#1a1408] transition hover:bg-gold-soft disabled:opacity-40"
                  >
                    Seguro ({insuranceCost})
                  </button>
                  <button
                    onClick={() => onInsurance(false)}
                    className="rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-sm font-bold text-white transition hover:bg-white/15"
                  >
                    Sin seguro
                  </button>
                </div>
              )}
              {canAct && (
                <>
                  <div className="grid grid-cols-2 gap-2">
                    <button onClick={onHit} className="rounded-xl bg-white px-3 py-3 text-sm font-bold text-[#111827] transition hover:bg-gray-100">Pedir</button>
                    <button onClick={onStand} className="rounded-xl border border-white/15 bg-white/10 px-3 py-3 text-sm font-bold text-white transition hover:bg-white/15">Plantarse</button>
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      onClick={onDouble}
                      disabled={!game.canDouble || game.balance < (game.hands[game.activeHand]?.bet ?? 0)}
                      className="rounded-xl border border-gold/30 bg-gold/10 px-2 py-2 text-xs font-bold text-gold transition hover:bg-gold/20 disabled:opacity-35"
                      title="Dobla la apuesta, recibe 1 carta y te plantas"
                    >
                      Doblar
                    </button>
                    <button
                      onClick={onSplit}
                      disabled={!game.canSplit}
                      className="rounded-xl border border-sky-400/30 bg-sky-400/10 px-2 py-2 text-xs font-bold text-sky-200 transition hover:bg-sky-400/20 disabled:opacity-35"
                      title="Divide un par en dos manos con la misma apuesta"
                    >
                      Dividir
                    </button>
                    <button
                      onClick={onSurrender}
                      disabled={!game.canSurrender}
                      className="rounded-xl border border-rose-400/30 bg-rose-400/10 px-2 py-2 text-xs font-bold text-rose-200 transition hover:bg-rose-400/20 disabled:opacity-35"
                      title="Ríndete y recupera la mitad de la apuesta"
                    >
                      Rendirse
                    </button>
                  </div>
                </>
              )}
              {canNext && (
                <button onClick={onNewRound} className="w-full rounded-xl bg-gradient-to-b from-gold-soft to-gold px-4 py-3 text-base font-black text-[#1a1408] shadow-[0_6px_20px_rgba(242,193,78,0.25)] transition hover:brightness-105">
                  Nueva mano
                </button>
              )}
              {needsRescue && (
                <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-3 text-center">
                  <p className="text-xs text-emerald-100/80">
                    Te quedaste sin fichas para apostar.
                  </p>
                  <div className="mt-2">{rescueButton}</div>
                </div>
              )}
            </div>
          </div>

          {/* Pestañas de historial / movimientos / reglas */}
          <div className="rounded-3xl border border-white/10 bg-panel/70 p-4">
            <div className="grid grid-cols-3 gap-1 rounded-xl bg-black/25 p-1 text-xs">
              {([
                ["history", "Manos"],
                ["txs", "Fichas"],
                ["rules", "Reglas"],
              ] as const).map(([key, label]) => (
                <button
                  key={key}
                  onClick={() => setTab(key)}
                  className={`rounded-lg px-2 py-1.5 font-semibold transition ${
                    tab === key ? "bg-white/10 text-white shadow-sm" : "text-muted hover:text-white"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="mt-3 min-h-[132px] text-sm text-muted">
              {tab === "history" && (
                history.length === 0 ? (
                  <p className="text-muted/80">Aún no hay manos jugadas.</p>
                ) : (
                  <ul className="space-y-2">
                    {history.map((h) => (
                      <li key={h.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="inline-flex items-center gap-1.5">
                          <Image src="/FichaUniversal.png" alt="" width={14} height={14} className="h-3.5 w-3.5" />
                          {formatChips(h.bet)}
                        </span>
                        <span className={resultTextClass(h.result)}>{resultLabel(h.result)}</span>
                        <span className={h.payout > 0 ? "text-emerald-300" : h.payout < 0 ? "text-rose-300" : "text-white/70"}>
                          {h.payout > 0 ? "+" : ""}{h.payout}
                        </span>
                      </li>
                    ))}
                  </ul>
                )
              )}
              {tab === "txs" && (
                txs.length === 0 ? (
                  <p className="text-muted/80">Sin movimientos todavía.</p>
                ) : (
                  <ul className="space-y-2">
                    {txs.map((t) => (
                      <li key={t.id} className="flex items-center justify-between gap-2 text-xs">
                        <span className="truncate">{t.note ?? t.type}</span>
                        <span className={t.amount > 0 ? "shrink-0 font-semibold text-emerald-300" : "shrink-0 font-semibold text-rose-300"}>
                          {t.amount > 0 ? "+" : ""}{formatChips(t.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )
              )}
              {tab === "rules" && (
                <ul className="space-y-2 pl-4 text-xs list-disc marker:text-gold/70">
                  <li>Apuesta mínima {MIN_BET} fichas y máximo todo tu saldo.</li>
                  <li>Acércate a 21 sin pasarte; la banca se planta en 17.</li>
                  <li><span className="text-white/85">Doblar</span>: duplica y recibes 1 carta.</li>
                  <li><span className="text-white/85">Dividir</span>: pares en hasta 4 manos.</li>
                  <li><span className="text-white/85">Rendirse</span>: recuperas la mitad.</li>
                  <li><span className="text-white/85">Seguro</span> con As de la banca (paga 2:1).</li>
                  <li>Blackjack paga 3:2. Si bajas de {MIN_BET}, rescate de {RESCUE_BALANCE} fichas.</li>
                </ul>
              )}
            </div>
          </div>
        </aside>
      </main>

      <footer className="pb-1 text-center text-xs text-muted/70">
        All In — proyecto de entretenimiento. Fichas ficticias, sin dinero real.
      </footer>
    </div>
  );
}
