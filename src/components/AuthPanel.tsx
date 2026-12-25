"use client";

import { useEffect, useState, useTransition } from "react";
import { getCurrentPlayer, loginAccount, registerAccount, logoutAccount } from "@/app/actions/auth";

type Player = {
  id: string;
  name: string;
  username: string | null;
  balance: number;
  isGuest: boolean;
};

export function AuthPanel({ onChange }: { onChange?: (player: Player) => void }) {
  const [player, setPlayer] = useState<Player | null>(null);
  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const p = await getCurrentPlayer();
        if (mounted) setPlayer(p);
      } catch {
        // ignore
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    setMsg(null);
    startTransition(async () => {
      try {
        if (mode === "login") await loginAccount(username, password);
        else await registerAccount(username, password);
        const p = await getCurrentPlayer();
        setPlayer(p);
        setUsername("");
        setPassword("");
        setOpen(false);
        onChange?.(p);
      } catch (err: unknown) {
        setMsg(err instanceof Error ? err.message : "No se pudo completar la operación.");
      }
    });
  }

  function logout() {
    setMsg(null);
    startTransition(async () => {
      await logoutAccount();
      const p = await getCurrentPlayer();
      setPlayer(p);
      setOpen(false);
      onChange?.(p);
    });
  }

  if (!player) return <div className="text-xs text-muted">Cargando cuenta...</div>;

  if (player.username) {
    return (
      <div className="flex items-center gap-2">
        <div className="hidden sm:block text-right">
          <div className="text-[10px] uppercase tracking-[0.15em] text-muted">Cuenta</div>
          <div className="text-sm font-semibold text-white">{player.username}</div>
        </div>
        <button
          onClick={logout}
          disabled={pending}
          className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-sm text-muted transition hover:bg-white/10 hover:text-white disabled:opacity-50"
        >
          Salir
        </button>
      </div>
    );
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((v) => !v)}
        className="rounded-xl border border-gold/30 bg-gold/10 px-3 py-2 text-sm font-semibold text-gold transition hover:bg-gold/20"
      >
        Mi cuenta
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-2 w-72 rounded-2xl border border-white/10 bg-[#121a2a] p-4 shadow-2xl">
          <div className="mb-3 flex gap-2 text-sm">
            <button
              type="button"
              onClick={() => { setMode("login"); setMsg(null); }}
              className={`rounded-lg px-3 py-1.5 ${mode === "login" ? "bg-white/10 text-white" : "text-muted hover:text-white"}`}
            >
              Entrar
            </button>
            <button
              type="button"
              onClick={() => { setMode("register"); setMsg(null); }}
              className={`rounded-lg px-3 py-1.5 ${mode === "register" ? "bg-white/10 text-white" : "text-muted hover:text-white"}`}
            >
              Crear cuenta
            </button>
          </div>
          <p className="mb-3 text-xs text-muted">
            {mode === "register"
              ? "Crea una cuenta simple para guardar tus fichas y tu historial."
              : "Entra para recuperar tus fichas guardadas."}
          </p>
          <form onSubmit={submit}>
            <label className="mb-1 block text-xs text-muted" htmlFor="allin-user">Usuario</label>
            <input
              id="allin-user"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              className="mb-3 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-gold/50"
              placeholder="tu_nombre"
              autoComplete="username"
              maxLength={20}
              required
            />
            <label className="mb-1 block text-xs text-muted" htmlFor="allin-pass">Contraseña</label>
            <input
              id="allin-pass"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mb-3 w-full rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white outline-none focus:border-gold/50"
              placeholder="••••"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              required
            />
            {msg && <p className="mb-3 text-xs text-rose-300">{msg}</p>}
            <button
              type="submit"
              disabled={pending}
              className="w-full rounded-xl bg-gold px-4 py-2.5 text-sm font-bold text-[#1a1408] transition hover:bg-gold-soft disabled:opacity-50"
            >
              {pending ? "..." : mode === "login" ? "Entrar" : "Crear cuenta"}
            </button>
          </form>
          <p className="mt-3 text-[11px] text-muted/70">Sin email. Solo nombre y contraseña. Fichas ficticias.</p>
        </div>
      )}
    </div>
  );
}
