import { SmsComposer, autoSmsBody } from "@/lib/sms-composer";
import { createFileRoute, Link } from "@tanstack/react-router";
import { LogoutButton } from "@/components/SiteGate";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  ChevronDown,
  Heart,
  MapPin,
  MessageSquare,
  Phone,
  ThumbsUp,
  Trash2,
  UserCheck,
  X,
} from "lucide-react";
import {
  CLIENT_STATUS_LABEL,
  STATUS_OPTIONS,
  duplicatePhoneNames,
  formatDate,
  fromLocalInput,
  removeRecord,
  setNotes,
  toggleStatus,
  toLocalInput,
  prospectKey,
  toggleClient,
  toggleDone,
  toggleFavorite,
  updateRecordFields,
  useStore,
  OWNERS,
  OWNER_LABEL,
  setOwner,
  type Owner,
  type ClientStatus,
  type SavedRecord,
  markSmsSent,
} from "@/lib/store";
import { bumpMessageCounter } from "@/lib/message-counter";

function DuplicatePhoneAlert({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <p className="mt-2 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-400">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>Alerte : même numéro de téléphone que {names.join(", ")}</span>
    </p>
  );
}

function markInterested(r: SavedRecord) {
  if (!r.client) toggleClient(r.prospect);
  if (!r.statuses.includes("interested")) toggleStatus(r.prospect, "interested");
}

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Espace administrateur — Prospect Finder" },
      {
        name: "description",
        content:
          "Suivi de prospection : favoris partagés, clients, statuts, rendez-vous, montants et notes.",
      },
      { property: "og:title", content: "Espace administrateur — Prospect Finder" },
      {
        property: "og:description",
        content: "Favoris, clients, statuts, rendez-vous et montants de prospection.",
      },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  return <AdminDashboard />;
}

type SectionVariant = "favorites" | "interested" | "clients" | "done";

