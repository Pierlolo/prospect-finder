import { useSyncExternalStore } from "react";
import type { Prospect } from "./prospects";
import { deleteRecord, listRecords, saveRecords, type RemoteRecord } from "./records.functions";

export type ClientStatus =
  | "to_call"
  | "called"
  | "interested"
  | "follow_up"
  | "appointment"
  | "building"
  | "sold"
  | "refused"
  | "sms_sent"
  | "reminder"
  | "waiting"
  // valeurs historiques conservées pour ne perdre aucune donnée existante
  | "pending"
  | "not_interested";

export const CLIENT_STATUS_LABEL: Record<ClientStatus, string> = {
  to_call: "À appeler",
  called: "Appelé",
  interested: "Intéressé",
  follow_up: "À relancer",
  appointment: "Rendez-vous pris",
  building: "Site en création",
  sold: "Vendu",
  refused: "Refusé",
  sms_sent: "SMS envoyé",
  reminder: "Rappel programmé",
  waiting: "En attente",
  pending: "En cours",
  not_interested: "Pas intéressé",
};

/** Statuts proposés dans l'interface (les anciens restent lisibles). */
export const STATUS_OPTIONS: ClientStatus[] = [
  "to_call",
  "called",
  "interested",
  "follow_up",
  "reminder",
  "waiting",
  "appointment",
  "building",
  "sold",
  "refused",
  "sms_sent",
];


/** Responsables de la prospection (propres à chaque espace de travail). */
export type Owner = string;

export const OWNERS: Owner[] = ["jacques", "jb", "louis"];

export const OWNER_LABEL: Record<Owner, string> = {
  jacques: "Jacques",
  jb: "JB",
  louis: "Louis",
};

/* ---------------- espace de travail ---------------- */

export type Workspace = "main" | "arial";
let workspace: Workspace = "main";
let cache: Store | null = null;

const WORKSPACE_OWNERS: Record<Workspace, [Owner, string][]> = {
  main: [["jacques", "Jacques"], ["jb", "JB"], ["louis", "Louis"]],
  arial: [["pierre_laurent", "Pierre Laurent"], ["aj", "AJ"], ["jacques", "Jacques"]],
};

export function getWorkspace() {
  return workspace;
}

/** À appeler avant tout affichage : isole le cache local et les responsables. */
export function setWorkspace(ws: Workspace) {
  workspace = ws;
  cache = null;
  OWNERS.splice(0, OWNERS.length, ...WORKSPACE_OWNERS[ws].map(([k]) => k));
  for (const k of Object.keys(OWNER_LABEL)) delete OWNER_LABEL[k];
  for (const [k, l] of WORKSPACE_OWNERS[ws]) OWNER_LABEL[k] = l;
}

function normalizeOwner(v: unknown): Owner | null {
  return typeof v === "string" && (OWNERS as string[]).includes(v) ? (v as Owner) : null;
}

export type SavedRecord = {
  key: string;
  prospect: Prospect;
  favorite: boolean;
  client: boolean;
  done: boolean;
  favoriteAt: string | null;
  clientAt: string | null;
  doneAt: string | null;
  /** Plusieurs statuts peuvent être actifs en même temps. */
  statuses: ClientStatus[];
  /** Responsable du prospect (Jacques / JB / Louis). */
  owner: Owner | null;
  notes: string;
  contactName: string;
  contactPhone: string;
  appointmentAt: string | null;
  amountPlanned: number | null;
  amountSold: number | null;
  lastContactAt: string | null;
  nextFollowUpAt: string | null;
  smsSentAt: string | null;
  updatedAt: string;
};

export type Store = Record<string, SavedRecord>;

const BASE_KEY = "pf.store.v1";
/** L'espace principal garde ses clés historiques ; le 2e a les siennes. */
function wsKey(base: string) {
  return workspace === "main" ? base : `${base}.${workspace}`;
}
const EMPTY: Store = {};


const VALID_STATUSES = new Set<string>(Object.keys(CLIENT_STATUS_LABEL));

/** Accepte un tableau, une valeur unique (ancien format) ou une liste "a,b" (format distant). */
function normalizeStatuses(v: unknown): ClientStatus[] {
  const raw: unknown[] = Array.isArray(v)
    ? v
    : typeof v === "string" && v !== ""
      ? v.split(",")
      : [];
  const out: ClientStatus[] = [];
  for (const s of raw) {
    if (typeof s === "string" && VALID_STATUSES.has(s) && !out.includes(s as ClientStatus)) {
      out.push(s as ClientStatus);
    }
  }
  return out;
}

export function prospectKey(p: Pick<Prospect, "name" | "address">) {
  return `${p.name.toLowerCase().trim()}|${p.address.toLowerCase().replace(/\s+/g, " ").trim()}`;
}

