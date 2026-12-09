/**
 * Source gratuite OpenStreetMap (Overpass + Nominatim), sans clé ni carte bancaire.
 * Utilisée quand GOOGLE_MAPS_API_KEY n'est pas définie.
 * Couverture moins complète que Google, mais gratuite ; les emails saisis
 * par les contributeurs (tags email / contact:email) sont repris directement.
 */
import {
  classifyWebsite,
  dedupe,
  isMobilePhone,
  mapsUrlFor,
  type Prospect,
  type SearchResult,
  type SiteStatus,
} from "./prospects";
import { cityVariants } from "./geocode.server";
import { findEmailForSite, mapLimit } from "./email-finder.server";

const UA = "ProspectFinder/1.0 (outil de prospection locale)";
/**
 * Overpass servers, tried in order. Set OVERPASS_URL (comma-separated) to use your own
 * instance first. Public servers are shared and can ban or throttle heavy users.
 */
const OVERPASS = [
  ...(process.env["OVERPASS_URL"] ?? "")
    .split(",")
    .map((u) => u.trim())
    .filter(Boolean),
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
  "https://overpass-api.de/api/interpreter",
  "https://z.overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
];

type Tags = Record<string, string>;
type OsmEl = { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Tags };

/** Prédicats par activité de l'interface (sur les tags OSM). */
const ACTIVITY_MATCH: Record<string, (t: Tags) => boolean> = {
  restaurant: (t) => /^(restaurant|fast_food)$/.test(t["amenity"] ?? ""),
  brasserie: (t) => t["amenity"] === "restaurant" || t["amenity"] === "cafe",
  bar: (t) => /^(bar|pub|cafe)$/.test(t["amenity"] ?? ""),
  hotel: (t) => /^(hotel|guest_house|apartment|hostel|motel)$/.test(t["tourism"] ?? ""),
  bijouterie: (t) => t["shop"] === "jewelry",
  coiffeur: (t) => t["shop"] === "hairdresser" || t["amenity"] === "hairdresser",
  beaute: (t) => /^(beauty|cosmetics|massage|tattoo)$/.test(t["shop"] ?? ""),
  garage: (t) => /^(car_repair|car|tyres|car_parts|motorcycle)$/.test(t["shop"] ?? "") || t["amenity"] === "car_repair",
  artisan: (t) => !!t["craft"],
  boulangerie: (t) => /^(bakery|pastry)$/.test(t["shop"] ?? ""),
  boutique: (t) => /^(clothes|shoes|gift|boutique|fashion_accessories|bag|variety_store|florist|jewelry)$/.test(t["shop"] ?? ""),
  immobilier: (t) => t["office"] === "estate_agent",
  sport: (t) => /^(fitness_centre|sports_centre)$/.test(t["leisure"] ?? ""),
  fleuriste: (t) => t["shop"] === "florist",
  photographe: (t) => t["shop"] === "photo" || t["craft"] === "photographer" || t["office"] === "photographer",
  "aventure-loisirs": (t) => !!t["leisure"] || /^(attraction|theme_park|zoo|viewpoint)$/.test(t["tourism"] ?? "") || !!t["sport"],
  autre: () => true,
  all: () => true,
};

const CATEGORY_FR: Record<string, string> = {
  restaurant: "Restaurant", fast_food: "Restauration rapide", bar: "Bar", pub: "Bar", cafe: "Café",
  hairdresser: "Coiffeur", beauty: "Institut de beauté", car_repair: "Garage", car: "Concessionnaire",
  bakery: "Boulangerie", jewelry: "Bijouterie", clothes: "Magasin de vêtements", florist: "Fleuriste",
  estate_agent: "Agence immobilière", hotel: "Hôtel", guest_house: "Chambre d'hôtes",
  fitness_centre: "Salle de sport", supermarket: "Supermarché", convenience: "Épicerie",
};

function overpassQuery(lat: number, lng: number, radiusM: number): string {
  const a = `(around:${radiusM},${lat},${lng})`;
  return `[out:json][timeout:60];(
 nwr["name"]["shop"]${a};
 nwr["name"]["amenity"~"^(restaurant|bar|cafe|fast_food|pub|hairdresser|car_repair|car_rental|veterinary|dentist|doctors|pharmacy)$"]${a};
 nwr["name"]["craft"]${a};
 nwr["name"]["office"]${a};
 nwr["name"]["tourism"~"^(hotel|guest_house|apartment|hostel|motel|attraction|theme_park|zoo)$"]${a};
 nwr["name"]["leisure"~"^(fitness_centre|sports_centre|water_park|miniature_golf|adventure_park)$"]${a};
);out center tags;`;
}

