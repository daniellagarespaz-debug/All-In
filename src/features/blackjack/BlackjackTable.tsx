"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Image from "next/image";
import { CardView, EmptyCardSlot } from "@/components/CardView";
import { LogoMark } from "@/components/Logo";
import { handValue } from "@/engine/blackjack/rules";
import type { PublicGameState } from "@/app/actions/blackjack";
import {
  getMe,
  getActiveHand,
  startHand,
  hitHand,
  standHand,
  recharge as rechargeAction,
  getHistory,
} from "@/app/actions/blackjack";

const CHIPS = [
  { value: 10, img: "/Ficha10.png" },
  { value: 25, img: "/Ficha25.png" },
  { value: 50, img: "/Ficha50.png" },
  { value: 100, img: "/Ficha100.png" },
  { value: 250, img: "/Ficha250.png" },
] as const;

const START_BALANCE = 1000;

type HistoryItem = {
  id: string;
  bet: number;
  result: string | null;
  payout: number;
  createdAt: string;
};

function formatChips(n: number) {
  return n.toLocaleString("es-ES");
}

function emptyState(balance = START_BALANCE): PublicGameState {
  return {
    playerCards: [],
    dealerCards: [],
    bet: 0,
    balance,
    phase: "betting",
    result: null,
    message: "Cargando...",
    sessionId: null,
  };
}

function resultLabel(r: string | null) {
  if (r === "blackjack") return "Blackjack";
  if (r === "win") return "Ganada";
  if (r === "lose") return "Perdida";
  if (r === "push") return "Empate";
  return "-";
}