/** Normalise un numéro FR : +33 6 12 34 56 78 / 06 12 34 56 78 → 33612345678 */
export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return "";
  let d = raw.replace(/[^\d+]/g, "");
  if (d.startsWith("+")) d = d.slice(1);
  else if (d.startsWith("00")) d = d.slice(2);
  else if (d.startsWith("0")) d = `33${d.slice(1)}`;
  return d;
}

/**
 * Noms des autres fiches enregistrées partageant le même numéro de téléphone.
 * Compare le numéro du prospect et le téléphone de contact saisi.
 *
 * IMPORTANT : la fiche actuellement analysée est systématiquement exclue
 * par sa clé, son identifiant Google Places ET son couple nom/adresse,
 * afin qu'une entreprise ne soit jamais comparée à elle-même.
 */
export function duplicatePhoneNames(
  store: Store,
  phone: string | null | undefined,
  selfKey: string,
  selfId?: string,
  selfName?: string,
  selfAddress?: string,
): string[] {
  const target = normalizePhone(phone);
  if (target.length < 6) return [];
  const names: string[] = [];
  const selfNameNorm = (selfName ?? "").toLowerCase().trim();
  const selfAddrNorm = (selfAddress ?? "").toLowerCase().replace(/\s+/g, " ").trim();
  for (const [k, r] of Object.entries(store)) {
    if (k === selfKey) continue;
    if (selfId && r.prospect.id === selfId) continue;
    if (
      selfNameNorm &&
      r.prospect.name.toLowerCase().trim() === selfNameNorm &&
      r.prospect.address.toLowerCase().replace(/\s+/g, " ").trim() === selfAddrNorm
    )
      continue;
    const candidates = [normalizePhone(r.prospect.phone), normalizePhone(r.contactPhone)];
    if (candidates.includes(target) && !names.includes(r.prospect.name)) {
      names.push(r.prospect.name);
    }
  }
  return names;
}


const listeners = new Set<() => void>();

function normalize(r: Partial<SavedRecord> & { key: string; prospect: Prospect }): SavedRecord {
  return {
    key: r.key,
    prospect: r.prospect,
    favorite: !!r.favorite,
    client: !!r.client,
    done: !!r.done,
    favoriteAt: r.favoriteAt ?? null,
    clientAt: r.clientAt ?? null,
    doneAt: r.doneAt ?? null,
    statuses: normalizeStatuses(r.statuses),
    owner: normalizeOwner(r.owner),
    notes: r.notes ?? "",
    contactName: r.contactName ?? "",
    contactPhone: r.contactPhone ?? "",
    appointmentAt: r.appointmentAt ?? null,
    amountPlanned: r.amountPlanned ?? null,
    amountSold: r.amountSold ?? null,
    lastContactAt: r.lastContactAt ?? null,
    nextFollowUpAt: r.nextFollowUpAt ?? null,
    smsSentAt: r.smsSentAt ?? null,
    updatedAt: r.updatedAt ?? new Date().toISOString(),
  };
}

function read(): Store {
  if (cache) return cache;
  if (typeof window === "undefined") return EMPTY;
  try {
    const raw = localStorage.getItem(wsKey(BASE_KEY));
    const parsed = raw ? (JSON.parse(raw) as Store) : {};
    cache = Object.fromEntries(Object.entries(parsed).map(([k, v]) => [k, normalize(v)]));
  } catch {
    cache = {};
  }
  return cache;
}

function persistLocal(next: Store) {
  cache = next;
  try {
    localStorage.setItem(wsKey(BASE_KEY), JSON.stringify(next));
  } catch {
    /* stockage indisponible */
  }
  listeners.forEach((l) => l());
}

function toRemote(r: SavedRecord): RemoteRecord {
  return {
    key: r.key,
    prospect: r.prospect,
    favorite: r.favorite,
    client: r.client,
    done: r.done,
    favoriteAt: r.favoriteAt,
    clientAt: r.clientAt,
    doneAt: r.doneAt,
    // colonne texte existante : on y stocke les statuts séparés par des virgules
    status: r.statuses.length > 0 ? r.statuses.join(",") : null,
    owner: r.owner,
    notes: r.notes,
    contactName: r.contactName,
    contactPhone: r.contactPhone,
    appointmentAt: r.appointmentAt,
    amountPlanned: r.amountPlanned,
    amountSold: r.amountSold,
    lastContactAt: r.lastContactAt,
    nextFollowUpAt: r.nextFollowUpAt,
    smsSentAt: r.smsSentAt,
    updatedAt: r.updatedAt,
  };
}

