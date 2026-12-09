import { SmsComposer, autoSmsBody } from "@/lib/sms-composer";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useMemo, useState } from "react";
import {
  Search,
  MapPin,
  Phone,
  Copy,
  Download,
  Loader2,
  Star,
  AlertTriangle,
  Info,
  Lock,
  Globe,
  RefreshCw,
  MessageSquare,
  SlidersHorizontal,
  Clock,
  Check,
} from "lucide-react";
import { toast } from "sonner";
import { LogoutButton } from "@/components/SiteGate";
import {
  ACTIVITIES,
  CORSICA,
  CORSICA_ZONES,
  CORSICA_ZONE_RADIUS_KM,
  FRANCE,
  FRANCE_REGIONS,
  REGION_ZONE_RADIUS_KM,
  RADII,
  SEARCH_MODES,
  STATUS_LABEL,
  dedupe,
  toCsv,
  type Prospect,
  type SearchMode,
  type SiteStatus,
} from "@/lib/prospects";
import { lookupProspectByName, searchProspects } from "@/lib/prospects.functions";
import {
  ASSIGN_DESTINATIONS,
  OWNERS,
  OWNER_LABEL,
  assignProspect,
  duplicatePhoneNames,
  prospectKey,
  useStore,
  type AssignDestination,
  type Owner,
  markSmsSent,
} from "@/lib/store";
import { bumpMessageCounter } from "@/lib/message-counter";

function AssignBar({
  prospect,
  currentOwner,
}: {
  prospect: Prospect;
  currentOwner: Owner | null;
}) {
  const [owner, setOwner] = useState<Owner>(currentOwner ?? "jacques");
  const [dest, setDest] = useState<AssignDestination>("saved");
  const [saved, setSaved] = useState(false);

  return (
    <div className="mt-3 rounded-xl border border-border bg-surface-strong p-3">
      <div className="flex gap-2">
        {OWNERS.map((o) => (
          <button
            key={o}
            type="button"
            onClick={() => {
              setOwner(o);
              setSaved(false);
            }}
            className={`h-9 flex-1 rounded-lg border text-xs font-semibold ${
              owner === o ? "border-gold bg-gold/15 text-gold" : "border-border text-muted-foreground"
            }`}
          >
            {OWNER_LABEL[o]}
          </button>
        ))}
      </div>
      <div className="mt-2 flex gap-2">
        <select
          value={dest}
          onChange={(e) => {
            setDest(e.target.value as AssignDestination);
            setSaved(false);
          }}
          className="h-10 min-w-0 flex-1 rounded-lg border border-border bg-input px-2 text-sm text-foreground focus:border-gold focus:outline-none"
        >
          {ASSIGN_DESTINATIONS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          onClick={() => {
            assignProspect(prospect, owner, dest);
            setSaved(true);
          }}
          className="h-10 shrink-0 rounded-lg border border-gold/50 bg-gold/15 px-4 text-sm font-semibold text-gold"
        >
          {saved ? "Enregistré ✓" : "Valider"}
        </button>
      </div>
    </div>
  );
}

function DuplicatePhoneAlert({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <p className="mt-2 flex items-start gap-2 rounded-xl border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs font-semibold text-red-400">
      <AlertTriangle className="mt-0.5 size-4 shrink-0" />
      <span>
        Alerte : même numéro de téléphone que {names.join(", ")}
      </span>
    </p>
  );
}


export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Prospect Finder — commerces locaux sans site web" },
      {
        name: "description",
        content:
          "Trouvez en quelques secondes les commerces locaux sans véritable site web : recherche par ville, rayon ou toute la Corse, favoris, clients et export CSV.",
      },
      { property: "og:title", content: "Prospect Finder — commerces sans site web" },
      {
        property: "og:description",
        content:
          "Recherche mobile-first de prospects locaux : aucun site, Instagram, Facebook, TikTok, Linktree ou WhatsApp uniquement.",
      },
    ],
  }),
  component: ProspectFinder,
});

