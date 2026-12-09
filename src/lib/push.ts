import {
  getPushPublicKey,
  removePushSubscription,
  savePushSubscription,
  sendTestPush,
} from "./push.functions";

const SW_URL = "/pf-push-sw.js";

function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array<ArrayBuffer>(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

function bufferToBase64Url(buffer: ArrayBuffer | null): string {
  if (!buffer) return "";
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return window.btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  const nav = window.navigator as Navigator & { standalone?: boolean };
  return window.matchMedia("(display-mode: standalone)").matches || nav.standalone === true;
}

export function isIos(): boolean {
  if (typeof navigator === "undefined") return false;
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

export function pushSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    "serviceWorker" in navigator &&
    "PushManager" in window &&
    "Notification" in window
  );
}

export type PushState = "unsupported" | "needs-install" | "denied" | "off" | "on";

export async function getPushState(): Promise<PushState> {
  if (!pushSupported()) return isIos() && !isStandalone() ? "needs-install" : "unsupported";
  if (Notification.permission === "denied") return "denied";
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  const sub = await reg?.pushManager.getSubscription();
  return sub ? "on" : "off";
}

/** Demande l'autorisation, enregistre le service worker et l'abonnement côté serveur. */
export async function enablePush(): Promise<{ ok: boolean; error?: string; endpoint?: string }> {
  if (!pushSupported()) {
    return {
      ok: false,
      error: isIos()
        ? "Sur iPhone, ajoutez d'abord Prospect Finder à l'écran d'accueil (Partager → Sur l'écran d'accueil), puis rouvrez l'app depuis l'icône."
        : "Notifications non prises en charge par ce navigateur.",
    };
  }

  const permission = await Notification.requestPermission();
  if (permission !== "granted") return { ok: false, error: "Autorisation refusée." };

  const { key } = await getPushPublicKey();
  if (!key) return { ok: false, error: "Configuration serveur des notifications manquante." };

  const reg = await navigator.serviceWorker.register(SW_URL, { scope: "/" });
  await navigator.serviceWorker.ready;

  const existing = await reg.pushManager.getSubscription();
  const sub =
    existing ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(key),
    }));

  await savePushSubscription({
    data: {
      endpoint: sub.endpoint,
      p256dh: bufferToBase64Url(sub.getKey("p256dh")),
      auth: bufferToBase64Url(sub.getKey("auth")),
      label: navigator.userAgent.slice(0, 180),
    },
  });

  return { ok: true, endpoint: sub.endpoint };
}

export async function disablePush(): Promise<void> {
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    await removePushSubscription({ data: { endpoint: sub.endpoint } });
    await sub.unsubscribe();
  }
}

export async function testPush(): Promise<{ ok: boolean; error?: string }> {
  const reg = await navigator.serviceWorker.getRegistration(SW_URL);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return { ok: false, error: "Notifications non activées sur cet appareil." };
  return sendTestPush({ data: { endpoint: sub.endpoint } });
}