async function geocode(input: string): Promise<{ lat: number; lng: number } | null> {
  for (const v of cityVariants(input).slice(0, 3)) {
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=fr&q=${encodeURIComponent(v)}`,
        { headers: { "User-Agent": UA, "Accept-Language": "fr" }, signal: AbortSignal.timeout(15000) },
      );
      if (!res.ok) continue;
      const j = (await res.json()) as Array<{ lat: string; lon: string }>;
      if (j[0]) return { lat: Number(j[0].lat), lng: Number(j[0].lon) };
    } catch {
      /* variante suivante */
    }
    await new Promise((r) => setTimeout(r, 1100)); // politique Nominatim : 1 requête/s
  }
  return null;
}

async function overpass(query: string): Promise<OsmEl[]> {
  let lastErr = "";
  for (const url of OVERPASS) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded" },
        body: `data=${encodeURIComponent(query)}`,
        signal: AbortSignal.timeout(75000),
      });
      if (!res.ok) {
        lastErr = `HTTP ${res.status}`;
        continue;
      }
      const text = await res.text();
      if (!text.trimStart().startsWith("{")) {
        lastErr = "réponse invalide (serveur surchargé ou indisponible)";
        continue;
      }
      return (JSON.parse(text) as { elements?: OsmEl[] }).elements ?? [];
    } catch (e) {
      lastErr = e instanceof Error ? e.message : "erreur";
    }
  }
  throw new Error(`OpenStreetMap indisponible (${lastErr}). Réessayez dans un instant.`);
}

function cleanEmail(v: string | undefined): string | null {
  const e = v?.split(/[;,\s]/)[0]?.trim().toLowerCase();
  return e && /^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e) ? e : null;
}

export async function searchOsm(data: {
  city: string;
  radiusKm: number;
  activity: string;
  mode: "none" | "mobile" | "night" | "with_site";
  mobileOnly: boolean;
}): Promise<SearchResult> {
  if (data.mode === "night") {
    throw new Error("Le mode « De nuit » nécessite Google (horaires d'ouverture absents d'OpenStreetMap).");
  }
  const place = await geocode(data.city);
  if (!place) throw new Error(`Ville introuvable : "${data.city}".`);

  const els = await overpass(overpassQuery(place.lat, place.lng, Math.min(data.radiusKm, 60) * 1000));
  const match = ACTIVITY_MATCH[data.activity] ?? ACTIVITY_MATCH["all"]!;

  const prospects: Prospect[] = [];
  for (const el of els) {
    const t = el.tags ?? {};
    const name = t["name"];
    if (!name || !match(t)) continue;

    const website = t["website"] ?? t["contact:website"] ?? t["url"] ?? t["contact:facebook"] ?? t["contact:instagram"] ?? null;
    const rawStatus = classifyWebsite(website);
    let status: SiteStatus;
    if (data.mode === "with_site") {
      if (rawStatus || !website) continue;
      status = "site";
    } else {
      if (!rawStatus) continue;
      status = rawStatus;
    }

    const phone = t["phone"] ?? t["contact:phone"] ?? t["contact:mobile"] ?? null;
    if ((data.mode === "mobile" || data.mobileOnly) && !isMobilePhone(phone)) continue;

    const address = [
      [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" "),
      [t["addr:postcode"], t["addr:city"]].filter(Boolean).join(" "),
    ]
      .filter(Boolean)
      .join(", ");
    const kind = t["shop"] ?? t["amenity"] ?? t["craft"] ?? t["office"] ?? t["tourism"] ?? t["leisure"] ?? "commerce";
    prospects.push({
      id: `osm-${el.type}-${el.id}`,
      name,
      category: CATEGORY_FR[kind] ?? kind.replace(/_/g, " "),
      address: address || data.city,
      phone,
      rating: null,
      reviews: null,
      status,
      website,
      mapsUrl: mapsUrlFor(name, address || data.city),
      hoursToday: null,
      email: cleanEmail(t["email"] ?? t["contact:email"]),
    });
  }

  const unique = dedupe(prospects);
  if (data.mode === "with_site") {
    // Complète les emails manquants en lisant les sites (limité pour tenir dans le délai serveur)
    const todo = unique.filter((p) => !p.email).slice(0, 40);
    const found = await mapLimit(todo, 8, (p) => findEmailForSite(p.website));
    todo.forEach((p, i) => {
      p.email = found[i] ?? null;
    });
  }
  return { prospects: unique, demo: false, scanned: els.length };
}
