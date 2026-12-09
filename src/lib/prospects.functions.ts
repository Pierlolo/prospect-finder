import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  ACTIVITIES,
  AVENTURE_QUERIES,
  NIGHT_QUERIES,
  classifyWebsite,
  closingLabel,
  isMobilePhone,
  isNightBusiness,
  isLateNightHours,
  todayHoursLabel,
  dedupe,
  isExcludedPlace,
  mapsUrlFor,
  type Prospect,
  type SearchResult,
  type SiteStatus,
} from "./prospects";
import { resolveCity } from "./geocode.server";
import { googleConfig } from "./google.server";
import { searchOsm } from "./osm.server";
import { findEmailForSite, mapLimit } from "./email-finder.server";


const inputSchema = z.object({
  city: z.string().min(1).max(120),
  radiusKm: z.number().int().min(1).max(150),
  activity: z.string().min(1).max(40),
  mode: z.enum(["none", "mobile", "night", "with_site"]).optional().default("none"),
  mobileOnly: z.boolean().optional().default(false),
});

const lookupSchema = z.object({
  name: z.string().min(2).max(120),
  city: z.string().max(120).optional(),
});

export const searchProspects = createServerFn({ method: "POST" })
  .inputValidator((data) => inputSchema.parse(data))
  .handler(async ({ data }): Promise<SearchResult> => {
    const activity = ACTIVITIES.find((a) => a.value === data.activity) ?? {
      value: "all",
      label: "Toutes les activités",
      query: "commerce",
    };
    const cfg = googleConfig();

    if (!cfg) {
      // Pas de clé Google : source gratuite OpenStreetMap
      return searchOsm(data);
    }

    // 1. Résolution de la commune (variantes : accents, département, région, CP, pays)
    const place = await resolveCity(data.city, cfg);
    if (!place) throw new Error(`Ville introuvable : "${data.city}".`);
    const loc = { lat: place.lat, lng: place.lng };
    const cityLabel = place.label.split(",")[0]?.trim() || data.city;


    // 2. Recherche textuelle paginée dans le rayon demandé
    const raw: Array<{
      id: string;
      displayName?: { text?: string };
      formattedAddress?: string;
      nationalPhoneNumber?: string;
      internationalPhoneNumber?: string;
      rating?: number;
      userRatingCount?: number;
      websiteUri?: string;
      primaryTypeDisplayName?: { text?: string };
      types?: string[];
      location?: { latitude: number; longitude: number };
      regularOpeningHours?: {
        openNow?: boolean;
        periods?: Array<{
          open?: { day?: number; hour?: number; minute?: number };
          close?: { day?: number; hour?: number; minute?: number };
        }>;
      };
    }> = [];
    const radiusM = data.radiusKm * 1000;
    const biasM = Math.min(radiusM, 50000);
    const distanceM = (lat: number, lng: number) => {
      const R = 6371000;
      const dLat = ((lat - loc.lat) * Math.PI) / 180;
      const dLng = ((lng - loc.lng) * Math.PI) / 180;
      const a =
        Math.sin(dLat / 2) ** 2 +
        Math.cos((loc.lat * Math.PI) / 180) *
          Math.cos((lat * Math.PI) / 180) *
          Math.sin(dLng / 2) ** 2;
      return 2 * R * Math.asin(Math.sqrt(a));
    };
    // "Toutes les activités" : on balaie plusieurs requêtes pour couvrir la ville.
    const night = data.mode === "night";
    const queries = night
      ? [...NIGHT_QUERIES]
      : activity.value === "all"
        ? ACTIVITIES.filter(
            (a) => a.value !== "all" && a.value !== "autre" && a.sweep !== false,
          ).map((a) => a.query)
        : activity.value === "aventure-loisirs"
          ? [...AVENTURE_QUERIES]
          : [activity.query];
    const pagesPerQuery = night
      ? 1
      : activity.value === "all"
        ? 2
        : activity.value === "aventure-loisirs"
          ? 1
          : 3;

    for (const q of queries) {
      let pageToken: string | undefined;
      for (let page = 0; page < pagesPerQuery; page++) {
        const res = await fetch(cfg.placesUrl, {
          method: "POST",
          headers: {
            ...cfg.headers,
            "X-Goog-FieldMask":
              "nextPageToken,places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.rating,places.userRatingCount,places.websiteUri,places.primaryTypeDisplayName,places.types,places.location,places.regularOpeningHours",
          },
          body: JSON.stringify({
            textQuery: `${q} ${cityLabel}`,
            languageCode: "fr",
            regionCode: "FR",
            maxResultCount: 20,
            ...(pageToken ? { pageToken } : {}),
            locationBias: {
              circle: {
                center: { latitude: loc.lat, longitude: loc.lng },
                radius: biasM,
              },
            },
          }),

        });
        if (!res.ok) {
          const body = await res.text();
          if (res.status === 403) {
            throw new Error(
              `Accès refusé par Google Places (403). Vérifiez les restrictions de la clé serveur. ${body.slice(0, 200)}`,
            );
          }
          throw new Error(`Recherche Google Places échouée [${res.status}]: ${body.slice(0, 300)}`);
        }
        const json = (await res.json()) as { places?: typeof raw; nextPageToken?: string };
        raw.push(...(json.places ?? []));
        pageToken = json.nextPageToken;
        if (!pageToken) break;
      }
    }

    const prospects: Prospect[] = [];
    for (const p of raw) {
      // lieu public/naturel/infrastructure → pas un prospect (un téléphone ne suffit pas)
      if (isExcludedPlace(p.types, p.displayName?.text, p.primaryTypeDisplayName?.text)) continue;
      const rawStatus = classifyWebsite(p.websiteUri);
      let status: SiteStatus;
      if (data.mode === "with_site") {
        // Mode inverse : on ne garde que les commerces avec un vrai site indépendant
        if (rawStatus || !p.websiteUri) continue;
        status = "site";
      } else {
        if (!rawStatus) continue; // vrai site indépendant -> écarté
        status = rawStatus;
      }
      if (p.location && distanceM(p.location.latitude, p.location.longitude) > radiusM * 1.05)
        continue;
      const name = p.displayName?.text ?? "Sans nom";
      const address = p.formattedAddress ?? "";
      const phone = p.nationalPhoneNumber ?? p.internationalPhoneNumber ?? null;
      if ((data.mode === "mobile" || data.mobileOnly) && !isMobilePhone(phone)) continue;
      if (night) {
        // Double vérification : type d'activité réellement nocturne ET horaires
        // se prolongeant nettement après minuit (ou vrai 24 h/24).
        if (!isNightBusiness(p.types, name, p.primaryTypeDisplayName?.text)) continue;
        if (!isLateNightHours(p.regularOpeningHours)) continue;
      }
      prospects.push({
        id: p.id,
        name,
        category:
          p.primaryTypeDisplayName?.text ??
          (p.types?.[0] ?? "Commerce").replace(/_/g, " "),
        address,
        phone,
        rating: p.rating ?? null,
        reviews: p.userRatingCount ?? null,
        status,
        website: p.websiteUri ?? null,
        mapsUrl: mapsUrlFor(name, address, p.id),
        hoursToday: todayHoursLabel(p.regularOpeningHours),
        ...(night ? { closing: closingLabel(p.regularOpeningHours) } : {}),
      });
    }

    const unique = dedupe(prospects);
    if (data.mode === "with_site") {
      // Extraction des emails sur les sites (limité pour rester sous le délai du serveur)
      const MAX_LOOKUPS = 40;
      const emails = await mapLimit(unique.slice(0, MAX_LOOKUPS), 8, (p) =>
        findEmailForSite(p.website),
      );
      emails.forEach((email, i) => {
        unique[i]!.email = email;
      });
    }
    return { prospects: unique, demo: false, scanned: raw.length };
  });

