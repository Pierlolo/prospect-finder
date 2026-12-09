import { gateDisabled, sessionSecret } from "@/lib/session-secret";
import { createServerFn } from "@tanstack/react-start";
import { useSession } from "@tanstack/react-start/server";
import { z } from "zod";

type GateSession = { unlocked?: boolean; workspace?: "main" | "arial" };

function sessionConfig() {
  return {
    password: sessionSecret(),
    name: "pf-gate",
    maxAge: 60 * 60 * 24 * 30,
    cookie: { httpOnly: true, secure: true, sameSite: "lax" as const, path: "/" },
  };
}

/** Espace de travail vérifié côté serveur (cookie chiffré). */
async function assertUnlocked(): Promise<"main" | "arial"> {
  if (gateDisabled()) return "main";
  const session = await useSession<GateSession>(sessionConfig());
  if (!session.data.unlocked) throw new Error("Unauthorized");
  return session.data.workspace === "arial" ? "arial" : "main";
}

/** Les fiches du 2e espace ont une clé préfixée : aucune collision avec l'espace principal. */
function dbKey(ws: "main" | "arial", key: string) {
  return ws === "main" ? key : `${ws}::${key}`;
}
function appKey(ws: "main" | "arial", key: string) {
  const p = `${ws}::`;
  return ws !== "main" && key.startsWith(p) ? key.slice(p.length) : key;
}

const recordSchema = z.object({
  key: z.string().min(1).max(400),
  prospect: z.object({
    id: z.string(),
    name: z.string(),
    category: z.string(),
    address: z.string(),
    phone: z.string().nullable(),
    rating: z.number().nullable(),
    reviews: z.number().nullable(),
    status: z.string(),
    website: z.string().nullable(),
    mapsUrl: z.string(),
  }),
  favorite: z.boolean(),
  client: z.boolean(),
  done: z.boolean(),
  favoriteAt: z.string().nullable(),
  clientAt: z.string().nullable(),
  doneAt: z.string().nullable(),
  status: z.string().nullable(),
  owner: z.string().nullable().optional(),
  notes: z.string().max(5000),
  contactName: z.string().max(200),
  contactPhone: z.string().max(60),
  appointmentAt: z.string().nullable(),
  amountPlanned: z.number().nullable(),
  amountSold: z.number().nullable(),
  lastContactAt: z.string().nullable(),
  nextFollowUpAt: z.string().nullable(),
  smsSentAt: z.string().nullable().optional(),
  updatedAt: z.string(),
});

export type RemoteRecord = z.infer<typeof recordSchema>;

/* eslint-disable @typescript-eslint/no-explicit-any */
function fromRow(r: any, ws: "main" | "arial"): RemoteRecord {
  return {
    key: appKey(ws, r.key),
    prospect: r.prospect ?? {},
    favorite: !!r.favorite,
    client: !!r.client,
    done: !!r.done,
    favoriteAt: r.favorite_at,
    clientAt: r.client_at,
    doneAt: r.done_at,
    status: r.status,
    owner: r.owner ?? null,
    notes: r.notes ?? "",
    contactName: r.contact_name ?? "",
    contactPhone: r.contact_phone ?? "",
    appointmentAt: r.appointment_at,
    amountPlanned: r.amount_planned === null || r.amount_planned === undefined ? null : Number(r.amount_planned),
    amountSold: r.amount_sold === null || r.amount_sold === undefined ? null : Number(r.amount_sold),
    lastContactAt: r.last_contact_at,
    nextFollowUpAt: r.next_follow_up_at,
    smsSentAt: r.sms_sent_at ?? null,
    updatedAt: r.updated_at,
  };
}

function toRow(r: RemoteRecord, ws: "main" | "arial") {
  return {
    key: dbKey(ws, r.key),
    prospect: { ...r.prospect },
    favorite: r.favorite,
    client: r.client,
    done: r.done,
    favorite_at: r.favoriteAt,
    client_at: r.clientAt,
    done_at: r.doneAt,
    status: r.status,
    owner: r.owner ?? null,
    notes: r.notes,
    contact_name: r.contactName,
    contact_phone: r.contactPhone,
    appointment_at: r.appointmentAt,
    amount_planned: r.amountPlanned,
    amount_sold: r.amountSold,
    last_contact_at: r.lastContactAt,
    next_follow_up_at: r.nextFollowUpAt,
    sms_sent_at: r.smsSentAt ?? null,
    updated_at: r.updatedAt,
  };
}
/* eslint-enable @typescript-eslint/no-explicit-any */

export const listRecords = createServerFn({ method: "GET" }).handler(
  async (): Promise<RemoteRecord[]> => {
    const ws = await assertUnlocked();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    // espace principal : clés historiques ; 2e espace : clés préfixées "arial::"
    // lecture par pages de 1000 (limite du serveur) pour ne perdre aucune fiche
    const all: unknown[] = [];
    for (let from = 0; ; from += 1000) {
      const base = supabaseAdmin.from("prospect_records").select("*");
      const scoped = ws === "main" ? base.not("key", "like", "arial::%") : base.like("key", "arial::%");
      const { data, error } = await scoped
        .order("updated_at", { ascending: false })
        .order("key", { ascending: true })
        .range(from, from + 999);
      if (error) throw new Error(error.message);
      all.push(...(data ?? []));
      if (!data || data.length < 1000) break;
    }
    return all.map((r) => fromRow(r, ws));
  },
);

export const saveRecords = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ records: z.array(recordSchema).max(500) }).parse(data))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const ws = await assertUnlocked();
    if (data.records.length === 0) return { ok: true };
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("prospect_records")
      .upsert(data.records.map((r) => toRow(r, ws)), { onConflict: "key" });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const deleteRecord = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ key: z.string().max(400) }).parse(data))
  .handler(async ({ data }): Promise<{ ok: true }> => {
    const ws = await assertUnlocked();
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { error } = await supabaseAdmin
      .from("prospect_records")
      .delete()
      .eq("key", dbKey(ws, data.key));
    if (error) throw new Error(error.message);
    return { ok: true };
  });
