/**
 * Extraction d'email depuis le site d'un commerce (serveur uniquement).
 * Visite la page d'accueil puis quelques pages de contact, lit les liens
 * mailto: et les adresses visibles, écarte les adresses parasites.
 */

const CONTACT_PATHS = ["/contact", "/nous-contacter", "/mentions-legales"];
const FETCH_TIMEOUT_MS = 6000;
const MAX_HTML_BYTES = 600_000;

const EMAIL_RE = /[a-z0-9._%+-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const JUNK_DOMAINS =
  /(^|\.)(sentry\.io|wixpress\.com|example\.(com|org)|domain\.(com|tld)|email\.com|yourdomain\.\w+|godaddy\.com|schema\.org|w3\.org|googleapis\.com|gstatic\.com)$/i;
const JUNK_LOCALS = /^(noreply|no-reply|donotreply|do-not-reply|mailer-daemon|postmaster|webmaster@wix|user|name|you|email|exemple|example)$/i;
const FILE_EXT = /\.(png|jpe?g|gif|webp|svg|avif|ico|css|js|woff2?|ttf|pdf)$/i;
const PREFERRED_LOCALS = /^(contact|info|infos|bonjour|hello|reservation|reservations|accueil|commercial|direction|admin)$/i;

/** Refuse les hôtes locaux/privés (protection SSRF). */
function isPublicHttpUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  const h = u.hostname.toLowerCase();
  if (h === "localhost" || h.endsWith(".local") || h.endsWith(".internal")) return null;
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) {
    const [a, b] = h.split(".").map(Number) as [number, number];
    if (a === 10 || a === 127 || a === 0 || (a === 169 && b === 254)) return null;
    if (a === 172 && b >= 16 && b <= 31) return null;
    if (a === 192 && b === 168) return null;
  }
  if (h.includes(":") || h.startsWith("[")) return null; // IPv6 littérale
  return u;
}

async function fetchHtml(url: URL): Promise<string | null> {
  try {
    const res = await fetch(url.toString(), {
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; ProspectFinder/1.0)",
        Accept: "text/html",
        "Accept-Language": "fr-FR,fr;q=0.9",
      },
    });
    if (!res.ok) return null;
    const type = res.headers.get("content-type") ?? "";
    if (type && !type.includes("html")) return null;
    // redirection finale vers un hôte privé : on ignore
    if (res.url && !isPublicHttpUrl(res.url)) return null;
    const text = await res.text();
    return text.slice(0, MAX_HTML_BYTES);
  } catch {
    return null;
  }
}

function decode(html: string): string {
  return html
    .replace(/&#64;|&#x40;|&commat;/gi, "@")
    .replace(/&#46;|&#x2e;/gi, ".")
    .replace(/&amp;/gi, "&")
    .replace(/\[\s*(at|arobase)\s*\]|\(\s*(at|arobase)\s*\)/gi, "@")
    .replace(/\[\s*(dot|point)\s*\]|\(\s*(dot|point)\s*\)/gi, ".");
}

function extractEmails(html: string): string[] {
  const text = decode(html);
  const found = new Set<string>();
  // mailto: en priorité (décodé)
  for (const m of text.matchAll(/mailto:([^"'?\s>]+)/gi)) {
    try {
      found.add(decodeURIComponent(m[1]!).toLowerCase());
    } catch {
      found.add(m[1]!.toLowerCase());
    }
  }
  for (const m of text.matchAll(EMAIL_RE)) found.add(m[0].toLowerCase());
  return [...found].filter((e) => {
    if (FILE_EXT.test(e)) return false;
    const [local, domain] = e.split("@");
    if (!local || !domain || local.length > 40) return false;
    if (JUNK_LOCALS.test(local) || JUNK_DOMAINS.test(domain)) return false;
    return true;
  });
}

function rank(email: string, siteHost: string): number {
  const [local, domain] = email.split("@") as [string, string];
  const base = siteHost.replace(/^www\./, "");
  let score = 0;
  if (domain === base || base.endsWith(`.${domain}`) || domain.endsWith(`.${base}`)) score += 10;
  if (PREFERRED_LOCALS.test(local)) score += 3;
  if (/(gmail|orange|wanadoo|free|hotmail|outlook|yahoo|sfr|laposte)\./i.test(domain)) score += 1; // petits commerces
  return score;
}

/** Renvoie la meilleure adresse trouvée sur le site, ou null. */
export async function findEmailForSite(website: string | null | undefined): Promise<string | null> {
  if (!website) return null;
  const home = isPublicHttpUrl(website);
  if (!home) return null;

  const candidates = new Set<string>();
  const tried = new Set<string>();
  let homeHtml: string | null = null;
  const tryPage = async (u: URL) => {
    const key = u.origin + u.pathname.replace(/\/$/, "");
    if (tried.has(key)) return;
    tried.add(key);
    const html = await fetchHtml(u);
    if (!html) return;
    if (u === home) homeHtml = html;
    for (const e of extractEmails(html)) candidates.add(e);
  };

  await tryPage(home);

  // Page de contact réelle du site (lien « contact » de la page d'accueil), puis chemins usuels
  const linked: URL[] = [];
  if (homeHtml) {
    for (const m of (homeHtml as string).matchAll(/href=["']([^"'#]*contact[^"'#]*)["']/gi)) {
      try {
        const u = new URL(m[1]!, home);
        if (u.origin === home.origin && !/\.(pdf|jpe?g|png|webp)$/i.test(u.pathname)) linked.push(u);
      } catch {
        /* lien invalide */
      }
      if (linked.length >= 2) break;
    }
  }
  for (const u of [...linked, ...CONTACT_PATHS.map((p) => new URL(p, home.origin))]) {
    if (candidates.size > 0) break;
    await tryPage(u);
  }
  if (candidates.size === 0) return null;
  return [...candidates].sort((a, b) => rank(b, home.hostname) - rank(a, home.hostname))[0] ?? null;
}

/** Exécute `fn` sur chaque élément avec au plus `limit` appels en parallèle. */
export async function mapLimit<T, R>(
  items: T[],
  limit: number,
  fn: (item: T) => Promise<R>,
): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      out[i] = await fn(items[i]!);
    }
  });
  await Promise.all(workers);
  return out;
}
