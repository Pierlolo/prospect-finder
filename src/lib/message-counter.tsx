import { useEffect, useSyncExternalStore } from "react";

const RESET_AFTER_MS = 5 * 60 * 1000;

let count = 0;
let lastSentAt = 0;
let resetTimer: ReturnType<typeof setTimeout> | undefined;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

/** Appelé quand un message de prospection est réellement envoyé (SMS prérempli). */
export function bumpMessageCounter() {
  const now = Date.now();
  count = now - lastSentAt >= RESET_AFTER_MS ? 1 : count + 1;
  lastSentAt = now;
  clearTimeout(resetTimer);
  resetTimer = setTimeout(() => {
    count = 0;
    lastSentAt = 0;
    emit();
  }, RESET_AFTER_MS);
  emit();
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

/** Petit compteur discret en haut à droite : ×N messages envoyés, masqué après 5 min d'inactivité. */
export function MessageCounter() {
  const value = useSyncExternalStore(subscribe, () => count, () => 0);
  useEffect(() => {
    if (typeof window === "undefined") return;
    if (count > 0 && !resetTimer) {
      const remaining = RESET_AFTER_MS - (Date.now() - lastSentAt);
      if (remaining <= 0) {
        count = 0;
        lastSentAt = 0;
        emit();
      } else {
        resetTimer = setTimeout(() => {
          count = 0;
          lastSentAt = 0;
          emit();
        }, remaining);
      }
    }
  }, [value]);
  if (value === 0) return null;
  return (
    <div
      key={value}
      className="pointer-events-none rounded-full border border-gold/40 bg-surface/95 px-4 py-1.5 text-lg font-bold text-gold shadow-lg"
      style={{
        position: "fixed",
        top: "calc(env(safe-area-inset-top, 0px) + 1.4rem)",
        right: "1rem",
        zIndex: 9999,
        animation: "pf-counter-pop 0.28s cubic-bezier(0.34, 1.56, 0.64, 1)",
      }}
      aria-live="polite"
    >
      ×{value}
    </div>
  );
}
