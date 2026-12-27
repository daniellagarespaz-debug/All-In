"use client";

import { useState, useTransition } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { loginAccount, registerAccount } from "@/app/actions/auth";

function safeNext(next?: string) {
  if (next && next.startsWith("/") && !next.startsWith("//")) return next;
  return "/blackjack";
}

export function AuthForm({ mode, next }: { mode: "login" | "register"; next?: string }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const isRegister = mode === "register";

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      try {
        if (isRegister) await registerAccount(username, password);
        else await loginAccount(username, password);
        router.push(safeNext(next));
        router.refresh();
      } catch (err: unknown) {
        setMsg(err instanceof Error ? err.message : "No se pudo completar la operación.");
      }
    });
  }

  return (
    <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center px-4 py-10 sm:px-6">
      <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-panel p-7 shadow-[0_24px_70px_rgba(0,0,0,0.45)] sm:p-9">
        <div className="pointer-events-none absolute -right-12 -top-12 h-40 w-40 rounded-full bg-gold/10 blur-3xl" />
        <div className="relative flex flex-col items-center text-center">
          <Link href="/" aria-label="All In">
            <Image src="/Logo.png" alt="All In" width={160} height={80} className="h-16 w-auto" priority />
          </Link>
          <Image
            src="/FichaUniversal.png"
            alt=""
            width={76}
            height={76}
            loading="eager"
            className="mt-4 h-16 w-16 drop-shadow-[0_10px_20px_rgba(0,0,0,0.4)]"
          />
          <h1 className="mt-4 text-2xl font-black text-white">
            {isRegister ? "Crea tu cuenta" : "Inicia sesión"}
          </h1>
          <p className="mt-2 text-sm text-muted">
            {isRegister
              ? "Solo un nombre y una contraseña. Empiezas con 1.000 fichas ficticias."
              : "Entra para recuperar tus fichas, tu historial y tu progreso."}
          </p>
        </div>

        <form onSubmit={submit} className="relative mt-7 space-y-4">
          <div>
            <label htmlFor="auth-username" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">
              Usuario
            </label>
            <input
              id="auth-username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white outline-none transition placeholder:text-muted/50 focus:border-gold/60 focus:bg-white/8"
              placeholder="tu_nombre"
              autoComplete="username"
              maxLength={20}
              required
            />
          </div>
          <div>
            <label htmlFor="auth-password" className="mb-1.5 block text-xs font-medium uppercase tracking-wider text-muted">
              Contraseña
            </label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-white outline-none transition placeholder:text-muted/50 focus:border-gold/60 focus:bg-white/8"
              placeholder="••••"
              autoComplete={isRegister ? "new-password" : "current-password"}
              minLength={4}
              required
            />
          </div>
          {msg && (
            <p role="alert" className="rounded-xl border border-rose-400/30 bg-rose-400/10 px-3 py-2 text-xs text-rose-200">
              {msg}
            </p>
          )}
          <button
            type="submit"
            disabled={pending}
            className="w-full rounded-xl bg-gold px-4 py-3 text-sm font-bold text-[#1a1408] transition hover:bg-gold-soft disabled:opacity-50"
          >
            {pending ? "Un momento..." : isRegister ? "Crear cuenta" : "Entrar"}
          </button>
        </form>

        <p className="relative mt-6 text-center text-xs text-muted">
          {isRegister ? "¿Ya tienes cuenta? " : "¿Aún no tienes cuenta? "}
          <Link
            href={isRegister ? `/login${next ? `?next=${encodeURIComponent(next)}` : ""}` : `/register${next ? `?next=${encodeURIComponent(next)}` : ""}`}
            className="font-semibold text-gold hover:text-gold-soft"
          >
            {isRegister ? "Inicia sesión" : "Regístrate"}
          </Link>
        </p>
      </div>
      <p className="mt-5 text-center text-xs text-muted/70">
        All In · Fichas ficticias · Sin dinero real ni apuestas reales.
      </p>
    </div>
  );
}