const STATUS_STYLES: Record<SiteStatus, string> = {
  none: "border-status-none/40 bg-status-none/12 text-status-none",
  instagram: "border-status-instagram/40 bg-status-instagram/12 text-status-instagram",
  facebook: "border-status-facebook/40 bg-status-facebook/12 text-status-facebook",
  tiktok: "border-status-tiktok/40 bg-status-tiktok/12 text-status-tiktok",
  linktree: "border-status-linktree/40 bg-status-linktree/12 text-status-linktree",
  whatsapp: "border-status-whatsapp/40 bg-status-whatsapp/12 text-status-whatsapp",
  site: "border-border bg-surface-strong text-muted-foreground",
};
const QUICK_FILTERS = [
  { value: "all", label: "Tous" },
  { value: "none", label: "Aucun site" },
  { value: "instagram", label: "Instagram" },
  { value: "facebook", label: "Facebook" },
] as const;

function ProspectFinder() {
  const run = useServerFn(searchProspects);
  const lookup = useServerFn(lookupProspectByName);
  const store = useStore();

  const [city, setCity] = useState("");
  const [zone, setZone] = useState<string>("10");
  const [region, setRegion] = useState<string>("idf");
  const [activity, setActivity] = useState("all");
  const [modes, setModes] = useState<SearchMode[]>([]);
  const serverMode: SearchMode = modes.includes("night")
    ? "night"
    : modes.includes("with_site")
      ? "with_site"
      : modes.includes("mobile")
      ? "mobile"
      : "none";
  const mobileOnly = modes.includes("mobile");
  const neverSavedOnly = modes.includes("never_saved");
  const [modeOpen, setModeOpen] = useState(false);

  const [savedSnapshot, setSavedSnapshot] = useState<Set<string>>(new Set());

  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [demo, setDemo] = useState(false);
  const [searched, setSearched] = useState(false);
  const [prospects, setProspects] = useState<Prospect[]>([]);

  const [filter, setFilter] = useState<string>("all");
  const [query, setQuery] = useState("");
  const [looking, setLooking] = useState(false);

  const isFrance = zone === FRANCE;
  const isCorsica = zone === CORSICA || isFrance;
  const [smsProspect, setSmsProspect] = useState<Prospect | null>(null);

  async function onSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!isCorsica && !city.trim()) {
      setError("Renseignez une ville pour lancer la recherche.");
      return;
    }
    setLoading(true);
    setError(null);
    setDemo(false);
    setProspects([]);

    const regionDef = FRANCE_REGIONS.find((r) => r.value === region) ?? FRANCE_REGIONS[0]!;
    const tasks = isFrance
      ? regionDef.zones.map((z) => ({ city: z, radiusKm: REGION_ZONE_RADIUS_KM }))
      : isCorsica
      ? CORSICA_ZONES.map((z) => ({ city: z, radiusKm: CORSICA_ZONE_RADIUS_KM }))
      : [{ city: city.trim(), radiusKm: Number(zone) }];

    setProgress({ done: 0, total: tasks.length });
    const collected: Prospect[] = [];
    let failures = 0;
    let lastError = "";
    let isDemo = false;

    try {
      for (let i = 0; i < tasks.length; i++) {
        const t = tasks[i]!;
        setProgress({ done: i, total: tasks.length });
        try {
          const res = await run({ data: { ...t, activity, mode: serverMode, mobileOnly } });
          isDemo = isDemo || res.demo;
          collected.push(...res.prospects);
          setProspects(dedupe(collected));
        } catch (err) {
          const raw = err instanceof Error ? err.message : "";
          if (raw.includes("FORCE_RELOAD") || raw.trimStart().startsWith("<")) {
            setError("Nouvelle version de l'app disponible, rechargement…");
            setLoading(false);
            if (typeof window !== "undefined") window.location.reload();
            return;
          }
          failures++;
          lastError = raw;
          if (tasks.length === 1) throw err;
        }
      }

      const final = dedupe(collected);
      setSavedSnapshot(new Set(final.map((p) => prospectKey(p)).filter((k) => store[k])));
      setProspects(final);
      setDemo(isDemo);
      setSearched(true);
      if (final.length === 0) {
        setError(
          lastError
            ? `La recherche a échoué : ${lastError}`
            : "Aucun prospect trouvé. Élargissez la zone ou changez d'activité.",
        );
      } else if (failures > 0) {
        setError(`${failures} zone(s) n'ont pas pu être interrogées, les autres sont affichées.`);
      }
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      setSearched(true);
      setError(
        raw
          ? `La recherche a échoué : ${raw}`
          : "La recherche a échoué. Vérifiez votre connexion et réessayez.",
      );
    } finally {
      setProgress(null);
      setLoading(false);
    }
  }

  async function onLookup() {
    const name = query.trim();
    if (name.length < 2) {
      toast.error("Saisissez au moins 2 caractères.");
      return;
    }
    setLooking(true);
    try {
      const res = await lookup({ data: { name, ...(isCorsica ? {} : { city: city.trim() }) } });
      if (res.demo) {
        toast.error("Mode démo : aucune source de données connectée.");
        return;
      }
      if (res.prospects.length === 0) {
        toast.error(`Aucun établissement trouvé pour « ${name} ».`);
        return;
      }
      setFilter("all");
      setSearched(true);
      setProspects((prev) => dedupe([...res.prospects, ...prev]));
      setSavedSnapshot((prevSnap) => {
        const next = new Set(prevSnap);
        for (const p of res.prospects) {
          const k = prospectKey(p);
          if (store[k]) next.add(k);
        }
        return next;
      });
      toast.success(`${res.prospects.length} résultat(s) ajouté(s) pour « ${name} ».`);
    } catch (err) {
      const raw = err instanceof Error ? err.message : "";
      if (raw.includes("FORCE_RELOAD") || raw.trimStart().startsWith("<")) {
        if (typeof window !== "undefined") window.location.reload();
        return;
      }
      toast.error(raw ? `Recherche par nom échouée : ${raw}` : "Recherche par nom échouée.");
    } finally {
      setLooking(false);
    }
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return prospects.filter(
      (p) =>
        (filter === "all" || p.status === filter) &&
        (!neverSavedOnly || !savedSnapshot.has(prospectKey(p))) &&
        (q === "" || p.name.toLowerCase().includes(q)),
    );
  }, [prospects, filter, query, neverSavedOnly, savedSnapshot]);

  function openSms(p: Prospect) {
    if (!p.phone) return;
    sendSms(p, "normal", autoSmsBody(p.name, p.address));
  }

  function sendSms(p: Prospect, mode: "normal" | "corse" | "empty", custom?: string) {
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

  async function copyPhone(phone: string) {
    try {
      await navigator.clipboard.writeText(phone);
      toast.success("Téléphone copié");
    } catch {
      toast.error("Copie impossible sur ce navigateur");
    }
  }

  function exportCsv() {
    const csv = toCsv(visible);
    const url = URL.createObjectURL(new Blob([`\uFEFF${csv}`], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `prospects-${(isCorsica ? "corse" : city.trim().toLowerCase()) || "export"}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: prospects.length };
    for (const p of prospects) c[p.status] = (c[p.status] ?? 0) + 1;
    return c;
  }, [prospects]);

  return (
    <main className="mx-auto min-h-screen w-full max-w-xl px-4 pt-10 safe-bottom">
      <div className="flex items-center justify-between gap-2">
        <LogoutButton />
        <Link
          to="/admin"
          aria-label="Espace administrateur"
          className="flex size-10 items-center justify-center rounded-full border border-border bg-surface text-muted-foreground"
        >
          <Lock className="size-4" />
        </Link>
      </div>

      <header className="-mt-6 text-center">
        <p className="text-[0.7rem] font-semibold uppercase tracking-[0.35em] text-gold">
          Prospection locale
        </p>
        <h1 className="mt-2 text-4xl font-bold">Prospect Finder</h1>
        <p className="mx-auto mt-3 max-w-sm text-sm text-muted-foreground">
          Repérez les commerces qui n'ont pas de véritable site web.
        </p>
      </header>

      <form onSubmit={onSearch} className="panel mt-8 space-y-4 p-5">
        <div>
          <label htmlFor="city" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Ville
          </label>
          <div className="relative mt-2">
            <input
              id="city"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder={isFrance ? "Balayage de toute la région" : isCorsica ? "Balayage automatique de l'île" : "Lyon, Bordeaux, Annecy…"}
              disabled={isCorsica}
              autoComplete="address-level2"
              className="h-13 w-full rounded-xl border border-border bg-input pl-4 pr-14 text-base text-foreground placeholder:text-muted-foreground focus:border-gold focus:outline-none focus:ring-2 focus:ring-ring/40 disabled:opacity-50"
            />
            <button
              type="button"
              onClick={() => setModeOpen((v) => !v)}
              aria-label="Filtres de recherche"
              aria-expanded={modeOpen}
              className={`absolute right-2 top-1/2 flex size-10 -translate-y-1/2 items-center justify-center rounded-lg border transition-colors ${
                modes.length > 0
                  ? "border-gold/50 bg-gold/10 text-gold"
                  : "border-border bg-surface-strong text-muted-foreground"
              }`}
            >
              <SlidersHorizontal className="size-4" />
              {modes.length > 0 && (
                <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-gold ring-2 ring-surface" />
              )}
            </button>
            {modeOpen && (
              <div className="absolute right-0 top-[calc(100%+0.5rem)] z-20 w-60 overflow-hidden rounded-xl border border-border bg-surface-strong shadow-xl">
                {SEARCH_MODES.map((m) => (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() => {
                      if (m.value === "none") {
                        setModes([]);
                        setModeOpen(false);
                        return;
                      }
                      setModes((prev) =>
                        prev.includes(m.value)
                          ? prev.filter((v) => v !== m.value)
                          : [...prev, m.value],
                      );
                    }}
                    className={`flex w-full items-start gap-2 px-4 py-3 text-left transition-colors hover:bg-surface ${
                      (m.value === "none" ? modes.length === 0 : modes.includes(m.value))
                        ? "text-gold"
                        : "text-foreground"
                    }`}
                  >
                    <span className="flex-1">
                      <span className="block text-sm font-semibold">{m.label}</span>
                      <span className="block text-xs text-muted-foreground">{m.hint}</span>
                    </span>
                    {(m.value === "none" ? modes.length === 0 : modes.includes(m.value)) && <Check className="mt-0.5 size-4 shrink-0" />}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="radius" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Zone
            </label>
            <select
              id="radius"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
              className="mt-2 h-13 w-full appearance-none rounded-xl border border-border bg-input px-4 text-base text-foreground focus:border-gold focus:outline-none"
            >
              {RADII.map((r) => (
                <option key={r} value={String(r)}>
                  {r} km
                </option>
              ))}
              <option value={CORSICA}>Toute la Corse</option>
              <option value={FRANCE}>France entière ▾</option>
            </select>
            {isFrance && (
              <select
                aria-label="Région"
                value={region}
                onChange={(e) => setRegion(e.target.value)}
                className="mt-2 h-11 w-full appearance-none rounded-xl border border-gold/50 bg-input px-3 text-sm text-foreground focus:border-gold focus:outline-none"
              >
                {FRANCE_REGIONS.map((r) => (
                  <option key={r.value} value={r.value}>
                    {r.label}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div>
            <label htmlFor="activity" className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              Activité
            </label>
            <select
              id="activity"
              value={activity}
              onChange={(e) => setActivity(e.target.value)}
              className="mt-2 h-13 w-full appearance-none rounded-xl border border-border bg-input px-4 text-base text-foreground focus:border-gold focus:outline-none"
            >
              {ACTIVITIES.map((a) => (
                <option key={a.value} value={a.value}>
                  {a.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="btn-gold flex h-14 w-full items-center justify-center gap-2 rounded-xl text-base font-bold uppercase tracking-widest disabled:opacity-70"
        >
          {loading ? <Loader2 className="size-5 animate-spin" /> : <Search className="size-5" />}
          {loading ? "Recherche…" : "Rechercher"}
        </button>
      </form>

      <section className="panel mt-4 space-y-3 p-5">
        <label
          htmlFor="name-lookup"
          className="text-xs font-semibold uppercase tracking-wider text-muted-foreground"
        >
          Rechercher une entreprise par nom
        </label>
        <input
          id="name-lookup"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              void onLookup();
            }
          }}
          placeholder="Pro Fun Quad, Boulangerie du Port…"
          className="h-13 w-full rounded-xl border border-border bg-input px-4 text-base placeholder:text-muted-foreground focus:border-gold focus:outline-none"
        />
        <button
          type="button"
          onClick={() => void onLookup()}
          disabled={looking}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-gold/50 bg-gold/10 text-sm font-semibold text-gold disabled:opacity-60"
        >
          {looking ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}
          Chercher sur Google Maps (avec ou sans site web)
        </button>
        <p className="text-xs text-muted-foreground">
          Affiche l'entreprise même si elle possède déjà un vrai site web.
        </p>
      </section>


      {loading && progress && progress.total > 1 && (
        <div className="mt-4 rounded-xl border border-gold/40 bg-gold/10 p-4 text-sm">
          <p className="font-semibold text-gold">
            Recherche en cours — zone {Math.min(progress.done + 1, progress.total)} sur{" "}
            {progress.total}
          </p>
          <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-surface-strong">
            <div
              className="h-full bg-gold transition-all"
              style={{ width: `${(progress.done / progress.total) * 100}%` }}
            />
          </div>
          <p className="mt-2 text-muted-foreground">{prospects.length} prospects déjà trouvés</p>
        </div>
      )}

      {error && (
        <div className="mt-4 flex gap-3 rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm text-foreground">
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" />
          <p>{error}</p>
        </div>
      )}

      {demo && (
        <div className="mt-4 flex gap-3 rounded-xl border border-gold/40 bg-gold/10 p-4 text-sm">
          <Info className="mt-0.5 size-4 shrink-0 text-gold" />
          <p className="text-muted-foreground">
            <span className="font-semibold text-gold">Mode démo.</span> Aucune source de données
            n'est connectée : les résultats ci-dessous sont fictifs et ne correspondent à aucun
            commerce réel.
          </p>
        </div>
      )}

      {loading && !progress && (
        <div className="mt-6 space-y-3">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-28 animate-pulse rounded-2xl border border-border bg-surface" />
          ))}
        </div>
      )}

      {searched && !loading && (
        <section className="mt-8">
          <div className="flex items-end justify-between gap-3">
            <div>
              <p className="text-3xl font-bold text-gold">{prospects.length}</p>
              <p className="text-xs uppercase tracking-wider text-muted-foreground">
                prospects trouvés
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={(e) => onSearch(e as unknown as React.FormEvent)}
                disabled={loading}
                aria-label="Actualiser les résultats"
                className="flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold disabled:opacity-60"
              >
                <RefreshCw className={`size-4 ${loading ? "animate-spin" : ""}`} /> Actualiser
              </button>
              <button
                onClick={exportCsv}
                className="flex h-11 items-center gap-2 rounded-xl border border-border bg-surface px-4 text-sm font-semibold"
              >
                <Download className="size-4" /> CSV
              </button>
            </div>
          </div>

          <div className="-mx-4 mt-4 flex gap-2 overflow-x-auto px-4 pb-1">
            {QUICK_FILTERS.map((f) => (
              <button
                key={f.value}
                onClick={() => setFilter(f.value)}
                className={`shrink-0 rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                  filter === f.value
                    ? "border-gold bg-gold/15 text-gold"
                    : "border-border bg-surface text-muted-foreground"
                }`}
              >
                {f.label} ({counts[f.value] ?? 0})
              </button>
            ))}
          </div>

          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void onLookup();
              }
            }}
            placeholder="Rechercher par nom…"
            className="mt-3 h-12 w-full rounded-xl border border-border bg-input px-4 text-base placeholder:text-muted-foreground focus:border-gold focus:outline-none"
          />
          <button
            onClick={() => void onLookup()}
            disabled={looking}
            className="mt-2 flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-gold/50 bg-gold/10 text-sm font-semibold text-gold disabled:opacity-60"
          >
            {looking ? <Loader2 className="size-4 animate-spin" /> : <Globe className="size-4" />}
            Chercher ce nom sur Google Maps (même avec site)
          </button>

          <ul className="mt-4 space-y-3">
            {visible.map((p) => {
              const rec = store[prospectKey(p)];
              const fav = !!rec?.favorite;
              const client = !!rec?.client;
              const done = !!rec?.done;
              const dupes = duplicatePhoneNames(
                store,
                p.phone,
                prospectKey(p),
                p.id,
                p.name,
                p.address,
              );

              return (
                <li key={p.id} className="panel p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="truncate text-lg font-semibold">{p.name}</h2>
                      <p className="mt-0.5 text-xs uppercase tracking-wider text-muted-foreground">
                        {p.category}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 rounded-full border px-3 py-1 text-xs font-semibold ${STATUS_STYLES[p.status]}`}
                    >
                      {STATUS_LABEL[p.status]}
                    </span>
                  </div>

                  <p className="mt-3 flex gap-2 text-sm text-muted-foreground">
                    <MapPin className="mt-0.5 size-4 shrink-0" />
                    {p.address}
                  </p>
                  {p.phone && (
                    <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                      <Phone className="size-4 shrink-0" />
                      <a href={`tel:${p.phone.replace(/\s/g, "")}`} className="text-foreground">
                        {p.phone}
                      </a>
                      <button
                        type="button"
                        onClick={() => openSms(p)}
                        aria-label={`Préparer un SMS pour ${p.name}`}
                        title="Préparer un SMS"
                        className="ml-1 flex size-8 items-center justify-center rounded-full border border-border bg-surface-strong text-muted-foreground transition-colors hover:border-gold/50 hover:text-gold"
                      >
                        <MessageSquare className="size-4" />
                      </button>
                    </p>
                  )}
                  <p className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
                    <Clock className="size-4 shrink-0" />
                    {p.hoursToday ?? "Horaires non renseignés"}
                  </p>
                  {p.closing && (
                    <p className="mt-1 flex items-center gap-2 text-sm text-gold">
                      <Clock className="size-4 shrink-0" />
                      {p.closing}
                    </p>
                  )}
                  <DuplicatePhoneAlert names={dupes} />

                  <p className="mt-1 flex items-center gap-1.5 text-sm text-muted-foreground">
                    <Star className="size-4 text-gold" />
                    {p.rating ?? "—"}
                    <span>· {p.reviews ?? 0} avis</span>
                  </p>

                  {rec?.owner && (
                    <p className="mt-3 rounded-xl border border-gold/40 bg-gold/10 px-3 py-2 text-xs font-semibold text-gold">
                      Déjà attribué à {OWNER_LABEL[rec.owner]}
                      {client ? " · Client en cours" : done ? " · Déjà réalisé" : fav ? " · Enregistré" : ""}
                    </p>
                  )}

                  <div className="mt-4 grid grid-cols-2 gap-2">
                    <a
                      href={p.mapsUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-strong text-sm font-semibold"
                    >
                      <MapPin className="size-4" /> Maps
                    </a>
                    <button
                      onClick={() => p.phone && copyPhone(p.phone)}
                      disabled={!p.phone}
                      className="flex h-11 items-center justify-center gap-2 rounded-xl border border-border bg-surface-strong text-sm font-semibold disabled:opacity-40"
                    >
                      <Copy className="size-4" /> Copier
                    </button>
                  </div>

                  <AssignBar prospect={p} currentOwner={rec?.owner ?? null} />
                </li>
              );
            })}
          </ul>

          {visible.length === 0 && (
            <p className="mt-6 text-center text-sm text-muted-foreground">
              Aucun prospect ne correspond à ce filtre.
            </p>
          )}
        </section>
      )}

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
