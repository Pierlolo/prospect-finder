export type SiteStatus =
  | "none"
  | "instagram"
  | "facebook"
  | "tiktok"
  | "linktree"
  | "whatsapp"
  | "site";

export type Prospect = {
  id: string;
  name: string;
  category: string;
  address: string;
  phone: string | null;
  rating: number | null;
  reviews: number | null;
  status: SiteStatus;
  website: string | null;
  mapsUrl: string;
  /** Heure de fermeture affichée pour le filtre « De nuit ». */
  closing?: string | null;
  /** Horaires du jour (« Ouvert : 09:00 → 19:00 », « Fermé aujourd'hui »…). */
  hoursToday?: string | null;
  /** Email trouvé sur le site du commerce (mode « Avec site »). */
  email?: string | null;
};

/** Filtres supplémentaires appliqués à la recherche. */
export type SearchMode = "none" | "mobile" | "night" | "never_saved" | "with_site";

export const SEARCH_MODES: { value: SearchMode; label: string; hint: string }[] = [
  { value: "none", label: "Aucun filtre", hint: "Recherche standard" },
  { value: "mobile", label: "Portable", hint: "Uniquement les numéros 06 / 07" },
  { value: "night", label: "De nuit", hint: "Commerces ouverts tard le soir" },
  { value: "never_saved", label: "Jamais enregistré", hint: "Prospects vierges au chargement" },
  { value: "with_site", label: "Avec site + email", hint: "Commerces qui ont un site, email extrait" },
];

/** Requêtes utilisées par le filtre « De nuit ». */
export const NIGHT_QUERIES = [
  "épicerie de nuit",
  "supérette ouverte la nuit",
  "alimentation générale ouverte tard",
  "snack ouvert la nuit",
  "kebab ouvert tard",
  "pizzeria ouverte tard",
  "fast food ouvert la nuit",
  "food truck nuit",
  "restaurant ouvert tard le soir",
  "bar de nuit",
  "bar ouvert tard",
  "pub",
  "boîte de nuit discothèque",
  "club nuit",
  "karaoké",
  "casino salle de jeux",
  "bowling nuit",
  "station-service ouverte 24h",
  "tabac bar de nuit",
  "livraison de nuit restauration",
] as const;

/** Types Google acceptés pour une prospection tardive. */
const NIGHT_TYPES = [
  "restaurant",
  "bar",
  "pub",
  "night_club",
  "cafe",
  "coffee_shop",
  "fast_food_restaurant",
  "pizza_restaurant",
  "hamburger_restaurant",
  "sandwich_shop",
  "meal_takeaway",
  "meal_delivery",
  "ice_cream_shop",
  "bakery",
  "convenience_store",
  "supermarket",
  "grocery_store",
  "liquor_store",
  "casino",
  "bowling_alley",
  "karaoke",
  "gas_station",
  "wine_bar",
  "bar_and_grill",
  "food",
  "_restaurant",
];

const NIGHT_NAME_PATTERNS =
  /(restaurant|pizz|kebab|snack|bar\b|pub\b|brasserie|taverne|bistro|creperie|cr[êe]perie|grill|burger|tacos|sushi|traiteur|glacier|caf[ée]|discoth[èe]que|night|club\b|karaok|casino|bowling|[ée]picerie|sup[ée]rette|proxi|carrefour city|spar|vival|station|tabac|food truck|friterie|rotisserie|r[ôo]tisserie)/i;

const NIGHT_EXCLUDE_PATTERNS =
  /(photograph|plombier|[ée]lectricien|ma[çc]on|b[âa]timent|menuis|charpent|peintre|carreleur|couvreur|terrassement|agence|immobili|assurance|banque|avocat|notaire|comptab|expert|m[ée]decin|dentiste|infirmier|kin[ée]|v[ée]t[ée]rinaire|garage|carrosserie|d[ée]pannage|transport|taxi|ambulance|d[ée]m[ée]nagement|location|rental|nettoyage|pressing|coiffure|coiffeur|institut|esth[ée]tique|auto[- ]?[ée]cole|imprimerie|informatique|conseil|consulting|mairie|poste|assur)/i;