export function BlackjackTable() {
  const [game, setGame] = useState<PublicGameState>(emptyState());
  const [betAmount, setBetAmount] = useState(25);
  const [ready, setReady] = useState(false);
  const [pending, startTransition] = useTransition();
  const [history, setHistory] = useState<HistoryItem[]>([]);

  async function refreshHistory() {
    try {
      const h = await getHistory(8);
      setHistory(h);
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    (async () => {
      try {
        const me = await getMe();
        const active = await getActiveHand();
        if (active) {
          setGame(active);
        } else {
          setGame({
            ...emptyState(me.balance),
            balance: me.balance,
            message: me.balance > 0 ? "Elige tu apuesta para empezar." : "Sin saldo. Recarga para seguir jugando.",
          });
        }
        await refreshHistory();
      } catch {
        setGame((g) => ({ ...g, message: "Error al cargar la partida. Recarga la página." }));
      } finally {
        setReady(true);
      }
    })();
  }, []);

  const playerValue = useMemo(() => (game.playerCards.length ? handValue(game.playerCards) : null), [game.playerCards]);
  const dealerValue = useMemo(() => {
    if (!game.dealerCards.length) return null;
    const visible = game.phase === "playerTurn" ? game.dealerCards.filter((c) => c.faceUp !== false) : game.dealerCards;
    return handValue(visible);
  }, [game.dealerCards, game.phase]);

  const canBet = ready && !pending && game.phase === "betting" && game.balance > 0;
  const canAct = ready && !pending && game.phase === "playerTurn" && !!game.sessionId;
  const canNext = ready && !pending && game.phase === "settled";

  function onDeal() {
    const amount = Math.min(betAmount, game.balance);
    startTransition(async () => {
      try {
        const next = await startHand(amount);
        setGame(next);
        if (next.phase === "settled") await refreshHistory();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Apuesta no válida.";
        setGame((g) => ({ ...g, message: msg }));
      }
    });
  }

  function onHit() {
    if (!game.sessionId) return;
    startTransition(async () => {
      try {
        const next = await hitHand(game.sessionId!);
        setGame(next);
        if (next.phase === "settled") await refreshHistory();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Error";
        setGame((g) => ({ ...g, message: msg }));
      }
    });
  }

  function onStand() {
    if (!game.sessionId) return;
    startTransition(async () => {
      try {
        const next = await standHand(game.sessionId!);
        setGame(next);
        if (next.phase === "settled") await refreshHistory();
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : "Error";
        setGame((g) => ({ ...g, message: msg }));
      }
    });
  }

  function onNewRound() {
    setGame((g) => ({
      ...g,
      playerCards: [],
      dealerCards: [],
      bet: 0,
      phase: "betting",
      result: null,
      sessionId: null,
      message: g.balance > 0 ? "Elige tu apuesta para la siguiente mano." : "Sin saldo. Recarga para seguir jugando.",
    }));
  }

  function onRecharge() {
    startTransition(async () => {
      try {
        const res = await rechargeAction();
        setGame({
          ...emptyState(res.balance),
          balance: res.balance,
          message: "Saldo recargado. ¡A jugar!",
        });
        await refreshHistory();
      } catch {
        setGame((g) => ({ ...g, message: "No se pudo recargar el saldo." }));
      }
    });
  }

  function addChip(v: number) {
    if (!canBet) return;
    setBetAmount((b) => Math.min(b + v, game.balance));
  }
  function clearBet() { setBetAmount(CHIPS[0].value); }

  const resultColor =
    game.result === "win" || game.result === "blackjack"
      ? "text-emerald-300"
      : game.result === "lose"
      ? "text-rose-300"
      : "text-gold-soft";

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-5 px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <LogoMark />
          <span className="hidden sm:inline-block rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted">
            Dinero ficticio · Solo entretenimiento
          </span>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-3 rounded-xl border border-gold/30 bg-gold/10 px-4 py-2">
            <Image src="/FichaUniversal.png" alt="Ficha" width={40} height={40} className="h-10 w-10 drop-shadow-[0_4px_10px_rgba(0,0,0,0.35)]" />
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-[0.2em] text-gold-soft/80">Saldo</div>
              <div className="text-lg font-bold text-gold leading-tight">{formatChips(game.balance)}</div>
              <div className="text-[11px] font-medium text-gold-soft">fichas</div>
            </div>
          </div>
          <button
            onClick={onRecharge}
            disabled={pending}
            className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-muted transition hover:bg-white/10 hover:text-white disabled:opacity-50"
            title="Recargar saldo ficticio"
          >
            Recargar
          </button>
        </div>
      </header>

      <main className="grid flex-1 gap-5 lg:grid-cols-[1fr_320px]">
        <section className="relative overflow-hidden rounded-3xl border border-emerald-900/60 bg-[radial-gradient(ellipse_90%_70%_at_50%_30%,#1a7a58_0%,#0f5a40_45%,#0a3f2e_100%)] p-5 sm:p-8 shadow-[0_20px_60px_rgba(0,0,0,0.4)]">
          <div className="pointer-events-none absolute inset-0 rounded-3xl ring-1 ring-inset ring-white/10" />
          <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-white/25 to-transparent" />

          <div className="relative flex min-h-[420px] flex-col justify-between gap-8">
            <div className="flex flex-col items-center gap-3">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium tracking-wide text-emerald-100/80">Banca</span>
                {dealerValue && game.dealerCards.length > 0 && (
                  <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-sm font-semibold text-white">
                    {dealerValue.total}{game.phase === "playerTurn" ? " + ?" : ""}
                  </span>
                )}
              </div>
              <div className="flex min-h-[128px] items-center gap-3">
                {game.dealerCards.length === 0 ? (
                  <><EmptyCardSlot /><EmptyCardSlot /></>
                ) : (
                  game.dealerCards.map((c, i) => (
                    <div key={i} style={{ marginLeft: i === 0 ? 0 : -18 }}>
                      <CardView card={c} hidden={c.faceUp === false} delay={i * 120} />
                    </div>
                  ))
                )}
              </div>
            </div>

            <div className="flex flex-col items-center gap-2 py-2 text-center">
              {game.bet > 0 && (
                <div className="flex items-center gap-2 rounded-full border border-gold/30 bg-black/25 px-4 py-1.5 text-sm text-gold-soft">
                  <Image src="/FichaUniversal.png" alt="" width={20} height={20} className="h-5 w-5" />
                  <span>Apuesta: <span className="font-semibold text-gold">{formatChips(game.bet)}</span></span>
                </div>
              )}
              <p className={`text-base sm:text-lg font-medium ${canNext ? resultColor : "text-emerald-50"}`}>
                {pending ? "Procesando..." : game.message}
              </p>
              {canNext && game.result && (
                <span className={`mt-1 rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wider ${
                  game.result === "win" || game.result === "blackjack" ? "bg-emerald-400/20 text-emerald-200" :
                  game.result === "lose" ? "bg-rose-400/20 text-rose-200" : "bg-white/10 text-white/80"
                }`}>
                  {game.result === "blackjack" ? "Blackjack" : game.result === "win" ? "Ganaste" : game.result === "lose" ? "Perdiste" : "Empate"}
                </span>
              )}
            </div>

            <div className="flex flex-col items-center gap-3">
              <div className="flex min-h-[128px] items-center gap-3">
                {game.playerCards.length === 0 ? (
                  <><EmptyCardSlot /><EmptyCardSlot /></>
                ) : (
                  game.playerCards.map((c, i) => (
                    <div key={i} style={{ marginLeft: i === 0 ? 0 : -18 }}>
                      <CardView card={c} delay={i * 120} />
                    </div>
                  ))
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium tracking-wide text-emerald-100/80">Tú</span>
                {playerValue && (
                  <span className="rounded-full bg-black/25 px-2.5 py-0.5 text-sm font-semibold text-white">
                    {playerValue.total}{playerValue.soft ? " (suave)" : ""}
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        <aside className="flex flex-col gap-4">
          <div className="rounded-2xl border border-white/10 bg-panel p-5">
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Apuesta</h2>
            <div className="mt-4 flex items-center gap-3">
              <Image src="/FichaUniversal.png" alt="" width={44} height={44} className="h-11 w-11" />
              <div>
                <span className="text-3xl font-bold text-white">{formatChips(canBet ? betAmount : game.bet)}</span>
                <span className="ml-2 text-sm text-muted">fichas</span>
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-3">
              {CHIPS.map((chip) => (
                <button
                  key={chip.value}
                  onClick={() => addChip(chip.value)}
                  disabled={!canBet}
                  className="group relative rounded-full transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:scale-100"
                  title={`Añadir ${chip.value}`}
                >
                  <Image src={chip.img} alt={`+${chip.value}`} width={64} height={64} className="h-14 w-14 sm:h-16 sm:w-16 drop-shadow-[0_6px_10px_rgba(0,0,0,0.35)]" />
                  <span className="pointer-events-none absolute -bottom-1 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold text-white/90">
                    +{chip.value}
                  </span>
                </button>
              ))}
            </div>
            <button
              onClick={clearBet}
              disabled={!canBet}
              className="mt-3 rounded-full border border-white/10 bg-white/5 px-3 py-1.5 text-sm text-muted transition hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Limpiar apuesta
            </button>

            <div className="mt-5 flex flex-col gap-2">
              {canBet && (
                <button
                  onClick={onDeal}
                  disabled={game.balance <= 0 || pending}
                  className="w-full rounded-xl bg-gold px-4 py-3 text-base font-bold text-[#1a1408] transition hover:bg-gold-soft disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Repartir
                </button>
              )}
              {canAct && (
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={onHit}
                    className="rounded-xl bg-white px-4 py-3 text-base font-bold text-[#111827] transition hover:bg-gray-100"
                  >
                    Pedir
                  </button>
                  <button
                    onClick={onStand}
                    className="rounded-xl border border-white/15 bg-white/10 px-4 py-3 text-base font-bold text-white transition hover:bg-white/15"
                  >
                    Plantarse
                  </button>
                </div>
              )}
              {canNext && (
                <button
                  onClick={onNewRound}
                  className="w-full rounded-xl bg-gold px-4 py-3 text-base font-bold text-[#1a1408] transition hover:bg-gold-soft"
                >
                  Nueva mano
                </button>
              )}
              {game.balance <= 0 && game.phase === "betting" && ready && (
                <button
                  onClick={onRecharge}
                  disabled={pending}
                  className="w-full rounded-xl bg-emerald-500 px-4 py-3 text-base font-bold text-white transition hover:bg-emerald-400 disabled:opacity-50"
                >
                  Recargar 1.000 fichas
                </button>
              )}
            </div>
          </div>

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
                    <span className={
                      h.result === "win" || h.result === "blackjack" ? "text-emerald-300" :
                      h.result === "lose" ? "text-rose-300" : "text-white/70"
                    }>
                      {resultLabel(h.result)}
                    </span>
                    <span className={h.payout > 0 ? "text-emerald-300" : h.payout < 0 ? "text-rose-300" : "text-white/70"}>
                      {h.payout > 0 ? "+" : ""}{h.payout}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-panel/60 p-5 text-sm text-muted">
            <h3 className="font-semibold text-white/90">Cómo se juega</h3>
            <ul className="mt-3 space-y-2 list-disc pl-4 marker:text-gold/70">
              <li>Acércate a 21 sin pasarte.</li>
              <li>La banca pide hasta 17.</li>
              <li>Blackjack paga 3 a 2.</li>
              <li>Dinero ficticio: puedes recargar cuando quieras.</li>
            </ul>
          </div>
        </aside>
      </main>

      <footer className="pb-2 text-center text-xs text-muted/70">
        All In — proyecto de entretenimiento. Sin dinero real.
      </footer>

      <style jsx global>{`
        @keyframes deal {
          from { opacity: 0; transform: translateY(-14px) scale(0.96); }
          to { opacity: 1; transform: translateY(0) scale(1); }
        }
      `}</style>
    </div>
  );
}
