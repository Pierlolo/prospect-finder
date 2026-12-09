import { SmsComposer, autoSmsBody } from "@/lib/sms-composer";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  ArrowLeft,
  Bell,
  BellOff,
  CalendarClock,

  CalendarPlus,
  ChevronDown,
  MessageSquare,
  Phone,
  Trash2,
  UserPlus,
  UserCheck,
} from "lucide-react";
import { LogoutButton } from "@/components/SiteGate";
import {
  disablePush,
  enablePush,
  getPushState,
  isIos,
  testPush,
  type PushState,
} from "@/lib/push";

import {
  CLIENT_STATUS_LABEL,
  formatDate,
  fromLocalInput,
  normalizePhone,
  removeRecord,
  setNotes,
  toggleClient,
  toggleStatus,
  toLocalInput,
  updateRecordFields,
  useStore,
  OWNER_LABEL,
  type ClientStatus,
  type SavedRecord,
  markSmsSent,
} from "@/lib/store";
import { bumpMessageCounter } from "@/lib/message-counter";


const FOLLOW_STATUSES: ClientStatus[] = ["reminder", "waiting", "appointment"];

/** Extrait la ville d'une adresse française ("12 rue X, 20250 Corte, France"). */
function cityOf(address: string): string {
  const parts = address
    .split(",")
    .map((s) => s.trim())
    .filter((s) => s && !/^france$/i.test(s));
  const last = parts[parts.length - 1] ?? "";
  return last.replace(/^\d{4,5}\s*/, "") || "—";
}

function sameDay(iso: string | null, ref: Date) {
  if (!iso) return false;
  const d = new Date(iso);
  return (
    d.getFullYear() === ref.getFullYear() &&
    d.getMonth() === ref.getMonth() &&
    d.getDate() === ref.getDate()
  );
}

function startOfTodayMs() {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).getTime();
}

/** Télécharge / partage un fichier — sur mobile, le partage ouvre Contacts ou Calendrier. */
async function deliverFile(filename: string, mime: string, content: string) {
  const file = new File([content], filename, { type: mime });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  try {
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file] });
      return;
    }
  } catch {
    /* l'utilisateur a annulé ou le partage a échoué → repli sur le téléchargement */
  }
  const blob = new Blob([content], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 8000);
}

/**
 * Ouvre directement la fiche « Nouveau contact » de l'iPhone :
 * on navigue vers la vCard servie en inline (Safari l'ouvre dans Contacts,
 * sans téléchargement manuel).
 */
function saveContact(r: SavedRecord) {
  const name = r.prospect.name.replace(/[\r\n;,]/g, " ").trim() || "Contact";
  const phone = r.contactPhone || r.prospect.phone || "";
  const params = new URLSearchParams({
    name,
    phone,
    address: r.prospect.address || "",
    notes: r.notes || "",
  });
  window.location.href = `/api/public/vcf?${params.toString()}`;
}

function icsStamp(d: Date) {
  return `${d.toISOString().replace(/[-:]/g, "").split(".")[0]}Z`;
}

/** Crée un événement « Rappeler – Entreprise » d'1 h avec alerte au début. */
function addToCalendar(r: SavedRecord) {
  if (!r.nextFollowUpAt) return;
  const start = new Date(r.nextFollowUpAt);
  const end = new Date(start.getTime() + 60 * 60 * 1000);
  const name = r.prospect.name.replace(/[\r\n]/g, " ").trim();
  const phone = r.contactPhone || r.prospect.phone || "";
  const desc = [phone ? `Téléphone : ${phone}` : "", r.notes?.replace(/[\r\n]+/g, " ") ?? ""]
    .filter(Boolean)
    .join("\\n");
  const ics = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Prospect Finder//FR",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${r.key}-${start.getTime()}@prospect-finder`,
    `DTSTAMP:${icsStamp(new Date())}`,
    `DTSTART:${icsStamp(start)}`,
    `DTEND:${icsStamp(end)}`,
    `SUMMARY:Rappeler - ${name}`,
    desc ? `DESCRIPTION:${desc}` : "",
    r.prospect.address ? `LOCATION:${r.prospect.address.replace(/[\r\n,]/g, " ")}` : "",
    "BEGIN:VALARM",
    "TRIGGER:PT0M",
    "ACTION:DISPLAY",
    `DESCRIPTION:Rappeler - ${name}`,
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
  ]
    .filter(Boolean)
    .join("\r\n");
  void deliverFile(`rappel-${name || "prospect"}.ics`, "text/calendar", ics);
}