function fromRemote(r: RemoteRecord): SavedRecord {
  return normalize({
    ...r,
    prospect: r.prospect as unknown as Prospect,
    statuses: normalizeStatuses(r.status),
    owner: normalizeOwner(r.owner),
    smsSentAt: r.smsSentAt ?? null,
  });
}

/* ---------------- synchronisation base de données ---------------- */

let syncStarted = false;
let initialSyncDone = false;
/** Écritures locales en attente : on ne les écrase pas avec la version distante. */
const pending = new Map<string, number>();

/** Suppressions volontaires (persistées) : seules ces fiches peuvent disparaître. */
const TOMB_BASE = "pf.deleted.v1";

function readTombstones(): Record<string, number> {
  if (typeof window === "undefined") return {};
  try {
    return JSON.parse(localStorage.getItem(wsKey(TOMB_BASE)) ?? "{}") as Record<string, number>;
  } catch {
    return {};
  }
}

function clearTombstone(key: string) {
  const t = readTombstones();
  if (!(key in t)) return;
  delete t[key];
  try {
    localStorage.setItem(wsKey(TOMB_BASE), JSON.stringify(t));
  } catch {
    /* stockage indisponible */
  }
}

function addTombstone(key: string) {
  const t = readTombstones();
  t[key] = Date.now();
  try {
    localStorage.setItem(wsKey(TOMB_BASE), JSON.stringify(t));
  } catch {
    /* stockage indisponible */
  }
}

function mark(key: string) {
  pending.set(key, Date.now());
}

async function push(records: SavedRecord[]) {
  if (records.length === 0) return;
  try {
    await saveRecords({ data: { records: records.map(toRemote) } });
    records.forEach((r) => pending.delete(r.key));
  } catch {
    /* réessai au prochain cycle */
  }
}

/**
 * Fusionne le distant et le local. Une fiche locale n'est JAMAIS supprimée par
 * une synchronisation : si elle manque côté serveur, elle y est renvoyée.
 */
async function pull() {
  let remote: RemoteRecord[];
  try {
    remote = await listRecords();
  } catch {
    /* hors ligne / verrouillé : on garde le cache local */
    return;
  }
  const local = read();
  const deleted = readTombstones();
  const next: Store = {};

  for (const r of remote) {
    if (deleted[r.key]) continue; // supprimée volontairement ici
    next[r.key] = fromRemote(r);
  }

  const toPush: SavedRecord[] = [];
  for (const [k, l] of Object.entries(local)) {
    const remoteVersion = next[k];
    const isPending = pending.has(k) && Date.now() - (pending.get(k) ?? 0) < 10 * 60_000;
    if (!remoteVersion) {
      // absente du serveur : on la conserve et on la (re)pousse
      next[k] = l;
      toPush.push(l);
      continue;
    }
    const localNewer = new Date(l.updatedAt).getTime() > new Date(remoteVersion.updatedAt).getTime();
    if (isPending || localNewer) {
      next[k] = l;
      if (localNewer) toPush.push(l);
    }
  }

  persistLocal(next);
  initialSyncDone = true;
  if (toPush.length > 0) void push(toPush);
}

async function firstSync() {
  await pull();
}


function startSync() {
  if (syncStarted || typeof window === "undefined") return;
  syncStarted = true;
  void firstSync();
  setInterval(() => {
    if (document.visibilityState === "visible") void pull();
  }, 12_000);
  window.addEventListener("focus", () => void pull());
}