const NIGHT_EXCLUDE_TYPES = [
  "photographer",
  "plumber",
  "electrician",
  "roofing_contractor",
  "general_contractor",
  "painter",
  "moving_company",
  "storage",
  "car_repair",
  "car_dealer",
  "car_rental",
  "car_wash",
  "real_estate_agency",
  "insurance_agency",
  "travel_agency",
  "lawyer",
  "accounting",
  "doctor",
  "dentist",
  "hospital",
  "pharmacy",
  "veterinary_care",
  "beauty_salon",
  "hair_salon",
  "gym",
  "school",
  "bank",
  "atm",
  "post_office",
  "taxi_stand",
  "laundry",
  "consultant",
  "courier_service",
  "hotel",
  "lodging",
  "campground",
];

/** true si l'établissement est réellement pertinent pour une prospection nocturne. */
export function isNightBusiness(
  types: string[] | null | undefined,
  name?: string | null,
  primaryType?: string | null,
): boolean {
  const list = (types ?? []).map((t) => t.toLowerCase());
  const primary = (primaryType ?? "").toLowerCase();
  const label = (name ?? "").trim();
  const all = [...list, primary].filter(Boolean);

  if (all.some((t) => NIGHT_EXCLUDE_TYPES.some((x) => t === x || t.includes(x)))) return false;
  if (NIGHT_EXCLUDE_PATTERNS.test(label)) return false;

  if (all.some((t) => NIGHT_TYPES.some((x) => t === x || t.includes(x)))) return true;
  return NIGHT_NAME_PATTERNS.test(label);
}

/** Numéro de portable français (06 / 07). */
export function isMobilePhone(phone: string | null | undefined): boolean {
  if (!phone) return false;
  const digits = phone.replace(/[^\d+]/g, "").replace(/^\+33/, "0").replace(/^0033/, "0");
  return /^0[67]\d{8}$/.test(digits);
}

type OpeningHours = {
  openNow?: boolean;
  periods?: Array<{
    open?: { day?: number; hour?: number; minute?: number };
    close?: { day?: number; hour?: number; minute?: number };
  }>;
};

function closeTimes(hours: OpeningHours | null | undefined) {
  return (hours?.periods ?? [])
    .map((p) => p.close)
    .filter((c): c is { hour?: number; minute?: number } => !!c)
    .map((c) => {
      const h = c.hour ?? 0;
      const m = c.minute ?? 0;
      // score : les fermetures après minuit comptent comme les plus tardives
      return { h, m, score: (h <= 6 ? h + 24 : h) * 60 + m };
    });
}

/** true si l'établissement est réellement ouvert 24 h/24. */
export function isAlwaysOpen(hours: OpeningHours | null | undefined): boolean {
  const periods = hours?.periods ?? [];
  if (periods.length === 0) return false;
  return periods.every((p) => p.open && !p.close);
}

/**
 * true si les horaires se prolongent nettement après minuit (1 h → 6 h)
 * ou si l'établissement est ouvert 24 h/24.
 */
export function isLateNightHours(hours: OpeningHours | null | undefined): boolean {
  if (isAlwaysOpen(hours)) return true;
  const times = closeTimes(hours);
  if (times.length === 0) return false;
  // 01:00 = 25 h en score ; 22 h, 23 h et minuit pile sont donc écartés.
  return times.some((t) => t.score >= 25 * 60);
}

/** Libellé d'heure de fermeture (« Ferme à 01:00 » / « Ouvert 24 h/24 »). */
export function closingLabel(hours: OpeningHours | null | undefined): string | null {
  const periods = hours?.periods ?? [];
  if (periods.length === 0) return null;
  if (isAlwaysOpen(hours)) return "Ouvert 24 h/24";
  const times = closeTimes(hours);
  if (times.length === 0) return "Ouvert 24 h/24";
  const latest = times.reduce((a, b) => (b.score > a.score ? b : a));
  return `Ferme à ${String(latest.h).padStart(2, "0")}:${String(latest.m).padStart(2, "0")}`;
}