export const Route = createFileRoute("/interesses")({
  head: () => ({
    meta: [
      { title: "Intéressés — Prospect Finder" },
      {
        name: "description",
        content:
          "Suivi des prospects intéressés : rappels du jour, rendez-vous, notes, budget et contact rapide.",
      },
      { property: "og:title", content: "Intéressés — Prospect Finder" },
      {
        property: "og:description",
        content: "Rappels du jour, rendez-vous et suivi des prospects intéressés.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: InterestedPage,
});

function InterestedPage() {
  const store = useStore();
  const [query, setQuery] = useState("");
  const [smsRecord, setSmsRecord] = useState<SavedRecord | null>(null);
  const [deleteRecord, setDeleteRecord] = useState<SavedRecord | null>(null);


  const interested = useMemo(() => {
    const q = query.trim().toLowerCase();
    const qDigits = normalizePhone(query);
    return Object.values(store)
      .filter((r) => r.statuses.includes("interested"))
      .filter((r) => {
        if (!q) return true;
        const phones = `${normalizePhone(r.prospect.phone)} ${normalizePhone(r.contactPhone)}`;
        return (
          r.prospect.name.toLowerCase().includes(q) ||
          (qDigits.length >= 3 && phones.includes(qDigits))
        );
      })
      .sort((a, b) => {
        const av = a.nextFollowUpAt ? new Date(a.nextFollowUpAt).getTime() : Infinity;
        const bv = b.nextFollowUpAt ? new Date(b.nextFollowUpAt).getTime() : Infinity;
        return av - bv;
      });
  }, [store, query]);

  // Recalcul automatique au changement de jour (00:00:00)
  const [dayTick, setDayTick] = useState(() => new Date().toDateString());
  useEffect(() => {
    const now = new Date();
    const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
    const t = setTimeout(() => setDayTick(new Date().toDateString()), midnight.getTime() - now.getTime());
    return () => clearTimeout(t);
  }, [dayTick]);

  const todayList = useMemo(() => {
    const today = new Date();
    // uniquement la date de rappel/rendez-vous ACTUELLE de chaque fiche
    return interested.filter((r) => sameDay(r.nextFollowUpAt, today));
  }, [interested, dayTick]);

  const [upcoming, past] = useMemo(() => {
    const u: SavedRecord[] = [];
    const p: SavedRecord[] = [];
    const todayMs = startOfTodayMs();
    for (const r of interested) {
      if (r.nextFollowUpAt && new Date(r.nextFollowUpAt).getTime() < todayMs) {
        p.push(r);
      } else {
        u.push(r);
      }
    }
    return [
      u,
      p.sort((a, b) => {
        const av = a.nextFollowUpAt ? new Date(a.nextFollowUpAt).getTime() : 0;
        const bv = b.nextFollowUpAt ? new Date(b.nextFollowUpAt).getTime() : 0;
        return bv - av;
      }),
    ];
  }, [interested, dayTick]);


  function sendSms(r: SavedRecord, mode: "normal" | "corse" | "empty", custom?: string) {
    const phone = r.contactPhone || r.prospect.phone;
    if (!phone) return;
    const digits = phone.replace(/[^\d+]/g, "");
    if (mode === "empty") {
      window.location.href = `sms:${digits}`;
      setSmsRecord(null);
      return;
    }
    const name = r.prospect.name;
    const body = custom ??
      (mode === "corse"
        ? `Bonjour,\n\nJe me permets de vous contacter concernant ${name}.\n\nJe suis un jeune d'Aullène et je crée des sites internet professionnels pour les entreprises. En recherchant des entreprises corses sur Google Maps, je suis tombé sur votre établissement et j'ai remarqué que vous ne disposiez pas actuellement de site internet.\n\nJe réalise des sites adaptés à chaque entreprise, avec un tarif établi sur devis selon le projet, les fonctionnalités souhaitées et le travail nécessaire.\n\nSi cela peut vous intéresser, je serais ravi de vous montrer ce qu'il serait possible de réaliser pour votre entreprise, sans engagement.\n\nCorsica Isula Web`
        : `Bonjour,\n\nJe me permets de vous contacter concernant ${name}.\n\nJe crée des sites internet professionnels pour les entreprises et je suis tombé sur votre établissement en effectuant une recherche sur Google Maps. J'ai remarqué que vous ne disposiez pas actuellement de site internet.\n\nJe réalise des sites adaptés à chaque entreprise. Le tarif est établi sur devis selon le projet, les fonctionnalités souhaitées et le travail nécessaire à sa réalisation.\n\nSi cela peut vous intéresser, je peux vous présenter ce qu'il serait possible de réaliser pour votre entreprise, sans engagement.\n\nCorsica Isula Web`);
    markSmsSent(r.prospect);
    bumpMessageCounter();
    window.location.href = `sms:${digits}?body=${encodeURIComponent(body)}`;
    setSmsRecord(null);
  }

  return (
    <main className="mx-auto min-h-screen w-full max-w-2xl px-4 pb-16 pt-8 sm:px-6 safe-bottom">
      <div className="flex items-center justify-between gap-2">
        <LogoutButton />
        <Link
          to="/admin"
          className="flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-2 text-xs font-medium text-muted-foreground"
        >
          <ArrowLeft className="size-4" />
          Admin
        </Link>
      </div>

      <header className="mt-6">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.3em] text-gold">Suivi</p>
        <h1 className="mt-1 text-2xl font-bold text-foreground">Intéressés</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {interested.length} prospect{interested.length > 1 ? "s" : ""} à suivre
        </p>
      </header>

      <NotificationsPanel />

      <input

        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Rechercher une entreprise ou un numéro…"
        className="mt-5 h-12 w-full rounded-xl border border-border bg-input px-4 text-base placeholder:text-muted-foreground focus:border-gold focus:outline-none"
      />

      <section className="mt-8">
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          <CalendarClock className="size-4" />
          Aujourd’hui ({todayList.length})
        </h2>
        <div className="mt-3 space-y-2">
          {todayList.length === 0 && (
            <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-xs text-muted-foreground">
              Aucun rappel prévu aujourd’hui.
            </p>
          )}
          {todayList.map((r) => (
            <Card key={`t-${r.key}`} record={r} onSms={(r) => sendSms(r, "normal", autoSmsBody(r.prospect.name, r.prospect.address))} onDelete={setDeleteRecord} />
          ))}
        </div>
      </section>

      <section className="mt-8">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Tous les intéressés ({interested.length})
        </h2>
        <div className="mt-3 space-y-2">
          {interested.length === 0 && (
            <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-xs text-muted-foreground">
              Aucun prospect intéressé pour le moment.
            </p>
          )}
          {upcoming.map((r) => (
            <Card key={r.key} record={r} onSms={(r) => sendSms(r, "normal", autoSmsBody(r.prospect.name, r.prospect.address))} onDelete={setDeleteRecord} />
          ))}
          {past.length > 0 && (
            <div className="relative py-6">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t-2 border-dashed border-border" />
              </div>
              <div className="relative flex justify-center">
                <span className="bg-background px-4 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Passé
                </span>
              </div>
            </div>
          )}
          {past.map((r) => (
            <Card key={r.key} record={r} onSms={(r) => sendSms(r, "normal", autoSmsBody(r.prospect.name, r.prospect.address))} onDelete={setDeleteRecord} />
          ))}
        </div>
      </section>


      {smsRecord && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSmsRecord(null);
          }}
        >
          <div className="w-full max-w-xs rounded-2xl border border-border bg-surface p-5 shadow-2xl">
            <p className="text-center text-sm font-medium text-foreground">
              Quel message souhaitez-vous utiliser ?
            </p>
            <SmsComposer
              name={smsRecord.prospect.name}
              address={smsRecord.prospect.address}
              onSend={(b) => sendSms(smsRecord, "normal", b)}
              onEmpty={() => sendSms(smsRecord, "empty")}
            />
            <button
              type="button"
              onClick={() => setSmsRecord(null)}
              className="mt-3 w-full text-center text-xs text-muted-foreground"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {deleteRecord && (
        <DeleteConfirmModal
          record={deleteRecord}
          onConfirm={() => {
            removeRecord(deleteRecord.key);
            setDeleteRecord(null);
          }}
          onCancel={() => setDeleteRecord(null)}
        />
      )}
    </main>

  );
}

function Card({
  record: r,
  onSms,
  onDelete,
}: {
  record: SavedRecord;
  onSms: (r: SavedRecord) => void;
  onDelete: (r: SavedRecord) => void;
}) {

  const [open, setOpen] = useState(false);
  const p = r.prospect;
  const phone = r.contactPhone || p.phone || "";
  const active = FOLLOW_STATUSES.filter((s) => r.statuses.includes(s));

  return (
    <article className="rounded-2xl border border-border bg-surface">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-start justify-between gap-3 px-4 py-3 text-left"
      >
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-foreground">{p.name}</span>
          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
            {cityOf(p.address)}
            {phone ? ` · ${phone}` : ""}
          </span>
          <span className="mt-1 flex flex-wrap gap-1">
            {active.map((s) => (
              <span
                key={s}
                className="rounded-full border border-border px-2 py-0.5 text-[0.6rem] text-muted-foreground"
              >
                {CLIENT_STATUS_LABEL[s]}
              </span>
            ))}
            {r.nextFollowUpAt && (
              <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[0.6rem] text-gold">
                Rappel {formatDate(r.nextFollowUpAt)}
              </span>
            )}
          </span>
        </span>
        <ChevronDown
          className={`mt-1 size-4 shrink-0 text-muted-foreground transition-transform ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div className="space-y-4 border-t border-border px-4 py-4">
          <div className="grid grid-cols-2 gap-2 text-xs text-muted-foreground">
            <p>
              Dernier contact
              <span className="mt-0.5 block text-foreground">{formatDate(r.lastContactAt)}</span>
            </p>
            <p>
              Responsable
              <span className="mt-0.5 block text-foreground">
                {r.owner ? OWNER_LABEL[r.owner] : "—"}
              </span>
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {FOLLOW_STATUSES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => toggleStatus(p, s)}
                className={`rounded-full border px-3 py-1.5 text-xs font-medium ${
                  r.statuses.includes(s)
                    ? "border-gold bg-gold/15 text-gold"
                    : "border-border bg-surface-strong text-muted-foreground"
                }`}
              >
                {CLIENT_STATUS_LABEL[s]}
              </button>
            ))}
          </div>

          <label className="block text-xs text-muted-foreground">
            Prochain rappel
            <div className="mt-1 flex gap-2">
              <input
                type="datetime-local"
                value={toLocalInput(r.nextFollowUpAt)}
                onChange={(e) =>
                  updateRecordFields(p, { nextFollowUpAt: fromLocalInput(e.target.value) })
                }
                className="h-11 w-full rounded-xl border border-border bg-input px-3 text-sm text-foreground focus:border-gold focus:outline-none"
              />
              {r.nextFollowUpAt && (
                <button
                  type="button"
                  onClick={() => updateRecordFields(p, { nextFollowUpAt: null })}
                  className="h-11 shrink-0 rounded-xl border border-border px-3 text-xs text-muted-foreground"
                >
                  Effacer
                </button>
              )}
            </div>
            {r.nextFollowUpAt && (
              <button
                type="button"
                onClick={() => addToCalendar(r)}
                className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-border bg-surface-strong text-xs font-medium text-foreground"
              >
                <CalendarPlus className="size-4" />
                Ajouter au calendrier
              </button>
            )}
          </label>


          <label className="block text-xs text-muted-foreground">
            Budget / prix estimé (€)
            <input
              type="number"
              inputMode="decimal"
              value={r.amountPlanned ?? ""}
              onChange={(e) =>
                updateRecordFields(p, {
                  amountPlanned: e.target.value === "" ? null : Number(e.target.value),
                })
              }
              className="mt-1 h-11 w-full rounded-xl border border-border bg-input px-3 text-sm text-foreground focus:border-gold focus:outline-none"
            />
          </label>

          <label className="block text-xs text-muted-foreground">
            Notes
            <textarea
              value={r.notes}
              onChange={(e) => setNotes(p, e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-xl border border-border bg-input px-3 py-2 text-sm text-foreground focus:border-gold focus:outline-none"
            />
          </label>
        </div>
      )}

      <div className="grid grid-cols-5 gap-1 border-t border-border p-2">
        <Action
          icon={<Phone className="size-4" />}
          label="Appeler"
          disabled={!phone}
          onClick={() => {
            updateRecordFields(p, { lastContactAt: new Date().toISOString() });
            window.location.href = `tel:${phone.replace(/[^\d+]/g, "")}`;
          }}
        />
        <Action
          icon={<MessageSquare className="size-4" />}
          label="SMS"
          disabled={!phone}
          onClick={() => onSms(r)}
        />
        <Action
          icon={<UserPlus className="size-4" />}
          label="Contact"
          onClick={() => saveContact(r)}
        />
        <Action
          icon={<UserCheck className="size-4" />}
          label={r.client ? "Client ✓" : "Client"}
          highlight={r.client}
          onClick={() => toggleClient(p)}
        />
        <Action
          icon={<Trash2 className="size-4" />}
          label="Supprimer"
          onClick={() => onDelete(r)}
        />
      </div>

    </article>
  );
}

function Action({
  icon,
  label,
  onClick,
  disabled,
  highlight,
}: {
  icon: React.ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  highlight?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[0.65rem] font-medium transition-colors disabled:opacity-30 ${
        highlight ? "bg-gold/15 text-gold" : "text-muted-foreground hover:bg-surface-strong"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function DeleteConfirmModal({
  record,
  onConfirm,
  onCancel,
}: {
  record: SavedRecord;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
      onClick={(e) => {
        if (e.target === e.currentTarget) onCancel();
      }}
    >
      <div className="w-full max-w-xs rounded-2xl border border-border bg-surface p-5 shadow-2xl">
        <p className="text-center text-sm font-medium text-foreground">
          Voulez-vous vraiment supprimer cet intéressé ?
        </p>
        <p className="mt-2 text-center text-xs text-muted-foreground">{record.prospect.name}</p>
        <div className="mt-5 flex gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="h-12 flex-1 rounded-xl border border-border bg-surface-strong text-sm font-semibold text-muted-foreground"
          >
            Annuler
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className="h-12 flex-1 rounded-xl border border-red-500/50 bg-red-500/10 text-sm font-semibold text-red-400"
          >
            Confirmer
          </button>
        </div>
      </div>
    </div>
  );
}


/** Activation des notifications push iOS/Android pour les rappels programmés. */
function NotificationsPanel() {
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void getPushState().then(setState);
  }, []);

  if (state === null) return null;

  async function activate() {
    setBusy(true);
    setMessage(null);
    const res = await enablePush();
    setMessage(res.ok ? "Notifications activées sur cet appareil." : (res.error ?? "Échec."));
    setState(await getPushState());
    setBusy(false);
  }

  async function deactivate() {
    setBusy(true);
    await disablePush();
    setMessage("Notifications désactivées sur cet appareil.");
    setState(await getPushState());
    setBusy(false);
  }

  async function test() {
    setBusy(true);
    const res = await testPush();
    setMessage(res.ok ? "Notification de test envoyée." : (res.error ?? "Échec du test."));
    setBusy(false);
  }

  return (
    <section className="mt-5 rounded-2xl border border-border bg-surface p-4">
      <div className="flex items-start gap-3">
        {state === "on" ? (
          <Bell className="mt-0.5 size-4 shrink-0 text-gold" />
        ) : (
          <BellOff className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
        )}
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">Notifications de rappel</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {state === "on"
              ? "Vous recevez une notification à l’heure de chaque rappel, même l’application fermée."
              : state === "needs-install"
                ? "Sur iPhone : appuyez sur Partager, puis « Sur l’écran d’accueil ». Rouvrez ensuite Prospect Finder depuis l’icône pour activer les notifications."
                : state === "denied"
                  ? "Les notifications sont bloquées. Autorisez-les dans Réglages → Notifications → Prospect Finder."
                  : state === "unsupported"
                    ? "Ce navigateur ne prend pas en charge les notifications."
                    : "Activez-les pour être prévenu à l’heure exacte de chaque rappel."}
          </p>

          {(state === "off" || state === "on") && (
            <div className="mt-3 flex flex-wrap gap-2">
              {state === "off" ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void activate()}
                  className="h-10 rounded-xl border border-gold/50 bg-gold/10 px-4 text-xs font-semibold text-gold disabled:opacity-50"
                >
                  Activer les notifications
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void test()}
                    className="h-10 rounded-xl border border-border bg-surface-strong px-4 text-xs font-semibold text-foreground disabled:opacity-50"
                  >
                    Tester
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void deactivate()}
                    className="h-10 rounded-xl border border-border px-4 text-xs font-medium text-muted-foreground disabled:opacity-50"
                  >
                    Désactiver
                  </button>
                </>
              )}
            </div>
          )}

          {state === "needs-install" && isIos() && (
            <p className="mt-2 text-[0.65rem] text-muted-foreground">
              Cette étape n’est à faire qu’une seule fois.
            </p>
          )}

          {message && <p className="mt-2 text-xs text-gold">{message}</p>}
        </div>
      </div>
    </section>
  );
}
