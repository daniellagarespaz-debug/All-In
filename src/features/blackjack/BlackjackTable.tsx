"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import { CardView, EmptyCardSlot } from "@/components/CardView";
import { LogoMark } from "@/components/Logo";
import { AuthHeader } from "@/components/AuthHeader";
import { handValue } from "@/engine/blackjack/rules";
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
const RESCUE_BALANCE = 50;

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
  if (r === "win" || r === "blackjack") return "bg-emerald-400/20 text-emerald-200";
  if (r === "lose" || r === "surrender") return "bg-rose-400/20 text-rose-200";
  return "bg-white/10 text-white/80";
}

function resultTextClass(r: string | null) {
  if (r === "win" || r === "blackjack") return "text-emerald-300";
  if (r === "lose" || r === "surrender") return "text-rose-300";
  return "text-gold-soft";
}

function formatCooldown(iso: string | null) {
  if (!iso) return "";
  const ms = Math.max(0, new Date(iso).getTime() - Date.now());
  const hours = Math.ceil(ms / (60 * 60 * 1000));
  return `Disponible en ${hours} h`;
}

export function BlackjackTable({
  username,
  initialBalance,
  initialCanRescue,
  initialRescueAvailableAt,
}: {
  username: string;
  initialBalance: number;
  initialCanRescue: boolean;
  initialRescueAvailableAt: string | null;
}) {
  const [game, setGame] = useState<PublicGameState>(emptyState(initialBalance));
  const [betAmount, setBetAmount] = useState(Math.min(25, Math.max(MIN_BET, initialBalance)));
  const [ready, setReady] = useState(false);
  const [pending, startTransition] = useTransition();
  const [history, setHistory] = useState<HistoryItem[]>([]);
  const [txs, setTxs] = useState<TransactionItem[]>([]);
  const [canRescue, setCanRescue] = useState(initialCanRescue);
  const [rescueAvailableAt, setRescueAvailableAt] = useState(initialRescueAvailableAt);
  const [dealKey, setDealKey] = useState(0);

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
    let mounted = true;
    (async () => {
      try {
        const active = await getActiveHand();
        if (!mounted) return;
        if (active) {
          setGame(active);
        } else {
          setGame({
            ...emptyState(initialBalance),
            message:
              initialBalance >= MIN_BET
                ? "Elige tu apuesta para empezar."
                : "Sin fichas para apostar. Solicita el rescate para seguir jugando.",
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
    };
  }, [initialBalance]);

  const selectedBet = Math.max(MIN_BET, Math.min(betAmount, game.balance));

  const dealerValue = useMemo(() => {
    if (!game.dealerCards.length) return null;
    const visible =
      game.phase === "playerTurn" || game.phase === "insurance"
        ? game.dealerCards.filter((c) => c.faceUp !== false)
        : game.dealerCards;
    return handValue(visible);
  }, [game.dealerCards, game.phase]);

  const canBet = ready && !pending && game.phase === "betting" && game.balance >= MIN_BET;
  const canAct = ready && !pending && game.phase === "playerTurn" && !!game.sessionId;
  const canInsurance = ready && !pending && game.phase === "insurance" && !!game.sessionId;
  const canNext = ready && !pending && game.phase === "settled";
  const broke = ready && game.balance < MIN_BET;

  function runAction(fn: () => Promise<PublicGameState>, animateDeal = false) {
    startTransition(async () => {
      try {
        const next = await fn();
        setGame(next);
        if (animateDeal) setDealKey((k) => k + 1);
        if (next.phase === "settled") await refreshLists();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Error al procesar la jugada.";
        setGame((prev) => ({ ...prev, message: msg }));
      }
    });
  }

  function onDeal() {
    if (selectedBet > game.balance) return;
    runAction(() => startHand(selectedBet), true);
  }
  function onHit() {
    if (game.sessionId) runAction(() => hitHand(game.sessionId!), true);
  }
  function onStand() {
    if (game.sessionId) runAction(() => standHand(game.sessionId!));
  }
  function onDouble() {
    if (game.sessionId) runAction(() => doubleHand(game.sessionId!), true);
  }
  function onSplit() {
    if (game.sessionId) runAction(() => splitHand(game.sessionId!), true);
  }
  function onSurrender() {
    if (game.sessionId) runAction(() => surrenderHand(game.sessionId!));
  }
  function onInsurance(take: boolean) {
    if (game.sessionId) runAction(() => insuranceHand(game.sessionId!, take));
  }
  function onNewRound() {
    setGame((g) => ({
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
          : "Sin fichas para apostar. Solicita el rescate para seguir jugando.",
    }));
  }
  function onRescue() {
    startTransition(async () => {
      try {
        const res = await requestRescue();
        setGame(() => ({
          ...emptyState(res.balance),
          message: `Rescate: ahora tienes ${formatChips(res.balance)} fichas. ¡A jugar!`,
        }));
        setBetAmount(Math.min(25, res.balance));
        setCanRescue(false);
        setRescueAvailableAt(res.rescueAvailableAt);
        await refreshLists();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "No se pudo solicitar el rescate.";
        setGame((prev) => ({ ...prev, message: msg }));
      }
    });
  }

  function setBet(value: number) {
    if (!canBet) return;
    if (!Number.isFinite(value)) return;
    setBetAmount(Math.max(MIN_BET, Math.min(Math.floor(value), game.balance)));
  }
  function addChip(v: number) {
    if (!canBet) return;
    setBetAmount(Math.min(selectedBet + v, game.balance));
  }
  function clearBet() { if (canBet) setBetAmount(MIN_BET); }
  function halfBet() { if (canBet) setBetAmount(Math.max(MIN_BET, Math.floor(game.balance / 2))); }
  function allIn() { if (canBet) setBetAmount(game.balance); }

  const insuranceCost = Math.floor((game.hands[0]?.bet ?? 0) / 2);

  const rescuePanel = (
    <div className="rounded-2xl border border-emerald-400/25 bg-emerald-500/10 p-4 text-xs text-emerald-100">
      <div className="font-semibold text-emerald-200">Rescate de {RESCUE_BALANCE} fichas</div>
      <p className="mt-1 text-emerald-100/75">
        Disponible solo cuando tienes menos de {MIN_BET} fichas, una vez cada 24 horas.
      </p>
      {canRescue ? (
        <button
          onClick={onRescue}
          disabled={pending}
          className="mt-3 w-full rounded-xl bg-emerald-500 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-emerald-400 disabled:opacity-50"
        >
          Solicitar rescate (+{formatChips(RESCUE_BALANCE - game.balance)})
        </button>
      ) : (
        <p className="mt-3 font-semibold text-emerald-200/90">
          {formatCooldown(rescueAvailableAt) || "No disponible ahora mismo"}
        </p>
      )}
    </div>
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <LogoMark />
          <span className="hidden sm:inline-block rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted">
            Dinero ficticio · Solo entretenimiento
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-3 rounded-xl border border-gold/30 bg-gold/10 px-4 py-2">
            <Image
              src="/FichaUniversal.png"
              alt="Ficha"
              width={40}
              height={40}
              className="h-10 w-10 drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]"
            />
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-[0.2em] text-gold-soft/80">Saldo</div>
              <div key={game.balance} className="animate-pop text-lg font-bold leading-tight text-gold">
                {formatChips(game.balance)}
              </div>
              <div className="text-[11px] font-medium text-gold-soft">fichas · {username}</div>
            </div>
          </div>
          <AuthHeader username={username} />
        </div>
      </header>

      <main className="grid flex-1 gap-5 lg:grid-cols-[1fr_320px]">
        <section className="table-sheen relative overflow-hidden rounded-3xl border border-emerald-900/60 bg-[radial-gradient(ellipse_90%_70%_at_50%_30%,#1a7a58_0%,#0f5a40_45%,#0a3f2e_100%)] p-5 shadow-[0_20px_60px_rgba(0,0,0,0.4)] sm:p-8">
          <div className="pointer-events-none absolute inset-0 rounded-3xl ring-1 ring-inset ring-white/10" />
          <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />
          <div className="pointer-events-none absolute -left-10 -top-10 h-40 w-40 rounded-full bg-emerald-300/10 blur-2xl" />
          <div className="pointer-events-none absolute -bottom-10 -right-10 h-40 w-40 rounded-full bg-black/20 blur-2xl" />
          {canNext && (game.result === "win" || game.result === "blackjack") && (
            <div className="felt-glow-win pointer-events-none absolute inset-0 rounded-3xl" />
          )}

          <div className="relative flex min-h-[440px] flex-col justify-between gap-6">
            {/* Banca */}
            <div className="flex flex-col items-center gap-3">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium tracking-wide text-emerald-100/80">Banca</span>
                {dealerValue && game.dealerCards.length > 0 && (
                  <span className="animate-pop rounded-full bg-black/25 px-2.5 py-0.5 text-sm font-semibold text-white">
                    {dealerValue.total}
                    {(game.phase === "playerTurn" || game.phase === "insurance") ? " + ?" : ""}
                  </span>
                )}
              </div>
              <div className="flex min-h-[128px] items-center gap-3">
                {game.dealerCards.length === 0 ? (
                  <><EmptyCardSlot /><EmptyCardSlot /></>
                ) : (
                  game.dealerCards.map((card, i) => (
                    <div
                      key={`${dealKey}-d-${i}-${card.rank}-${card.suit}`}
                      className="animate-deal"
                      style={{ marginLeft: i === 0 ? 0 : -18, animationDelay: `${i * 110}ms` }}
                    >
                      <CardView card={card} hidden={card.faceUp === false} />
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Centro: seguro, mensaje y resultado */}
            <div className="flex flex-col items-center gap-2 py-1 text-center">
              {game.bet > 0 && (
                <div className="flex items-center gap-2 rounded-full border border-gold/30 bg-black/25 px-4 py-1.5 text-sm text-gold-soft">
                  <Image src="/FichaUniversal.png" alt="" width={20} height={20} className="h-5 w-5" />
                  <span>Apuesta total: <span className="font-semibold text-gold">{formatChips(game.bet)}</span></span>
                </div>
              )}
              {canInsurance && (
                <div className="animate-pop mt-1 flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-gold/40 bg-black/35 p-3">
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
              <p className={`min-h-[28px] text-base font-medium sm:text-lg ${canNext ? resultTextClass(game.result) : "text-emerald-50"}`}>
                {pending ? "Procesando..." : game.message}
              </p>
              {canNext && game.result && (
                <div key={`${game.sessionId}-${game.balance}`} className="relative flex items-center gap-2">
                  <span className={`animate-pop rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${resultBadgeClass(game.result)}`}>
                    {resultLabel(game.result)}
                    {game.netPayout !== 0 ? ` · ${game.netPayout > 0 ? "+" : ""}${game.netPayout}` : ""}
                  </span>
                  {game.netPayout !== 0 && (
                    <span
                      className={`animate-float-up pointer-events-none absolute -top-2 text-sm font-bold ${
                        game.netPayout > 0 ? "text-emerald-300" : "text-rose-300"
                      }`}
                    >
                      {game.netPayout > 0 ? "+" : ""}{game.netPayout} fichas
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Manos del jugador */}
            <div className="flex flex-wrap items-end justify-center gap-4">
              {game.hands.length === 0 ? (
                <div className="flex flex-col items-center gap-3">
                  <div className="flex min-h-[128px] items-center gap-3">
                    <EmptyCardSlot /><EmptyCardSlot />
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-sm font-medium tracking-wide text-emerald-100/80">Tú</span>
                  </div>
                </div>
              ) : (
                game.hands.map((h, hi) => {
                  const hv = handValue(h.cards);
                  const isActive = game.phase === "playerTurn" && hi === game.activeHand;
                  return (
                    <div
                      key={`${dealKey}-hand-${hi}`}
                      className={`flex flex-col items-center gap-2 rounded-2xl p-3 transition-all ${
                        isActive ? "active-hand-glow bg-white/8" : "bg-black/10 opacity-90"
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        {game.hands.length > 1 && (
                          <span className="rounded-full bg-black/30 px-2 py-0.5 text-[11px] font-semibold text-emerald-100/80">
                            Mano {hi + 1}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full border border-gold/25 bg-black/25 px-2 py-0.5 text-[11px] font-semibold text-gold-soft">
                          <Image src="/FichaUniversal.png" alt="" width={13} height={13} className="h-3.5 w-3.5" />
                          {formatChips(h.bet)}
                        </span>
                        {h.result && (
                          <span className={`animate-pop rounded-full px-2 py-0.5 text-[11px] font-bold ${resultBadgeClass(h.result)}`}>
                            {resultLabel(h.result)}
                          </span>
                        )}
                      </div>
                      <div className="flex min-h-[128px] items-center gap-3">
                        {h.cards.map((card, ci) => (
                          <div
                            key={`${dealKey}-p-${hi}-${ci}-${card.rank}-${card.suit}`}
                            className="animate-deal"
                            style={{ marginLeft: ci === 0 ? 0 : -18, animationDelay: `${(hi * 2 + ci) * 100}ms` }}
                          >
                            <CardView card={card} />
                          </div>
                        ))}
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-sm font-medium tracking-wide text-emerald-100/80">
                          {isActive ? "Tu turno" : "Tú"}
                        </span>
                        <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-sm font-semibold text-white">
                          {hv.total}{hv.soft ? " (suave)" : ""}{hv.bust ? " · pasada" : ""}
                        </span>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </section>

        <aside className="flex flex-col gap-4">
          <div className="rounded-2xl border border-white/10 bg-panel p-5">
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Apuesta</h2>
            <div className="mt-4 flex items-center gap-3">
              <Image src="/FichaUniversal.png" alt="" width={44} height={44} className="h-11 w-11" />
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
                  className="w-28 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-2xl font-bold text-white outline-none focus:border-gold/60 disabled:border-transparent disabled:bg-transparent disabled:opacity-100"
                />
                <span className="ml-2 text-sm text-muted">fichas</span>
              </div>
            </div>
            <p className="mt-1.5 text-[11px] text-muted/70">
              Mínimo {formatChips(MIN_BET)} · Máximo tu saldo ({formatChips(game.balance)})
            </p>
            <div className="mt-4 flex flex-wrap gap-2.5">
              {CHIPS.map((chip) => (
                <button
                  key={chip.value}
                  onClick={() => addChip(chip.value)}
                  disabled={!canBet || selectedBet + chip.value > game.balance}
                  className="animate-chip-tap group relative rounded-full transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
                  title={`Añadir ${chip.value}`}
                >
                  <Image
                    src={chip.img}
                    alt={`+${chip.value}`}
                    width={60}
                    height={60}
                    className="h-12 w-12 drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)] sm:h-14 sm:w-14"
                  />
                  <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white/90">
                    +{chip.value}
                  </span>
                </button>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button onClick={clearBet} disabled={!canBet} className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-muted transition hover:bg-white/10 disabled:opacity-40">Limpiar</button>
              <button onClick={halfBet} disabled={!canBet} className="rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-muted transition hover:bg-white/10 disabled:opacity-40">1/2</button>
              <button onClick={allIn} disabled={!canBet} className="rounded-full border border-gold/30 bg-gold/10 px-3 py-1.5 text-xs font-semibold text-gold transition hover:bg-gold/20 disabled:opacity-40">All-in</button>
            </div>

            <div className="mt-5 flex flex-col gap-2">
              {canBet && (
                <button
                  onClick={onDeal}
                  disabled={pending}
                  className="w-full rounded-xl bg-gold px-4 py-3 text-base font-bold text-[#1a1408] transition hover:bg-gold-soft disabled:opacity-40"
                >
                  Repartir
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
                <button onClick={onNewRound} className="w-full rounded-xl bg-gold px-4 py-3 text-base font-bold text-[#1a1408] transition hover:bg-gold-soft">
                  Nueva mano
                </button>
              )}
            </div>
          </div>

          {broke && rescuePanel}

          <div className="rounded-2xl border border-white/10 bg-panel/60 p-5 text-sm text-muted">
            <h3 className="font-semibold text-white/90">Historial reciente</h3>
            {history.length === 0 ? (
              <p className="mt-3 text-muted/80">Aún no hay manos jugadas.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-muted">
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
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-panel/60 p-5 text-sm text-muted">
            <h3 className="font-semibold text-white/90">Movimientos de fichas</h3>
            {txs.length === 0 ? (
              <p className="mt-3 text-muted/80">Sin movimientos todavía.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {txs.map((t) => (
                  <li key={t.id} className="flex items-center justify-between gap-3 text-xs">
                    <span className="truncate text-muted">{t.note ?? t.type}</span>
                    <span className={t.amount > 0 ? "shrink-0 font-semibold text-emerald-300" : "shrink-0 font-semibold text-rose-300"}>
                      {t.amount > 0 ? "+" : ""}{formatChips(t.amount)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-panel/60 p-5 text-sm text-muted">
            <h3 className="font-semibold text-white/90">Opciones de blackjack</h3>
            <ul className="mt-3 space-y-2 list-disc pl-4 marker:text-gold/70">
              <li>Apuesta mínima de {MIN_BET} fichas y sin límite superior: puedes apostar todo tu saldo.</li>
              <li>Acércate a 21 sin pasarte. La banca pide hasta 17.</li>
              <li><span className="text-white/85">Doblar</span>: duplica la apuesta, recibes 1 carta y te plantas.</li>
              <li><span className="text-white/85">Dividir</span>: separa un par en hasta 4 manos.</li>
              <li><span className="text-white/85">Rendirse</span>: recuperas la mitad con 2 cartas.</li>
              <li><span className="text-white/85">Seguro</span>: si la banca muestra un As, asegúrate por la mitad (paga 2:1).</li>
              <li>Blackjack paga 3 a 2. Si bajas de {MIN_BET} fichas, puedes pedir un rescate de {RESCUE_BALANCE} cada 24 h.</li>
            </ul>
          </div>
        </aside>
      </main>

      <footer className="pb-2 text-center text-xs text-muted/70">
        All In — proyecto de entretenimiento. Sin dinero real.
      </footer>
    </div>
  );
}