/** Index du jour (0 = dimanche) dans le fuseau Europe/Paris. */
export function parisDayIndex(now: Date = new Date()): number {
  const name = new Intl.DateTimeFormat("en-US", {
    timeZone: "Europe/Paris",
    weekday: "short",
  }).format(now);
  const map: Record<string, number> = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };
  return map[name] ?? now.getDay();
}

const hhmm = (h?: number, m?: number) =>
  `${String(h ?? 0).padStart(2, "0")}:${String(m ?? 0).padStart(2, "0")}`;

/**
 * Horaires du jour : « Ouvert : 18:00 → 03:00 », « Ouvert 24 h/24 »,
 * « Fermé aujourd'hui », ou null si aucune donnée (→ « Horaires non renseignés »).
 * Les fermetures après minuit sont conservées telles quelles (changement de jour).
 */
export function todayHoursLabel(
  hours: OpeningHours | null | undefined,
  day: number = parisDayIndex(),
): string | null {
  const periods = hours?.periods ?? [];
  if (periods.length === 0) return null;
  if (isAlwaysOpen(hours)) return "Ouvert 24 h/24";
  const todays = periods.filter((p) => p.open?.day === day);
  if (todays.length === 0) return "Fermé aujourd'hui";
  const ranges = todays.map((p) =>
    p.close
      ? `${hhmm(p.open?.hour, p.open?.minute)} → ${hhmm(p.close.hour, p.close.minute)}`
      : `${hhmm(p.open?.hour, p.open?.minute)} → 24:00`,
  );
  return `Ouvert : ${ranges.join(", ")}`;
}




export type SearchResult = {
  prospects: Prospect[];
  demo: boolean;
  scanned: number;
};

export const RADII = [2, 5, 10, 20, 30, 50, 75, 105] as const;

/** Valeur spéciale du sélecteur de zone : balayage automatique de toute la Corse. */
export const CORSICA = "corsica";

/** Zones de balayage couvrant l'île (rayon ~22 km chacune, avec recouvrement). */
export const CORSICA_ZONES = [
  "Bastia",
  "Saint-Florent",
  "Calvi",
  "L'Île-Rousse",
  "Ponte-Leccia",
  "Corte",
  "Vescovato",
  "Cervione",
  "Aléria",
  "Ghisonaccia",
  "Solenzara",
  "Zonza",
  "Porto-Vecchio",
  "Bonifacio",
  "Figari",
  "Sartène",
  "Propriano",
  "Ajaccio",
  "Sagone",
  "Porto (Ota), Corse",
] as const;

export const CORSICA_ZONE_RADIUS_KM = 22;

export const ACTIVITIES: { value: string; label: string; query: string; group?: string; sweep?: boolean }[] = [
  { value: "all", label: "Toutes les activités", query: "commerce" },
  { value: "restaurant", label: "Restaurant", query: "restaurant" },
  { value: "brasserie", label: "Brasserie", query: "brasserie" },
  { value: "bar", label: "Bar", query: "bar" },
  { value: "hotel", label: "Hôtel", query: "hôtel" },
  { value: "bijouterie", label: "Bijouterie", query: "bijouterie" },
  { value: "coiffeur", label: "Coiffeur", query: "salon de coiffure" },
  { value: "beaute", label: "Institut de beauté", query: "institut de beauté" },
  { value: "garage", label: "Garage", query: "garage automobile" },
  { value: "artisan", label: "Artisan", query: "artisan" },
  { value: "boulangerie", label: "Boulangerie", query: "boulangerie" },
  { value: "boutique", label: "Boutique", query: "boutique" },
  { value: "immobilier", label: "Immobilier", query: "agence immobilière" },
  { value: "sport", label: "Salle de sport", query: "salle de sport" },
  { value: "fleuriste", label: "Fleuriste", query: "fleuriste" },
  { value: "photographe", label: "Photographe", query: "photographe" },
  { value: "autre", label: "Autre", query: "entreprise locale" },
  // ===== Aventure & Loisirs : une seule catégorie qui balaie tous les services =====
  { value: "aventure-loisirs", label: "Aventure & Loisirs", query: "activités loisirs", sweep: false },
];