function subscribe(l: () => void) {
  listeners.add(l);
  startSync();
  const onStorage = (e: StorageEvent) => {
    if (e.key === wsKey(BASE_KEY)) {
      cache = null;
      l();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
}

export function useStore(): Store {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

export function isSynced() {
  return initialSyncDone;
}

/* ---------------- mutations ---------------- */

function isEmptyRecord(r: SavedRecord) {
  return (
    !r.favorite &&
    !r.client &&
    !r.done &&
    r.statuses.length === 0 &&
    r.owner === null &&
    r.notes.trim() === "" &&
    r.contactName.trim() === "" &&
    r.contactPhone.trim() === "" &&
    !r.appointmentAt &&
    r.amountPlanned === null &&
    r.amountSold === null &&
    !r.lastContactAt &&
    !r.nextFollowUpAt &&
    !r.smsSentAt
  );
}

function findExistingKey(store: Store, p: Prospect): string | null {
  const computed = prospectKey(p);
  if (store[computed]) return computed;
  const name = p.name.toLowerCase().trim();
  const address = p.address.toLowerCase().replace(/\s+/g, " ").trim();
  for (const [k, r] of Object.entries(store)) {
    if (
      r.prospect.name.toLowerCase().trim() === name &&
      r.prospect.address.toLowerCase().replace(/\s+/g, " ").trim() === address
    ) {
      return k;
    }
  }
  return null;
}

function update(p: Prospect, patch: (r: SavedRecord) => SavedRecord) {
  const store = { ...read() };
  const computedKey = prospectKey(p);
  const key = findExistingKey(store, p) ?? computedKey;
  const base = store[key] ?? normalize({ key: computedKey, prospect: p });
  const next = patch({ ...base, prospect: { ...p }, updatedAt: new Date().toISOString() });
  if (isEmptyRecord(next)) {
    delete store[key];
    persistLocal(store);
    pending.delete(key);
    addTombstone(key);
    void deleteRecord({ data: { key } }).catch(() => {});
    return;
  }
  store[key] = next;
  persistLocal(store);
  clearTombstone(key);
  mark(key);
  void push([next]);
}

export function updateRecordFields(p: Prospect, fields: Partial<SavedRecord>) {
  update(p, (r) => ({ ...r, ...fields }));
}

export function toggleFavorite(p: Prospect) {
  update(p, (r) => ({
    ...r,
    favorite: !r.favorite,
    favoriteAt: !r.favorite ? new Date().toISOString() : null,
  }));
}

export function toggleClient(p: Prospect) {
  update(p, (r) => ({
    ...r,
    client: !r.client,
    clientAt: !r.client ? (r.clientAt ?? new Date().toISOString()) : null,
    statuses: !r.client
      ? r.statuses.length > 0
        ? r.statuses
        : ["to_call"]
      : r.statuses,
  }));
}

export function toggleDone(p: Prospect) {
  update(p, (r) => ({
    ...r,
    done: !r.done,
    doneAt: !r.done ? new Date().toISOString() : null,
  }));
}

/** Active/désactive un statut — plusieurs statuts peuvent coexister. */
export function toggleStatus(p: Prospect, status: ClientStatus) {
  update(p, (r) => ({
    ...r,
    statuses: r.statuses.includes(status)
      ? r.statuses.filter((s) => s !== status)
      : [...r.statuses, status],
  }));
}

/** Marque le prospect comme « SMS envoyé » (idempotent), sauvegardé en base. */
export function markSmsSent(p: Prospect) {
  update(p, (r) => ({
    ...r,
    statuses: r.statuses.includes("sms_sent") ? r.statuses : [...r.statuses, "sms_sent"],
    smsSentAt: r.smsSentAt ?? new Date().toISOString(),
  }));
}

/** Définit (ou retire) le responsable du prospect. */
export function setOwner(p: Prospect, owner: Owner | null) {
  update(p, (r) => ({ ...r, owner }));
}

/** Destinations proposées directement depuis les résultats de recherche. */
export type AssignDestination =
  | "saved"
  | "contacted"
  | "interested"
  | "client"
  | "refused"
  | "done";

export const ASSIGN_DESTINATIONS: { value: AssignDestination; label: string }[] = [
  { value: "saved", label: "Enregistré" },
  { value: "contacted", label: "Contacté" },
  { value: "interested", label: "Intéressé" },
  { value: "client", label: "Client en cours" },
  { value: "refused", label: "Pas intéressé" },
  { value: "done", label: "Déjà réalisé" },
];

function withStatus(list: ClientStatus[], s: ClientStatus): ClientStatus[] {
  return list.includes(s) ? list : [...list, s];
}

/** Attribue un prospect à une personne et le range dans une catégorie, en une seule action. */
export function assignProspect(p: Prospect, owner: Owner, destination: AssignDestination) {
  const now = new Date().toISOString();
  update(p, (r) => {
    const next: SavedRecord = { ...r, owner, favorite: true, favoriteAt: r.favoriteAt ?? now };
    switch (destination) {
      case "saved":
        return next;
      case "contacted":
        return { ...next, statuses: withStatus(next.statuses, "called") };
      case "interested":
        return { ...next, statuses: withStatus(next.statuses, "interested") };
      case "client":
        return {
          ...next,
          client: true,
          clientAt: next.clientAt ?? now,
          statuses: next.statuses.length > 0 ? next.statuses : ["to_call"],
        };
      case "refused":
        return { ...next, statuses: withStatus(next.statuses, "refused") };
      case "done":
        return { ...next, done: true, doneAt: next.doneAt ?? now };
    }
  });
}

export function setNotes(p: Prospect, notes: string) {
  update(p, (r) => ({ ...r, notes }));
}

export function removeRecord(key: string) {
  const store = { ...read() };
  delete store[key];
  persistLocal(store);
  pending.delete(key);
  addTombstone(key);
  void deleteRecord({ data: { key } }).catch(() => {});
}

export function formatDate(iso: string | null) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** ISO → valeur pour <input type="datetime-local"> */
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value: string): string | null {
  if (!value) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}
