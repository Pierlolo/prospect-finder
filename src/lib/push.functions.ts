import { gateDisabled, sessionSecret } from "@/lib/session-secret";
import { createServerFn } from "@tanstack/react-start";
import { useSession } from "@tanstack/react-start/server";
import { z } from "zod";

type GateSession = { unlocked?: boolean };

function sessionConfig() {
  return {
    password: sessionSecret(),
    name: "pf-gate",
    maxAge: 60 * 60 * 24 * 30,
    cookie: { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" },
  };
}

async function assertUnlocked() {
  if (gateDisabled()) return;
  const session = await useSession<GateSession>(sessionConfig());
  if (!session.data.unlocked) throw new Error("Unauthorized");
}

/** La clé publique VAPID est destinée au navigateur : elle n'est pas secrète. */
export const getPushPublicKey = createServerFn({ method: "GET" }).handler(
  async (): Promise<{ key: string | null }> => {
    return { key: process.env["VAPID_PUBLIC_KEY"] ?? null };
  },
);

const subscriptionSchema = z.object({
  endpoint: z.string().url().max(1000),
  p256dh: z.string().min(1).max(400),
  auth: z.string().min(1).max(400),
  label: z.string().max(200).optional(),
});

export const savePushSubscription = createServerFn({ method: "POST" })
  .inputValidator((data) => subscriptionSchema.parse(data))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await assertUnlocked();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
      {
        endpoint: data.endpoint,
        p256dh: data.p256dh,
        auth: data.auth,
        label: data.label ?? null,
        last_seen_at: new Date().toISOString(),
      },
      { onConflict: "endpoint" },
    );
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const removePushSubscription = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ endpoint: z.string().max(1000) }).parse(data))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    await assertUnlocked();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", data.endpoint);
    return { ok: true };
  });

/** Envoie une notification de test à cet appareil pour vérifier l'installation. */
export const sendTestPush = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ endpoint: z.string().max(1000) }).parse(data))
  .handler(async ({ data }): Promise<{ ok: boolean; error?: string }> => {
    await assertUnlocked();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { data: row } = await supabaseAdmin
      .from("push_subscriptions")
      .select("*")
      .eq("endpoint", data.endpoint)
      .maybeSingle();
    if (!row) return { ok: false, error: "Appareil introuvable" };
    const { sendPush } = await import("./push.server");
    const res = await sendPush(
      { endpoint: row.endpoint, p256dh: row.p256dh, auth: row.auth },
      {
        title: "Prospect Finder — Rappel",
        body: "Les notifications sont bien activées sur cet iPhone.",
        url: "/interesses",
      },
    );
    return res.ok ? { ok: true } : { ok: false, error: res.error ?? "Échec d'envoi" };
  });