/**
 * Toutes les requêtes balayées quand on sélectionne « Aventure & Loisirs ».
 * Une seule catégorie visible, mais une recherche multi-services.
 */
export const AVENTURE_QUERIES = [
  "parc aquatique",
  "parc aventure accrobranche",
  "randonnée quad location quad",
  "randonnée buggy location buggy",
  "centre équestre balade à cheval",
  "excursion 4x4",
  "location jet-ski",
  "location de bateaux",
  "promenade en bateau excursion en mer",
  "parachute ascensionnel",
  "parapente",
  "parachutisme saut en parachute",
  "canyoning",
  "via ferrata",
  "escalade salle d'escalade",
  "tyrolienne",
  "spéléologie",
  "rafting",
  "location kayak canoë",
  "location paddle stand up paddle",
  "bouée tractée",
  "ski nautique wakeboard",
  "plongée sous-marine club de plongée",
  "snorkeling randonnée palmée",
  "école de voile catamaran",
  "kitesurf école de surf",
  "location pédalo",
  "flyboard seabob",
  "pêche en mer sortie pêche",
  "location VTT vélos électriques",
  "randonnée guidée accompagnateur",
  "balade avec des ânes",
  "karting",
  "paintball",
  "laser game",
  "escape game",
  "parc de loisirs parc d'attractions",
  "mini-golf",
  "baptême de l'air",
  "ULM paramoteur",
  "aéroclub",
  "observation dauphins baleines sortie en mer",
  "croisière touristique",
] as const;

export const STATUS_LABEL: Record<SiteStatus, string> = {
  none: "Aucun site",
  instagram: "Instagram",
  facebook: "Facebook",
  tiktok: "TikTok",
  linktree: "Linktree",
  whatsapp: "WhatsApp",
  site: "Site web existant",
};

/**
 * Classe un site web. Renvoie null quand il s'agit d'un vrai site indépendant
 * (l'établissement est alors écarté des prospects).
 */
/**
 * Types Google Places qui ne sont PAS de vrais prospects commerciaux
 * (lieux publics, naturels, infrastructures). Liste volontairement
 * conservative : les commerces, activités touristiques et entreprises
 * (y compris ouvertes 24h/24 : taxi, dépannage…) ne sont PAS exclus.
 */
const EXCLUDED_TYPES = new Set([
  // Parcs, jardins, lieux naturels
  "park",
  "national_park",
  "state_park",
  "dog_park",
  "picnic_ground",
  "playground",
  "garden",
  "plaza",
  "beach",
  "natural_feature",
  "hiking_area",
  "wildlife_refuge",
  // Monuments, points de vue, patrimoine non commercial
  "monument",
  "historical_landmark",
  "observation_deck",
  "water_tower",
  "lighthouse",
  "flagpole",
  "bridge",
  "drinking_water_fountain",
  // Parkings et infrastructures de transport
  "parking",
  "electric_vehicle_charging_station",
  "rest_stop",
  "bus_stop",
  "bus_station",
  "train_station",
  "subway_station",
  "transit_station",
  "transit_depot",
  "light_rail_station",
  // Services publics et administratif
  "post_office",
  "public_bathroom",
  "city_hall",
  "courthouse",
  "embassy",
  "fire_station",
  "police",
  "local_government_office",
  "government_office",
  "library",
  // Cimetières et lieux de culte
  "cemetery",
  "church",
  "hindu_temple",
  "mosque",
  "synagogue",
  "place_of_worship",
  // Écoles
  "school",
  "primary_school",
  "secondary_school",
  "university",
  "preschool",
  // Lieux, infrastructures et espaces publics supplémentaires
  "tourist_attraction",
  "point_of_interest",
  "cultural_landmark",
  "historical_place",
  "monument",
  "sculpture",
  "public_bath",
  "athletic_field",
  "stadium",
  "marina",
  "airport",
  "ferry_terminal",
  "heliport",
  "international_airport",
  "hospital",
  "cemetery",
  "town_square",
  "campground_public",
]);

