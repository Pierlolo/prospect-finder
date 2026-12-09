import { buildPushPayload } from "@block65/webcrypto-web-push";

export type StoredSubscription = { endpoint: string; p256dh: string; auth: string };

export type PushPayload = { title: string; body: string; url?: string; tag?: string };

export async function sendPush(
  sub: StoredSubscription,
  payload: PushPayload,
): Promise<{ ok: boolean; status?: number; error?: string; expired?: boolean }> {
  const publicKey = process.env["VAPID_PUBLIC_KEY"];
  const privateKey = process.env["VAPID_PRIVATE_KEY"];
  const subject = process.env["VAPID_SUBJECT"] ?? "mailto:contact@example.com";
  if (!publicKey || !privateKey) return { ok: false, error: "Clés VAPID manquantes" };

  try {
    const request = await buildPushPayload(
      { data: payload, options: { ttl: 60 * 60 * 12, urgency: "high" } },
      { endpoint: sub.endpoint, expirationTime: null, keys: { p256dh: sub.p256dh, auth: sub.auth } },
      { subject, publicKey, privateKey },
    );

    const res = await fetch(sub.endpoint, {
      method: request.method,
      headers: Object.fromEntries(
        Object.entries(request.headers).filter(([, v]) => typeof v === "string"),
      ) as Record<string, string>,
      body: request.body as BodyInit,
    });

    if (res.ok) return { ok: true, status: res.status };
    return {
      ok: false,
      status: res.status,
      expired: res.status === 404 || res.status === 410,
      error: await res.text().catch(() => `HTTP ${res.status}`),
    };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
