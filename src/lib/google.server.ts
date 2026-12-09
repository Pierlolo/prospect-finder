/**
 * Accès à Google Maps (Places + Geocoding), serveur uniquement.
 *
 * - Si GOOGLE_MAPS_API_KEY est définie seule : appels directs à Google.
 * - Si LOVABLE_API_KEY est aussi définie : passe par le connecteur Lovable
 *   (comportement d'origine).
 */

export type GoogleCfg = {
  /** URL de places:searchText */
  placesUrl: string;
  /** URL du géocodage (sans paramètres) */
  geocodeUrl: string;
  /** En-têtes à envoyer à chaque appel */
  headers: Record<string, string>;
  /** Suffixe à ajouter aux URL de géocodage (clé en paramètre en mode direct) */
  keyParam: string;
};

const GATEWAY = "https://connector-gateway.lovable.dev/google_maps";

export function googleConfig(): GoogleCfg | null {
  const mapsKey = process.env["GOOGLE_MAPS_API_KEY"];
  if (!mapsKey) return null;
  const lovableKey = process.env["LOVABLE_API_KEY"];

  if (lovableKey) {
    return {
      placesUrl: `${GATEWAY}/places/v1/places:searchText`,
      geocodeUrl: `${GATEWAY}/maps/api/geocode/json`,
      headers: {
        Authorization: `Bearer ${lovableKey}`,
        "X-Connection-Api-Key": mapsKey,
        "Content-Type": "application/json",
      },
      keyParam: "",
    };
  }
  return {
    placesUrl: "https://places.googleapis.com/v1/places:searchText",
    geocodeUrl: "https://maps.googleapis.com/maps/api/geocode/json",
    headers: {
      "X-Goog-Api-Key": mapsKey,
      "Content-Type": "application/json",
    },
    keyParam: `&key=${encodeURIComponent(mapsKey)}`,
  };
}