function AdminDashboard() {
  const store = useStore();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | ClientStatus>("all");
  const [owner, setOwnerFilter] = useState<"all" | Owner | null>(null);
  const [openFav, setOpenFav] = useState(true);
  const [openContacted, setOpenContacted] = useState(false);
  const [openInterested, setOpenInterested] = useState(true);
  const [openClients, setOpenClients] = useState(true);
  const [openRefused, setOpenRefused] = useState(false);
  const [openDone, setOpenDone] = useState(false);
  const [smsProspect, setSmsProspect] = useState<SavedRecord["prospect"] | null>(null);

  function openSms(p: SavedRecord["prospect"]) {
    if (!p.phone) return;
    sendSms(p, "normal", autoSmsBody(p.name, p.address));
  }

  function sendSms(p: SavedRecord["prospect"], mode: "normal" | "corse" | "empty", custom?: string) {
    if (!p.phone) return;
    const digits = p.phone.replace(/[^\d+]/g, "");
    if (mode === "empty") {
      window.location.href = `sms:${digits}`;
      setSmsProspect(null);
      return;
    }
    const body = custom ??
      (mode === "corse"
        ? `Bonjour,\n\nJe me permets de vous contacter concernant ${p.name}.\n\nJe suis un jeune d'Aullène et je crée des sites internet professionnels pour les entreprises. En recherchant des entreprises corses sur Google Maps, je suis tombé sur votre établissement et j'ai remarqué que vous ne disposiez pas actuellement de site internet.\n\nJe réalise des sites adaptés à chaque entreprise, avec un tarif établi sur devis selon le projet, les fonctionnalités souhaitées et le travail nécessaire.\n\nSi cela peut vous intéresser, je serais ravi de vous montrer ce qu'il serait possible de réaliser pour votre entreprise, sans engagement.\n\nCorsica Isula Web`
        : `Bonjour,\n\nJe me permets de vous contacter concernant ${p.name}.\n\nJe crée des sites internet professionnels pour les entreprises et je suis tombé sur votre établissement en effectuant une recherche sur Google Maps. J'ai remarqué que vous ne disposiez pas actuellement de site internet.\n\nJe réalise des sites adaptés à chaque entreprise. Le tarif est établi sur devis selon le projet, les fonctionnalités souhaitées et le travail nécessaire à sa réalisation.\n\nSi cela peut vous intéresser, je peux vous présenter ce qu'il serait possible de réaliser pour votre entreprise, sans engagement.\n\nCorsica Isula Web`);
    markSmsSent(p);
    bumpMessageCounter();
    window.location.href = `sms:${digits}?body=${encodeURIComponent(body)}`;
    setSmsProspect(null);
  }

  const records = useMemo(() => Object.values(store), [store]);

  const ownerStats = useMemo(
    () =>
      OWNERS.map((o) => {
        const mine = records.filter((r) => r.owner === o);
        return {
          owner: o,
          favorites: mine.filter((r) => r.favorite).length,
          sms: mine.filter((r) => r.statuses.includes("sms_sent")).length,
          interested: mine.filter((r) => r.statuses.includes("interested")).length,
          clients: mine.filter((r) => r.client).length,
        };
      }),
    [records],
  );

  const scoped = useMemo(
    () =>
      owner === null || owner === "all"
        ? records
        : records.filter((r) => r.owner === owner),
    [records, owner],
  );

  const stats = useMemo(() => {
    const clients = scoped.filter((r) => r.client);
    const sold = scoped.reduce((s, r) => s + (r.amountSold ?? 0), 0);
    return {
      favorites: scoped.filter((r) => r.favorite).length,
      clients: clients.length,
      interested: (owner === "jacques" ? records : scoped).filter((r) =>
        r.statuses.includes("interested"),
      ).length,
      appointment: scoped.filter((r) => r.statuses.includes("appointment")).length,
      done: scoped.filter((r) => r.done).length,
      sold,
    };
  }, [scoped, records, owner]);

  const q = query.trim().toLowerCase();
  const match = (r: SavedRecord) =>
    (q === "" || r.prospect.name.toLowerCase().includes(q)) &&
    (filter === "all" || r.statuses.includes(filter));

  const visible = scoped.filter(match);
  const favorites = visible.filter((r) => r.favorite);
  /** Contacté = SMS envoyé, appelé ou à appeler, regroupés ensemble. */
  const contacted = visible.filter(
    (r) =>
      r.statuses.includes("sms_sent") ||
      r.statuses.includes("called") ||
      r.statuses.includes("to_call"),
  );
  /**
   * Intéressés : Jacques (admin principal) voit aussi, en lecture, les intéressés
   * de JB et Louis. Les autres ne voient que les leurs.
   */
  const interested =
    owner === "jacques"
      ? records.filter(match).filter((r) => r.statuses.includes("interested"))
      : visible.filter((r) => r.statuses.includes("interested"));
  const clients = visible.filter((r) => r.client && !r.statuses.includes("interested"));
  const refused = visible.filter(
    (r) => r.statuses.includes("refused") || r.statuses.includes("not_interested"),
  );
  const doneRecords = visible.filter((r) => r.done);

  const header = (
    <header className="flex items-center gap-3">
      <LogoutButton />
      <Link
        to="/"
        aria-label="Retour"
        className="flex size-10 shrink-0 items-center justify-center rounded-full border border-border bg-surface"
      >
        <ArrowLeft className="size-4" />
      </Link>
      <div className="min-w-0">
        <h1 className="truncate text-xl font-bold">Espace administrateur</h1>
        <p className="text-xs text-muted-foreground">Données synchronisées entre appareils</p>
      </div>
    </header>
  );

  if (owner === null) {
    return (
      <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6 safe-bottom">
        {header}
        <h2 className="mt-10 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
          Choisissez une personne
        </h2>
        <div className="mt-4 space-y-3">
          {ownerStats.map((s) => (
            <button
              key={s.owner}
              onClick={() => setOwnerFilter(s.owner)}
              className="flex w-full items-center justify-between gap-4 rounded-2xl border border-border bg-surface px-5 py-5 text-left transition-colors hover:border-gold"
            >
              <span>
                <span className="block text-lg font-bold text-foreground">{OWNER_LABEL[s.owner]}</span>
                <span className="mt-1 block text-xs text-muted-foreground">
                  {s.favorites} enregistrés · {s.sms} contactés · {s.interested} intéressés · {s.clients} clients
                </span>
              </span>
              <ChevronDown className="size-5 -rotate-90 text-muted-foreground" />
            </button>
          ))}
          <button
            onClick={() => setOwnerFilter("all")}
            className="w-full rounded-2xl border border-border bg-surface px-4 py-4 text-sm font-medium text-muted-foreground"
          >
            Tout voir ({records.length})
          </button>
        </div>

        <Link
          to="/interesses"
          className="mt-6 flex w-full items-center justify-center gap-2 rounded-2xl border border-gold/40 bg-gold/10 py-4 text-sm font-semibold text-gold transition-colors hover:bg-gold/15"
        >
          Intéressés
        </Link>
      </main>
    );
  }


  const ownerTitle = owner === "all" ? "Tous les prospects" : OWNER_LABEL[owner];

  return (
    <main className="mx-auto min-h-screen w-full max-w-3xl px-4 pb-16 pt-8 sm:px-6 safe-bottom">
      {header}

      <section className="mt-6 flex items-center justify-between gap-3 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-3">
        <span className="text-base font-bold text-gold">{ownerTitle}</span>
        <button
          onClick={() => setOwnerFilter(null)}
          className="rounded-full border border-border bg-surface px-3 py-1.5 text-xs font-medium text-muted-foreground"
        >
          Changer
        </button>
      </section>

      <section className="mt-8 space-y-3">
        <input

          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher par nom…"
          className="h-12 w-full rounded-xl border border-border bg-input px-4 text-base placeholder:text-muted-foreground focus:border-gold focus:outline-none"
        />
        <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:flex-wrap sm:px-0">
          {(["all", ...STATUS_OPTIONS] as const).map((f) => (
            <button
              key={f}
              onClick={() => setFilter(f)}
              className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium ${
                filter === f
                  ? "border-gold bg-gold/15 text-gold"
                  : "border-border bg-surface text-muted-foreground"
              }`}
            >
              {f === "all" ? "Tous les statuts" : CLIENT_STATUS_LABEL[f]}
            </button>
          ))}
        </div>
      </section>


      <Accordion
        title="Enregistrés"
        count={favorites.length}
        open={openFav}
        onToggle={() => setOpenFav((v) => !v)}
        variant="favorites"
      >
        {favorites.length === 0 && <Empty text="Aucun favori enregistré." />}
        {favorites.map((r) => (
          <ProspectRow key={r.key} record={r} variant="favorites" onSms={openSms} />
        ))}
      </Accordion>

      <Accordion
        title="Contactés"
        count={contacted.length}
        open={openContacted}
        onToggle={() => setOpenContacted((v) => !v)}
        variant="interested"
      >
        {contacted.length === 0 && <Empty text="Aucun prospect contacté." />}
        {contacted.map((r) => (
          <ProspectRow key={r.key} record={r} variant="interested" onSms={openSms} />
        ))}
      </Accordion>

      <Accordion
        title="Intéressés"
        count={interested.length}
        open={openInterested}
        onToggle={() => setOpenInterested((v) => !v)}
        variant="interested"
      >
        {interested.length === 0 && <Empty text="Aucun prospect intéressé." />}
        {interested.map((r) => (
          <ProspectRow
            key={r.key}
            record={r}
            variant="interested"
            onSms={openSms}
            originOwner={owner === "jacques" && r.owner && r.owner !== "jacques" ? r.owner : null}
          />
        ))}
      </Accordion>

      <Accordion
        title="Clients (en cours)"
        count={clients.length}
        open={openClients}
        onToggle={() => setOpenClients((v) => !v)}
        variant="clients"
      >
        {clients.length === 0 && <Empty text="Aucun client enregistré." />}
        {clients.map((r) => (
          <ProspectRow key={r.key} record={r} variant="clients" onSms={openSms} />
        ))}
      </Accordion>

      <Accordion
        title="Pas intéressés"
        count={refused.length}
        open={openRefused}
        onToggle={() => setOpenRefused((v) => !v)}
        variant="done"
      >
        {refused.length === 0 && <Empty text="Aucun refus enregistré." />}
        {refused.map((r) => (
          <ProspectRow key={r.key} record={r} variant="done" onSms={openSms} />
        ))}
      </Accordion>

      <Accordion
        title="Déjà réalisés"
        count={doneRecords.length}
        open={openDone}
        onToggle={() => setOpenDone((v) => !v)}
        variant="done"
      >
        {doneRecords.length === 0 && <Empty text="Aucun site réalisé pour le moment." />}
        {doneRecords.map((r) => (
          <ProspectRow key={r.key} record={r} variant="done" onSms={openSms} />
        ))}
      </Accordion>



      {smsProspect && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-4 backdrop-blur-sm sm:items-center"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSmsProspect(null);
          }}
        >
          <div className="w-full max-w-xs animate-in rounded-2xl border border-border bg-surface p-5 shadow-2xl fade-in slide-in-from-bottom-4 duration-200">
            <DuplicatePhoneAlert
              names={duplicatePhoneNames(
                store,
                smsProspect.phone,
                prospectKey(smsProspect),
                smsProspect.id,
                smsProspect.name,
                smsProspect.address,
              )}
            />
            <p className="mt-2 text-center text-sm font-medium text-foreground">Quel message souhaitez-vous utiliser ?</p>
            <SmsComposer
              name={smsProspect.name}
              address={smsProspect.address}
              onSend={(b) => sendSms(smsProspect, "normal", b)}
              onEmpty={() => sendSms(smsProspect, "empty")}
            />
            <button
              type="button"
              onClick={() => setSmsProspect(null)}
              className="mt-3 w-full text-center text-xs text-muted-foreground hover:text-foreground"
            >
              Annuler
            </button>
          </div>
        </div>
      )}
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-2xl border border-border bg-surface p-4 text-center">
      <p className="text-2xl font-bold text-gold">{value}</p>
      <p className="mt-1 text-[0.65rem] uppercase tracking-wider text-muted-foreground">{label}</p>
    </div>
  );
}

function Accordion({
  title,
  count,
  open,
  onToggle,
  variant,
  children,
}: {
  title: string;
  count: number;
  open: boolean;
  onToggle: () => void;
  variant: SectionVariant;
  children: React.ReactNode;
}) {
  const theme = sectionTheme[variant];
  return (
    <section className={`mt-12 rounded-2xl border p-4 sm:p-5 ${theme.outer}`}>
      <button
        onClick={onToggle}
        aria-expanded={open}
        className={`flex h-12 w-full items-center justify-between rounded-xl border px-4 text-base font-semibold ${theme.header}`}
      >
        <span>
          {title} <span className="text-muted-foreground">({count})</span>
        </span>
        <ChevronDown className={`size-5 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && <div className="mt-5 space-y-4">{children}</div>}
    </section>
  );
}

const sectionTheme: Record<
  SectionVariant,
  { outer: string; header: string; row: string; rowOpen: string }
> = {
  favorites: {
    outer: "border-gold/20 bg-gold/[0.03]",
    header: "border-gold/20 bg-gold/10 text-gold",
    row: "border-gold/15 bg-surface hover:bg-gold/[0.04]",
    rowOpen: "border-gold/30 bg-surface",
  },
  interested: {
    outer: "border-section-interested/20 bg-section-interested/[0.04]",
    header: "border-section-interested/25 bg-section-interested/10 text-section-interested",
    row: "border-section-interested/15 bg-surface hover:bg-section-interested/[0.04]",
    rowOpen: "border-section-interested/30 bg-surface",
  },
  clients: {
    outer: "border-section-clients/20 bg-section-clients/[0.04]",
    header: "border-section-clients/25 bg-section-clients/10 text-section-clients",
    row: "border-section-clients/15 bg-surface hover:bg-section-clients/[0.04]",
    rowOpen: "border-section-clients/30 bg-surface",
  },
  done: {
    outer: "border-section-done/20 bg-section-done/[0.04]",
    header: "border-section-done/25 bg-section-done/10 text-section-done",
    row: "border-section-done/15 bg-surface hover:bg-section-done/[0.04]",
    rowOpen: "border-section-done/30 bg-surface",
  },
};

function ProspectRow({
  record: r,
  variant,
  onSms,
  originOwner = null,
}: {
  record: SavedRecord;
  variant: SectionVariant;
  onSms: (p: SavedRecord["prospect"]) => void;
  /** Remontée depuis un autre utilisateur : affiche « Intéressé de X ». */
  originOwner?: Owner | null;
}) {
  const [open, setOpen] = useState(false);
  const store = useStore();
  const p = r.prospect;
  const theme = sectionTheme[variant];
  const dupes = duplicatePhoneNames(
    store,
    p.phone || r.contactPhone,
    r.key,
    p.id,
    p.name,
    p.address,
  );

  return (
    <article className={`rounded-2xl border transition-colors ${open ? theme.rowOpen : theme.row}`}>
      <div className="p-3 sm:p-4">
        <div className="flex items-start gap-2">
          <button
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="min-w-0 flex-1 text-left"
          >
            <span className="block truncate text-sm font-semibold">{p.name}</span>
            <span className="mt-0.5 block truncate text-xs text-muted-foreground">
              {cityOf(p.address)}
              {p.phone ? ` · ${p.phone}` : ""}
            </span>
            <span className="mt-1.5 flex flex-wrap items-center gap-1.5">
              <StatusBadge statuses={r.statuses} />
              {originOwner && (
                <span className="rounded-full border border-gold/30 bg-gold/10 px-2 py-0.5 text-xs font-semibold text-gold">
                  Intéressé de {OWNER_LABEL[originOwner]}
                </span>
              )}
              {dupes.length > 0 && (
                <span className="flex items-center gap-1 rounded-full bg-red-500/15 px-2 py-0.5 text-xs font-semibold text-red-400">
                  <AlertTriangle className="size-3.5" /> Numéro en double
                </span>
              )}
              {r.amountSold && r.amountSold > 0 && (
                <span className="rounded-full bg-gold/10 px-2 py-0.5 text-xs font-medium text-gold">
                  {r.amountSold.toLocaleString("fr-FR")} €
                </span>
              )}
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-1.5">
            {p.phone && (
              <>
                <button
                  type="button"
                  onClick={() => onSms(p)}
                  aria-label={`Préparer un SMS pour ${p.name}`}
                  className="flex size-9 items-center justify-center rounded-full border border-border bg-surface-strong text-muted-foreground hover:border-gold/50 hover:text-gold"
                >
                  <MessageSquare className="size-4" />
                </button>
                <a
                  href={`tel:${p.phone.replace(/\s/g, "")}`}
                  aria-label={`Appeler ${p.name}`}
                  className="flex size-9 items-center justify-center rounded-full border border-border bg-surface-strong text-muted-foreground hover:border-gold/50 hover:text-gold"
                >
                  <Phone className="size-4" />
                </a>
              </>
            )}
            <button
              onClick={() => setOpen((v) => !v)}
              aria-label="Ouvrir la fiche"
              aria-expanded={open}
              className="flex size-9 items-center justify-center rounded-full text-muted-foreground"
            >
              <ChevronDown className={`size-5 transition-transform ${open ? "rotate-180" : ""}`} />
            </button>
          </div>
        </div>
        <OwnerSelect record={r} />
      </div>


      {open && (
        <div className="border-t border-border/60 px-4 pb-5 pt-4 sm:px-5">
          <header className="space-y-2">
            <p className="text-xs uppercase tracking-wider text-muted-foreground">{p.category}</p>
            <p className="flex gap-2 text-sm text-muted-foreground">
              <MapPin className="mt-0.5 size-4 shrink-0" />
              <span className="min-w-0 break-words">{p.address}</span>
            </p>
            {p.phone && (
              <p className="flex items-center gap-2 text-sm text-muted-foreground">
                <Phone className="size-4 shrink-0" />
                <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="text-foreground">
                  {p.phone}
                </a>
                <button
                  type="button"
                  onClick={() => onSms(p)}
                  aria-label={`Préparer un SMS pour ${p.name}`}
                  title="Préparer un SMS"
                  className="ml-1 flex size-8 items-center justify-center rounded-full border border-border bg-surface-strong text-muted-foreground transition-colors hover:border-gold/50 hover:text-gold"
                >
                  <MessageSquare className="size-4" />
                </button>
              </p>
            )}
            <DuplicatePhoneAlert names={dupes} />
          </header>

          <div className="mt-5">
            <FieldLabel>Statut</FieldLabel>
            <div className="mt-2 flex flex-wrap gap-2">
              {STATUS_OPTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => toggleStatus(p, s)}
                  aria-pressed={r.statuses.includes(s)}
                  className={`h-9 rounded-full border px-3 text-xs font-semibold ${
                    r.statuses.includes(s)
                      ? "border-gold bg-gold/15 text-gold"
                      : "border-border bg-surface-strong text-muted-foreground"
                  }`}
                >
                  {CLIENT_STATUS_LABEL[s]}
                </button>
              ))}
            </div>
          </div>

          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <Field label="Nom du contact">
              <input
                value={r.contactName}
                onChange={(e) => updateRecordFields(p, { contactName: e.target.value })}
                placeholder="Prénom Nom"
                className={inputCls}
              />
            </Field>
            <Field label="Téléphone">
              <input
                value={r.contactPhone}
                onChange={(e) => updateRecordFields(p, { contactPhone: e.target.value })}
                placeholder="06 12 34 56 78"
                inputMode="tel"
                className={inputCls}
              />
            </Field>
            <DateField
              label="Rendez-vous"
              value={r.appointmentAt}
              onChange={(v) => updateRecordFields(p, { appointmentAt: v })}
            />
            <div className="grid grid-cols-2 gap-4">
              <Field label="Montant prévu (€)">
                <input
                  type="number"
                  inputMode="decimal"
                  value={r.amountPlanned ?? ""}
                  onChange={(e) =>
                    updateRecordFields(p, {
                      amountPlanned: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                  className={inputCls}
                />
              </Field>
              <Field label="Montant vendu (€)">
                <input
                  type="number"
                  inputMode="decimal"
                  value={r.amountSold ?? ""}
                  onChange={(e) =>
                    updateRecordFields(p, {
                      amountSold: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                  className={inputCls}
                />
              </Field>
            </div>
          </div>

          <div className="mt-5">
            <FieldLabel>Notes</FieldLabel>
            <textarea
              value={r.notes}
              onChange={(e) => setNotes(p, e.target.value)}
              rows={3}
              placeholder="Appelé lundi, à rappeler, devis envoyé…"
              className="mt-2 w-full rounded-xl border border-border bg-input p-3 text-base placeholder:text-muted-foreground focus:border-gold focus:outline-none"
            />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-3">
            <ActionButton
              active={r.favorite}
              onClick={() => toggleFavorite(p)}
              icon={<Heart className={`size-4 ${r.favorite ? "fill-current" : ""}`} />}
              label="Favori"
            />
            <ActionButton
              active={r.statuses.includes("interested")}
              onClick={() => markInterested(r)}
              icon={<ThumbsUp className="size-4" />}
              label="Intéressé"
            />
            <ActionButton
              active={r.client}
              onClick={() => toggleClient(p)}
              icon={<UserCheck className="size-4" />}
              label="Client"
            />
            <ActionButton
              active={r.done}
              onClick={() => toggleDone(p)}
              icon={<CheckCircle2 className="size-4" />}
              label="Réalisé"
            />
            <a
              href={p.mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-strong text-sm font-semibold"
            >
              <MapPin className="size-4" /> Maps
            </a>
            <RemoveButton onClick={() => removeRecord(r.key)} />
          </div>

          <footer className="mt-5 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
            {r.clientAt && <span>Client depuis le {formatDate(r.clientAt)}</span>}
            {r.doneAt && (
              <span className="flex items-center gap-1 text-gold">
                <CheckCircle2 className="size-3.5" /> Réalisé le {formatDate(r.doneAt)}
              </span>
            )}
            <span>Modifié : {formatDate(r.updatedAt)}</span>
          </footer>
        </div>
      )}
    </article>
  );
}

/** Ville extraite de l'adresse Google (ex. "12 rue X, 20000 Ajaccio, France"). */
function cityOf(address: string): string {
  const parts = address.split(",").map((x) => x.trim()).filter(Boolean);
  const withZip = parts.find((x) => /\d{5}/.test(x));
  const city = withZip ? withZip.replace(/\d{5}/, "").trim() : (parts[parts.length - 2] ?? parts[0] ?? "");
  return city || address;
}

/** Redirection rapide du prospect vers Jacques / JB / Louis (aucune donnée perdue). */
function OwnerSelect({ record: r }: { record: SavedRecord }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-1.5">
      <span className="text-[0.65rem] uppercase tracking-wider text-muted-foreground">Rediriger vers</span>
      {OWNERS.map((o) => (
        <button
          key={o}
          type="button"
          onClick={() => setOwner(r.prospect, r.owner === o ? null : o)}
          aria-pressed={r.owner === o}
          className={`h-7 rounded-full border px-2.5 text-xs font-semibold ${
            r.owner === o
              ? "border-gold bg-gold/15 text-gold"
              : "border-border bg-surface-strong text-muted-foreground"
          }`}
        >
          {OWNER_LABEL[o]}
        </button>
      ))}
    </div>
  );
}

function StatusBadge({ statuses }: { statuses: ClientStatus[] }) {
  if (statuses.length === 0) return <span className="text-xs text-muted-foreground">—</span>;
  const colors: Record<ClientStatus, string> = {
    to_call: "bg-orange-500/10 text-orange-400 border-orange-500/20",
    called: "bg-blue-500/10 text-blue-400 border-blue-500/20",
    interested: "bg-emerald-500/10 text-emerald-400 border-emerald-500/20",
    follow_up: "bg-yellow-500/10 text-yellow-400 border-yellow-500/20",
    appointment: "bg-purple-500/10 text-purple-400 border-purple-500/20",
    building: "bg-cyan-500/10 text-cyan-400 border-cyan-500/20",
    sold: "bg-gold/10 text-gold border-gold/20",
    refused: "bg-red-500/10 text-red-400 border-red-500/20",
    sms_sent: "bg-pink-500/10 text-pink-400 border-pink-500/20",
    reminder: "bg-amber-500/10 text-amber-400 border-amber-500/20",
    waiting: "bg-slate-500/10 text-slate-300 border-slate-500/20",
    pending: "bg-muted/20 text-muted-foreground border-border",
    not_interested: "bg-red-500/10 text-red-400 border-red-500/20",
  };
  return (
    <>
      {statuses.map((status) => (
        <span
          key={status}
          className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-semibold ${colors[status]}`}
        >
          {CLIENT_STATUS_LABEL[status]}
        </span>
      ))}
    </>
  );
}

const inputCls =
  "h-11 w-full rounded-xl border border-border bg-input px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-gold focus:outline-none";

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="block text-xs font-semibold uppercase tracking-wider text-muted-foreground">
      {children}
    </span>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <FieldLabel>{label}</FieldLabel>
      <div className="mt-2">{children}</div>
    </label>
  );
}

function DateField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  return (
    <div>
      <FieldLabel>{label}</FieldLabel>
      <div className="relative mt-2">
        <input
          type="datetime-local"
          value={toLocalInput(value)}
          onChange={(e) => onChange(fromLocalInput(e.target.value))}
          className={`${inputCls} pr-10`}
        />
        {value && (
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onChange(null);
            }}
            aria-label={`Supprimer ${label.toLowerCase()}`}
            className="absolute right-2 top-1/2 flex size-7 -translate-y-1/2 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-gold/10 hover:text-gold"
          >
            <X className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <p className="py-6 text-center text-sm text-muted-foreground">{text}</p>;
}

function ActionButton({
  active,
  onClick,
  icon,
  label,
}: {
  active: boolean;
  onClick: () => void;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      onClick={onClick}
      className={`flex h-11 items-center justify-center gap-1.5 rounded-xl border px-2 text-xs font-semibold ${
        active
          ? "border-gold bg-gold/15 text-gold"
          : "border-border bg-surface-strong text-muted-foreground"
      }`}
    >
      {icon} {label}
    </button>
  );
}

function RemoveButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface px-2 text-xs font-semibold text-muted-foreground"
    >
      <Trash2 className="size-4" /> Retirer
    </button>
  );
}