/**
 * Types Google indiquant une véritable activité commerciale.
 * Leur présence l'emporte toujours sur la liste d'exclusion
 * (ex. « restaurant de plage », « location de jet-ski » sur une plage).
 */
const COMMERCIAL_TYPE_HINTS = [
  "store",
  "shop",
  "restaurant",
  "cafe",
  "bar",
  "food",
  "bakery",
  "lodging",
  "hotel",
  "motel",
  "guest_house",
  "bed_and_breakfast",
  "resort_hotel",
  "campground",
  "rv_park",
  "spa",
  "beauty_salon",
  "hair_salon",
  "nail_salon",
  "gym",
  "fitness_center",
  "car_repair",
  "car_dealer",
  "car_rental",
  "car_wash",
  "real_estate_agency",
  "insurance_agency",
  "travel_agency",
  "tour_agency",
  "boat_rental",
  "bicycle_store",
  "florist",
  "jewelry_store",
  "clothing_store",
  "pharmacy",
  "veterinary_care",
  "dentist",
  "doctor",
  "lawyer",
  "accounting",
  "electrician",
  "plumber",
  "painter",
  "roofing_contractor",
  "general_contractor",
  "moving_company",
  "storage",
  "laundry",
  "night_club",
  "casino",
  "bowling_alley",
  "movie_theater",
  "amusement_park",
  "water_park",
  "sports_complex",
  "sporting_goods_store",
  "diving_center",
  "ski_resort",
  "wedding_venue",
  "event_venue",
  "catering",
  "butcher",
  "market",
  "supermarket",
  "convenience_store",
  "liquor_store",
  "wine",
  "brewery",
  "winery",
  "photograph",
  "printer",
  "consultant",
  "agency",
  "service",
  "rental",
  "contractor",
  "dealer",
  "salon",
  "clinic",
  "school_of" /* auto-école, école de voile… */,
];

/** Mots du nom indiquant un simple lieu (à exclure) quand aucune activité commerciale n'est détectée. */
const PLACE_NAME_PATTERNS =
  /^(plage|spiaggia|crique|calanque|calanques|anse|place|piazza|square|monument|statue|fontaine|belv[ée]d[èe]re|point de vue|panorama|mont|monte|punta|pointe|col |cap |sommet|rivi[èe]re|fleuve|lac|[ée]tang|cascade|for[êe]t|maquis|sentier|chemin|route|rue |avenue|boulevard|pont|port de|parking|aire de|parc |jardin|square|site|ruines|tour |citadelle|[ée]glise|chapelle|cath[ée]drale|couvent|abbaye|oratoire|cimeti[èe]re|mairie|h[ôo]tel de ville|pr[ée]fecture|mus[ée]e|biblioth[èe]que|[ée]cole publique|coll[èe]ge|lyc[ée]e|gendarmerie|commissariat|caserne|arr[êe]t|gare|stade|terrain de|lavoir|puits|source|grotte|d[ée]fil[ée]|gorges|vall[ée]e|piscine municipale)\b/i;

/** Mots indiquant une activité commerciale, même sur un lieu naturel. */
const COMMERCIAL_NAME_PATTERNS =
  /(restaurant|paillote|paillotte|bar\b|snack|pizzeria|glacier|cr[êe]perie|traiteur|boulangerie|p[âa]tisserie|boucherie|[ée]picerie|supermarch[ée]|magasin|boutique|shop|store|h[ôo]tel|h[ôo]tellerie|r[ée]sidence|camping|chambre[s]? d.h[ôo]tes|g[îi]te|village vacances|club\b|location|louer|rental|rent\b|excursion|croisi[èe]re|balade|promenade en|s[ée]jour|guide|agence|centre|[ée]cole de|base nautique|plong[ée]e|diving|kayak|paddle|jet[- ]?ski|quad|buggy|accrobranche|aventure|parc aquatique|karting|paintball|laser|escape|golf|[ée]questre|cheval|poney|spa\b|institut|coiffure|coiffeur|barbier|garage|carrosserie|taxi|transport|immobilier|assurance|banque|pharmacie|opticien|fleuriste|bijouterie|photograph|studio|atelier|artisan|menuiserie|plomberie|[ée]lectricit|ma[çc]onnerie|peinture|jardinier|paysagiste|nettoyage|pressing|salle de sport|fitness|yoga|massage|clinique|cabinet|v[ée]t[ée]rinaire|domaine|cave|vignoble|brasserie|ferme|bergerie|march[ée]|kiosque|caf[ée]|tabac|presse|librairie|informatique|d[ée]pannage|entreprise|sarl|eurl|sas\b)/i;

