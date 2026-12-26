"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { logoutAccount } from "@/app/actions/auth";

export function AuthHeader({ username }: { username: string }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function logout() {
    startTransition(async () => {
      await logoutAccount();
      router.push("/login");
      router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-3">
      <div className="hidden sm:block text-right">
        <div className="text-[10px] uppercase tracking-[0.15em] text-muted">Cuenta</div>
        <div className="text-sm font-semibold text-white">{username}</div>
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
