/**
 * Résolution géographique robuste d'une commune française (Corse incluse).
 * Essaie plusieurs variantes (accents, département, région, pays, code postal)
 * puis retombe sur la recherche de lieu Google Places si nécessaire.
 */

import type { GoogleCfg } from "./google.server";

export type GeoPoint = { lat: number; lng: number; label: string };

/** Enlève les accents et normalise les séparateurs. */
function stripAccents(s: string) {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Construit la liste des variantes de recherche pour une saisie utilisateur. */
export function cityVariants(input: string): string[] {
  const raw = input.replace(/\s+/g, " ").trim();
  if (!raw) return [];

  // Sépare un éventuel code postal saisi ("Corte 20250" ou "20250 Corte")
  const postal = raw.match(/\b(\d{5})\b/)?.[1] ?? null;
  // Base = nom sans code postal ni suffixes déjà présents
  let base = raw.replace(/\b\d{5}\b/g, "").replace(/[,;]+/g, ",").trim();
  base = base.replace(/,\s*(france|corse|haute[- ]corse|corse[- ]du[- ]sud)\s*$/i, "").trim();
  base = base.replace(/,+\s*$/, "").trim();
  if (!base) base = raw;

  const noAccent = stripAccents(base);
  const names = Array.from(new Set([base, noAccent]));

  const suffixes = [
    ", Corse, France",
    ", Haute-Corse, France",
    ", Corse-du-Sud, France",
    ", France",
    "",
  ];

  const out: string[] = [];
  // La saisie brute d'abord (elle peut déjà être complète et précise)
  out.push(raw);
  if (postal) for (const n of names) out.push(`${n} ${postal}, France`);
  for (const n of names) for (const s of suffixes) out.push(`${n}${s}`);
  if (postal) out.push(`${postal}, France`);

  return Array.from(new Set(out.map((v) => v.trim()).filter(Boolean)));
}

async function geocodeOnce(query: string, cfg: GoogleCfg): Promise<GeoPoint | null> {
  const url =
    `${cfg.geocodeUrl}?address=${encodeURIComponent(query)}` +
    `&components=country:FR&language=fr&region=fr${cfg.keyParam}`;
  const res = await fetch(url, { headers: cfg.headers });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    status?: string;
    results?: Array<{
      formatted_address?: string;
      geometry?: { location?: { lat: number; lng: number } };
    }>;
  };
  const first = json.results?.[0];
  const loc = first?.geometry?.location;
  if (!loc) return null;
  return { lat: loc.lat, lng: loc.lng, label: first?.formatted_address ?? query };
}

async function placesLocality(query: string, cfg: GoogleCfg): Promise<GeoPoint | null> {
  const res = await fetch(cfg.placesUrl, {
    method: "POST",
    headers: {
      ...cfg.headers,
      "X-Goog-FieldMask": "places.location,places.formattedAddress,places.displayName",
    },
    body: JSON.stringify({
      textQuery: query,
      languageCode: "fr",
      regionCode: "FR",
      maxResultCount: 1,
      includedType: "locality",
    }),
  });
  if (!res.ok) return null;
  const json = (await res.json()) as {
    places?: Array<{
      location?: { latitude: number; longitude: number };
      formattedAddress?: string;
      displayName?: { text?: string };
    }>;
  };
  const p = json.places?.[0];
  if (!p?.location) return null;
  return {
    lat: p.location.latitude,
    lng: p.location.longitude,
    label: p.displayName?.text ?? p.formattedAddress ?? query,
  };
}

/**
 * Résout une commune : essaie chaque variante via le géocodage, puis Places.
 * Renvoie null si aucune correspondance.
 */
export async function resolveCity(input: string, cfg: GoogleCfg): Promise<GeoPoint | null> {
  const variants = cityVariants(input);
  for (const v of variants) {
    const hit = await geocodeOnce(v, cfg);
    if (hit) return hit;
  }
  for (const v of variants.slice(0, 3)) {
    const hit = await placesLocality(v, cfg);
    if (hit) return hit;
  }
  return null;
}