/**
 * Renvoie true si le lieu n'est PAS un vrai prospect commercial.
 * Un simple numéro de téléphone ne suffit jamais à qualifier un prospect :
 * on s'appuie sur les types Google et sur le nom de l'établissement.
 */
export function isExcludedPlace(
  types: string[] | null | undefined,
  name?: string | null,
  primaryType?: string | null,
): boolean {
  const list = (types ?? []).map((t) => t.toLowerCase());
  const label = (name ?? "").trim();
  const primary = (primaryType ?? "").toLowerCase();

  const hasCommercialType = [...list, primary].some((t) =>
    t ? COMMERCIAL_TYPE_HINTS.some((h) => t.includes(h)) : false,
  );
  const commercialName = COMMERCIAL_NAME_PATTERNS.test(label);

  // Une vraie activité commerciale l'emporte toujours (restaurant de plage…).
  if (hasCommercialType || commercialName) return false;

  // Type de lieu public / naturel / infrastructure → exclu.
  if (list.some((t) => EXCLUDED_TYPES.has(t)) || EXCLUDED_TYPES.has(primary)) return true;

  // Nom typique d'un simple lieu, sans indice commercial → exclu.
  if (PLACE_NAME_PATTERNS.test(label)) return true;

  // Aucun signal commercial du tout (types vides ou génériques) → exclu.
  const genericOnly =
    list.length === 0 ||
    list.every((t) => t === "establishment" || t === "point_of_interest" || t === "geocode");
  return genericOnly;
}


export function classifyWebsite(website: string | null | undefined): SiteStatus | null {
  if (!website || !website.trim()) return "none";
  let host = "";
  try {
    host = new URL(website).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    host = website.toLowerCase();
  }
  const map: [RegExp, SiteStatus][] = [
    [/(^|\.)instagram\.com$|instagr\.am/, "instagram"],
    [/(^|\.)facebook\.com$|(^|\.)fb\.(com|me)$|facebook\.co/, "facebook"],
    [/(^|\.)tiktok\.com$/, "tiktok"],
    [/(^|\.)linktr\.ee$|(^|\.)linktree\.com$/, "linktree"],
    [/(^|\.)wa\.me$|(^|\.)whatsapp\.com$/, "whatsapp"],
  ];
  for (const [re, status] of map) if (re.test(host)) return status;
  return null;
}

export function dedupe(list: Prospect[]): Prospect[] {
  const seen = new Set<string>();
  const out: Prospect[] = [];
  for (const p of list) {
    const key = `${p.name.toLowerCase().trim()}|${p.address.toLowerCase().replace(/\s+/g, " ").trim()}`;
    if (seen.has(key) || seen.has(p.id)) continue;
    seen.add(key);
    seen.add(p.id);
    out.push(p);
  }
  return out;
}

export function toCsv(rows: Prospect[]): string {
  const head = [
    "Nom",
    "Catégorie",
    "Adresse",
    "Téléphone",
    "Note",
    "Avis",
    "Statut",
    "Site",
    "Email",
    "Google Maps",
  ];
  const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = rows.map((p) =>
    [
      p.name,
      p.category,
      p.address,
      p.phone ?? "",
      p.rating ?? "",
      p.reviews ?? "",
      STATUS_LABEL[p.status],
      p.website ?? "",
      p.email ?? "",
      p.mapsUrl,
    ]
      .map(esc)
      .join(","),
  );
  return [head.map(esc).join(","), ...lines].join("\n");
}