/**
 * Recherche directe par nom d'entreprise : renvoie l'établissement même s'il
 * possède déjà un vrai site web (statut "site").
 */
export const lookupProspectByName = createServerFn({ method: "POST" })
  .inputValidator((data) => lookupSchema.parse(data))
  .handler(async ({ data }): Promise<SearchResult> => {
    const cfg = googleConfig();
    if (!cfg) {
      return { prospects: [], demo: true, scanned: 0 };
    }

    const res = await fetch(cfg.placesUrl, {
      method: "POST",
      headers: {
        ...cfg.headers,
        "X-Goog-FieldMask":
          "places.id,places.displayName,places.formattedAddress,places.nationalPhoneNumber,places.internationalPhoneNumber,places.rating,places.userRatingCount,places.websiteUri,places.primaryTypeDisplayName,places.types,places.regularOpeningHours",
      },
      body: JSON.stringify({
        textQuery: data.city ? `${data.name} ${data.city}` : data.name,
        languageCode: "fr",
        regionCode: "FR",
        maxResultCount: 10,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      throw new Error(`Recherche par nom échouée [${res.status}]: ${body.slice(0, 300)}`);
    }
    const json = (await res.json()) as {
      places?: Array<{
        id: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        nationalPhoneNumber?: string;
        internationalPhoneNumber?: string;
        rating?: number;
        userRatingCount?: number;
        websiteUri?: string;
        primaryTypeDisplayName?: { text?: string };
        types?: string[];
        regularOpeningHours?: {
          openNow?: boolean;
          periods?: Array<{
            open?: { day?: number; hour?: number; minute?: number };
            close?: { day?: number; hour?: number; minute?: number };
          }>;
        };
      }>;
    };
    const places = json.places ?? [];
    const prospects: Prospect[] = places.map((p) => {
      const name = p.displayName?.text ?? "Sans nom";
      const address = p.formattedAddress ?? "";
      return {
        id: p.id,
        name,
        category:
          p.primaryTypeDisplayName?.text ?? (p.types?.[0] ?? "Commerce").replace(/_/g, " "),
        address,
        phone: p.nationalPhoneNumber ?? p.internationalPhoneNumber ?? null,
        rating: p.rating ?? null,
        reviews: p.userRatingCount ?? null,
        status: classifyWebsite(p.websiteUri) ?? "site",
        website: p.websiteUri ?? null,
        mapsUrl: mapsUrlFor(name, address, p.id),
        hoursToday: todayHoursLabel(p.regularOpeningHours),
      };
    });
    return { prospects: dedupe(prospects), demo: false, scanned: places.length };
  });
