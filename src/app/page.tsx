import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LogoMark } from "@/components/Logo";
import { AuthHeader } from "@/components/AuthHeader";
import { getCurrentPlayer } from "@/lib/player";

const games = [
  {
    name: "Blackjack",
    href: "/blackjack",
    description: "Juega contra la banca. Pide carta, plántate y busca el 21.",
    status: "Disponible",
    accent: "from-emerald-500/20 to-emerald-900/10",
    tag: "Cartas",
  },
  {
    name: "Póker",
    href: "#",
    description: "Texas Hold'em contra NPCs con distintos niveles. Próximamente.",
    status: "Próximamente",
    accent: "from-amber-500/10 to-amber-900/5",
    tag: "Cartas",
  },
  {
    name: "Ruleta",
    href: "#",
    description: "Apuesta a números, colores o secciones. Próximamente.",
    status: "Próximamente",
    accent: "from-rose-500/10 to-rose-900/5",
    tag: "Mesa",
  },
];

export const instant = false;

export default async function Home() {
  const player = await getCurrentPlayer();
  if (!player) redirect("/login");

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 py-6 sm:px-6">
      <header className="flex flex-wrap items-center justify-between gap-4 py-2">
        <LogoMark />
        <div className="flex items-center gap-3">
          <span className="hidden sm:inline-block rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs text-muted">
            Dinero ficticio · Solo entretenimiento
          </span>
          <AuthHeader username={player.username!} />
        </div>
      </header>

      <main className="flex flex-1 flex-col justify-center py-10 sm:py-16">
        <div className="grid items-center gap-10 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="max-w-2xl">
            <p className="mb-4 inline-flex items-center gap-2 rounded-full border border-gold/25 bg-gold/10 px-3 py-1 text-xs font-semibold tracking-wide text-gold-soft">
              <span className="h-1.5 w-1.5 rounded-full bg-gold" />
              CASINO VIRTUAL
            </p>
            <h1 className="text-4xl font-black tracking-tight text-white sm:text-6xl">
              Apuesta. Juega.
              <span className="block text-gold">Sin riesgos.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base leading-7 text-muted sm:text-lg">
              Un casino para divertirte con fichas ficticias. Empieza con blackjack contra la banca
              y, más adelante, póker contra NPCs y más juegos.
            </p>
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <Link
                href="/blackjack"
                className="inline-flex items-center rounded-xl bg-gold px-5 py-3 text-sm font-bold text-[#1a1408] transition hover:bg-gold-soft"
              >
                Jugar al Blackjack
              </Link>
              <span className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-muted">
                <Image src="/FichaUniversal.png" alt="" width={20} height={20} className="h-5 w-5" />
                {player.balance.toLocaleString("es-ES")} fichas disponibles
              </span>
            </div>
          </div>
          <div className="relative mx-auto hidden w-full max-w-md lg:block">
            <div className="absolute inset-0 rounded-full bg-gold/10 blur-3xl" />
            <Image
              src="/FichaUniversal.png"
              alt="Ficha All In"
              width={560}
              height={560}
              priority
              className="relative mx-auto h-auto w-full max-w-[420px] drop-shadow-[0_20px_50px_rgba(0,0,0,0.45)]"
            />
          </div>
        </div>

        <div className="mt-14">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-sm font-semibold uppercase tracking-[0.18em] text-muted">Juegos</h2>
          </div>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {games.map((game) => {
              const available = game.status === "Disponible";
              const CardInner = (
                <div
                  className={`group relative flex h-full min-h-[190px] flex-col overflow-hidden rounded-2xl border p-6 transition ${
                    available
                      ? "border-emerald-500/30 bg-gradient-to-br " + game.accent + " hover:-translate-y-0.5 hover:border-emerald-400/50 hover:shadow-[0_12px_40px_rgba(16,185,129,0.12)]"
                      : "border-white/8 bg-panel/40 opacity-70"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <span className="rounded-md bg-white/8 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-muted">
                      {game.tag}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                        available
                          ? "bg-emerald-400/15 text-emerald-300"
                          : "bg-white/8 text-muted"
                      }`}
                    >
                      {game.status}
                    </span>
                  </div>
                  <h3 className="mt-6 text-2xl font-bold text-white">{game.name}</h3>
                  <p className="mt-2 text-sm leading-6 text-muted">{game.description}</p>
                  <div className="mt-auto pt-6">
                    <span className={`text-sm font-semibold ${available ? "text-gold group-hover:text-gold-soft" : "text-muted/60"}`}>
                      {available ? "Jugar ahora →" : "En desarrollo"}
                    </span>
                  </div>
                </div>
              );

              return available ? (
                <Link key={game.name} href={game.href} className="block">
                  {CardInner}
                </Link>
              ) : (
                <div key={game.name}>{CardInner}</div>
              );
            })}
          </div>
        </div>

        <div className="mt-14 grid gap-4 rounded-2xl border border-white/8 bg-panel/30 p-5 sm:grid-cols-3">
          <div className="px-2">
            <div className="flex items-center gap-2 text-2xl font-bold text-gold">
              <Image src="/FichaUniversal.png" alt="" width={28} height={28} className="h-7 w-7" />
              1.000
            </div>
            <div className="mt-1 text-sm text-muted">Fichas iniciales gratis</div>
          </div>
          <div className="px-2 sm:border-l sm:border-white/8">
            <div className="text-2xl font-bold text-white">0 €</div>
            <div className="mt-1 text-sm text-muted">Sin dinero real, nunca</div>
          </div>
          <div className="px-2 sm:border-l sm:border-white/8">
            <div className="text-2xl font-bold text-white">Local</div>
            <div className="mt-1 text-sm text-muted">Tu saldo se guarda en tu cuenta local</div>
          </div>
        </div>
      </main>

      <footer className="pb-4 pt-6 text-center text-xs text-muted/70">
        All In — proyecto de entretenimiento. Sin dinero real, sin apuestas reales.
      </footer>
    </div>
  );
}