export function mapsUrlFor(name: string, address: string, placeId?: string) {
  const q = encodeURIComponent(`${name} ${address}`);
  return placeId
    ? `https://www.google.com/maps/search/?api=1&query=${q}&query_place_id=${placeId}`
    : `https://www.google.com/maps/search/?api=1&query=${q}`;
}

const DEMO_SEED: Array<[string, string, string, string | null, number | null, number | null, SiteStatus]> = [
  ["Le Comptoir du Marché", "Restaurant", "12 rue des Halles", "+33 4 78 55 12 09", 4.6, 187, "none"],
  ["Brasserie Saint-Michel", "Brasserie", "3 place Saint-Michel", "+33 4 78 42 88 31", 4.2, 64, "facebook"],
  ["Bar Le Zinc", "Bar", "48 avenue Jean Jaurès", null, 4.4, 302, "instagram"],
  ["Hôtel des Voyageurs", "Hôtel", "7 boulevard de la Gare", "+33 4 72 11 65 40", 3.9, 512, "none"],
  ["Bijouterie Ferrand", "Bijouterie", "21 rue Victor Hugo", "+33 4 78 37 20 15", 4.8, 41, "facebook"],
  ["Coiffure Atelier 22", "Coiffeur", "22 rue de la République", "+33 4 78 90 14 77", 4.9, 158, "instagram"],
  ["Institut Belle Époque", "Institut de beauté", "9 rue Pasteur", "+33 4 78 33 09 51", 4.7, 96, "linktree"],
  ["Garage Moderne", "Garage", "134 route de Vienne", "+33 4 78 61 22 08", 4.1, 73, "none"],
  ["Boulangerie du Pont", "Boulangerie", "5 quai Perrache", "+33 4 78 58 04 12", 4.5, 221, "none"],
  ["Fleurs & Feuilles", "Fleuriste", "17 rue Sainte-Catherine", "+33 4 78 27 61 33", 4.6, 88, "whatsapp"],
  ["Studio Photo Lumière", "Photographe", "62 cours Lafayette", "+33 6 12 44 87 21", 5, 27, "tiktok"],
  ["Fitness Club Nord", "Salle de sport", "88 rue Duguesclin", "+33 4 72 84 19 60", 4.0, 143, "instagram"],
];

export function demoProspects(city: string, activityLabel: string): Prospect[] {
  return DEMO_SEED.map(([name, category, addr, phone, rating, reviews, status], i) => {
    const address = `${addr}, ${city || "Ville de démo"}`;
    return {
      id: `demo-${i}`,
      name,
      category,
      address,
      phone,
      rating,
      reviews,
      status,
      website: status === "none" ? null : `https://${status}.com/${name.toLowerCase().replace(/\W+/g, "")}`,
      mapsUrl: mapsUrlFor(name, address),
    } satisfies Prospect;
  }).filter((p) =>
    activityLabel === "Toutes les activités" ? true : p.category === activityLabel || true,
  );
}

/** Valeur spéciale du sélecteur de zone : France entière (choix d'une région). */
export const FRANCE = "france";
export const REGION_ZONE_RADIUS_KM = 50;

