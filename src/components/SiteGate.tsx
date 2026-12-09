import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState, type ReactNode } from "react";
import { Loader2, Lock, LogOut } from "lucide-react";
import { getGateStatus, lockSite, unlockSite } from "@/lib/gate.functions";
import { getWorkspace, setWorkspace } from "@/lib/store";

export function SiteGate({ children }: { children: ReactNode }) {
  const status = useServerFn(getGateStatus);
  const unlock = useServerFn(unlockSite);

  const [ready, setReady] = useState(false);
  const [unlocked, setUnlocked] = useState(false);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    let alive = true;
    status()
      .then((r) => {
        if (!alive) return;
        setWorkspace(r.workspace);
        setUnlocked(r.unlocked);
      })
      .catch(() => {})
      .finally(() => alive && setReady(true));
    return () => {
      alive = false;
    };
  }, [status]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setChecking(true);
    setError(null);
    try {
      const res = await unlock({ data: { password } });
      if (res.ok) {
        setWorkspace(res.workspace ?? "main");
        setPassword("");
        setUnlocked(true);
      } else {
        setError("Mot de passe incorrect");
      }
    } catch {
      setError("Vérification impossible, réessayez");
    } finally {
      setChecking(false);
    }
  }

  if (!ready) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-6 animate-spin text-gold" />
      </main>
    );
  }

  if (unlocked)
    return (
      <>
        {children}
        {getWorkspace() === "arial" && (
          <div
            className="pointer-events-none rounded-full border border-gold/40 bg-surface/95 px-2.5 py-0.5 text-[0.65rem] font-semibold uppercase tracking-widest text-gold"
            style={{ position: "fixed", bottom: "calc(env(safe-area-inset-bottom, 0px) + 0.6rem)", left: "0.6rem", zIndex: 9998 }}
          >
            Espace Arial
          </div>
        )}
      </>
    );

  return (
    <main className="mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 safe-bottom">
      <div className="text-center">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.35em] text-gold">
          Accès privé
        </p>
        <h1 className="mt-2 text-3xl font-bold uppercase tracking-widest">Prospect Finder</h1>
      </div>
      <form onSubmit={onSubmit} className="panel mt-8 space-y-4 p-6">
        <div className="flex items-center gap-3">
          <Lock className="size-4 text-gold" />
          <label htmlFor="site-password" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Mot de passe
          </label>
        </div>
        <input
          id="site-password"
          type="password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          autoFocus
          autoComplete="current-password"
          className="h-13 w-full rounded-xl border border-border bg-input px-4 text-base text-foreground placeholder:text-muted-foreground focus:border-gold focus:outline-none focus:ring-2 focus:ring-ring/40"
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <button
          type="submit"
          disabled={checking}
          className="btn-gold flex h-13 w-full items-center justify-center gap-2 rounded-xl text-base font-bold uppercase tracking-widest disabled:opacity-70"
        >
          {checking && <Loader2 className="size-4 animate-spin" />}
          Accéder
        </button>
      </form>
    </main>
  );
}

export function LogoutButton({ className = "" }: { className?: string }) {
  const lock = useServerFn(lockSite);
  return (
    <button
      type="button"
      aria-label="Se déconnecter"
      onClick={async () => {
        try {
          await lock({});
        } catch {
          /* ignore */
        }
        if (typeof window !== "undefined") window.location.href = "/";
      }}
      className={`flex size-10 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground ${className}`}
    >
      <LogOut className="size-4" />
    </button>
  );
}