/** 13 régions métropolitaines, couvertes par des zones de ~50 km avec recouvrement. */
export const FRANCE_REGIONS: { value: string; label: string; zones: string[] }[] = [
  { value: "idf", label: "Île-de-France", zones: ["Paris", "Versailles", "Cergy", "Meaux", "Melun", "Étampes", "Provins", "Mantes-la-Jolie"] },
  { value: "hdf", label: "Hauts-de-France", zones: ["Lille", "Dunkerque", "Calais", "Boulogne-sur-Mer", "Arras", "Valenciennes", "Amiens", "Abbeville", "Saint-Quentin", "Beauvais", "Compiègne", "Laon", "Hirson"] },
  { value: "ge", label: "Grand Est", zones: ["Strasbourg", "Colmar", "Mulhouse", "Metz", "Nancy", "Épinal", "Reims", "Charleville-Mézières", "Châlons-en-Champagne", "Troyes", "Chaumont", "Bar-le-Duc", "Verdun", "Saint-Dizier", "Sarreguemines", "Saverne"] },
  { value: "normandie", label: "Normandie", zones: ["Rouen", "Le Havre", "Dieppe", "Évreux", "Caen", "Lisieux", "Alençon", "Saint-Lô", "Cherbourg", "Avranches", "Flers"] },
  { value: "bretagne", label: "Bretagne", zones: ["Rennes", "Saint-Malo", "Saint-Brieuc", "Lannion", "Brest", "Quimper", "Lorient", "Vannes", "Pontivy", "Morlaix", "Fougères"] },
  { value: "pdl", label: "Pays de la Loire", zones: ["Nantes", "Saint-Nazaire", "Angers", "Le Mans", "Laval", "La Roche-sur-Yon", "Les Sables-d'Olonne", "Cholet", "Saumur", "Château-Gontier", "Mamers"] },
  { value: "cvl", label: "Centre-Val de Loire", zones: ["Orléans", "Tours", "Blois", "Chartres", "Dreux", "Bourges", "Châteauroux", "Vierzon", "Montargis", "Loches", "Saint-Amand-Montrond", "Châteaudun"] },
  { value: "bfc", label: "Bourgogne-Franche-Comté", zones: ["Dijon", "Besançon", "Beaune", "Chalon-sur-Saône", "Mâcon", "Auxerre", "Sens", "Nevers", "Autun", "Montbard", "Vesoul", "Belfort", "Lons-le-Saunier", "Pontarlier", "Le Creusot"] },
  { value: "naq", label: "Nouvelle-Aquitaine", zones: ["Bordeaux", "Arcachon", "Libourne", "Bergerac", "Périgueux", "Sarlat-la-Canéda", "Limoges", "Guéret", "Tulle", "Brive-la-Gaillarde", "Ussel", "Poitiers", "Châtellerault", "Niort", "La Rochelle", "Rochefort", "Saintes", "Angoulême", "Cognac", "Royan", "Mont-de-Marsan", "Dax", "Biarritz", "Pau", "Oloron-Sainte-Marie", "Agen", "Marmande", "Lesparre-Médoc", "Bressuire", "Confolens", "Mimizan"] },
  { value: "occitanie", label: "Occitanie", zones: ["Toulouse", "Montpellier", "Nîmes", "Perpignan", "Béziers", "Narbonne", "Carcassonne", "Foix", "Tarbes", "Auch", "Montauban", "Albi", "Castres", "Rodez", "Millau", "Cahors", "Figeac", "Mende", "Alès", "Saint-Gaudens", "Lourdes", "Bagnols-sur-Cèze", "Lodève", "Villefranche-de-Rouergue"] },
  { value: "ara", label: "Auvergne-Rhône-Alpes", zones: ["Lyon", "Villefranche-sur-Saône", "Saint-Étienne", "Roanne", "Grenoble", "Valence", "Montélimar", "Privas", "Aubenas", "Chambéry", "Annecy", "Thonon-les-Bains", "Albertville", "Bourg-Saint-Maurice", "Modane", "Bourg-en-Bresse", "Oyonnax", "Clermont-Ferrand", "Vichy", "Moulins", "Montluçon", "Aurillac", "Saint-Flour", "Le Puy-en-Velay", "Issoire", "Vienne", "Die", "Gap"] },
  { value: "paca", label: "Provence-Alpes-Côte d'Azur", zones: ["Marseille", "Aix-en-Provence", "Toulon", "Hyères", "Fréjus", "Draguignan", "Cannes", "Nice", "Menton", "Avignon", "Carpentras", "Arles", "Manosque", "Digne-les-Bains", "Gap", "Briançon", "Barcelonnette", "Castellane", "Sisteron", "Brignoles"] },
  { value: "corse", label: "Corse", zones: [...CORSICA_ZONES] },
];
