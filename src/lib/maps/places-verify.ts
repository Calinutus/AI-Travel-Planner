import {
  isDisallowedVenue,
  matchesPolicyForInterest,
  resolvePrimaryCity,
} from "@/lib/ai/generate-draft";

export interface LatLng {
  lat: number;
  lng: number;
}

export interface MapsDiagnostic {
  keyMissing: boolean;
  apiBlockedOrFailed: boolean;
  lastError?: string;
}

export interface VerifiedPlace {
  id: string;
  displayName: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  businessStatus?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
  primaryType?: string;
  types?: string[];
}

export interface VerifyAndHealInput {
  venueName: string;
  searchQuery: string;
  fallbackSearchQuery: string;
  neighborhood: string;
  category: string;
  destination: string;
  bias?: LatLng | null;
  usedPlaceIds: Set<string>;
  diagnostic: MapsDiagnostic;
  allowsLodging?: boolean;
  strictInterestTag?: string;
}

export interface VerifyAndHealResult {
  place: VerifiedPlace | null;
  replacedFromOriginal: boolean;
}

const MAX_RADIUS_METERS = 15_000;

const KNOWN_CITY_CENTERS: Record<string, LatLng> = {
  paris: { lat: 48.8566, lng: 2.3522 },
  brasov: { lat: 45.6427, lng: 25.5887 },
  "brașov": { lat: 45.6427, lng: 25.5887 },
  rome: { lat: 41.9028, lng: 12.4964 },
  london: { lat: 51.5072, lng: -0.1276 },
  tokyo: { lat: 35.6762, lng: 139.6503 },
  "new york": { lat: 40.7128, lng: -74.006 },
  barcelona: { lat: 41.3874, lng: 2.1686 },
  berlin: { lat: 52.52, lng: 13.405 },
  "cluj-napoca": { lat: 46.7712, lng: 23.6236 },
};

export function getMapsServerKey(): string | null {
  const key =
    process.env.GOOGLE_MAPS_API_KEY?.trim() ||
    process.env.GOOGLE_MAPS_SERVER_KEY?.trim() ||
    process.env.GOOGLE_PLACES_API_KEY?.trim() ||
    "";
  return key || null;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lng1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lng2)
  ) {
    return Number.NaN;
  }

  const R = 6_371_000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function normalizeLatLng(raw: unknown): LatLng | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Record<string, unknown>;

  const latRaw = obj.lat ?? obj.latitude;
  const lngRaw = obj.lng ?? obj.longitude;

  const lat = typeof latRaw === "number" ? latRaw : Number(latRaw);
  const lng = typeof lngRaw === "number" ? lngRaw : Number(lngRaw);

  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  if (lat === 0 && lng === 0) return null;

  return { lat, lng };
}

function lookupKnownCityCenter(destination: string): LatLng | null {
  const key = resolvePrimaryCity(destination)
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
  return KNOWN_CITY_CENTERS[key] ?? null;
}

export async function resolveDestinationBias(
  destination: string,
  diagnostic: MapsDiagnostic
): Promise<LatLng | null> {
  const fallbackCenter = lookupKnownCityCenter(destination);
  const apiKey = getMapsServerKey();

  if (!apiKey) {
    diagnostic.keyMissing = true;
    return fallbackCenter;
  }

  try {
    const url = `https://maps.googleapis.com/maps/api/geocode/json?address=${encodeURIComponent(
      destination
    )}&key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) {
      diagnostic.apiBlockedOrFailed = true;
      diagnostic.lastError = `Geocode HTTP ${res.status}`;
      return fallbackCenter;
    }

    const data = (await res.json()) as {
      status?: string;
      error_message?: string;
      results?: Array<{
        geometry?: { location?: { lat?: number; lng?: number } };
      }>;
    };

    if (data.status && data.status !== "OK") {
      diagnostic.apiBlockedOrFailed = true;
      diagnostic.lastError = data.error_message ?? data.status;
      return fallbackCenter;
    }

    const coords = normalizeLatLng(data.results?.[0]?.geometry?.location);
    return coords ?? fallbackCenter;
  } catch (err) {
    diagnostic.apiBlockedOrFailed = true;
    diagnostic.lastError =
      err instanceof Error ? err.message : "Geocode network error";
    return fallbackCenter;
  }
}

async function searchPlacesText(
  textQuery: string,
  bias: LatLng | null,
  diagnostic: MapsDiagnostic
): Promise<VerifiedPlace[]> {
  const apiKey = getMapsServerKey();
  if (!apiKey) {
    diagnostic.keyMissing = true;
    return [];
  }

  const body: Record<string, unknown> = {
    textQuery,
    maxResultCount: 6,
  };

  if (bias) {
    body.locationBias = {
      circle: {
        center: { latitude: bias.lat, longitude: bias.lng },
        radius: MAX_RADIUS_METERS,
      },
    };
  }

  const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask":
        "places.id,places.displayName,places.formattedAddress,places.location,places.businessStatus,places.rating,places.userRatingCount,places.googleMapsUri,places.primaryType,places.types",
    },
    body: JSON.stringify(body),
    cache: "no-store",
  });

  if (!res.ok) {
    diagnostic.apiBlockedOrFailed = true;
    diagnostic.lastError = `Places HTTP ${res.status}`;
    return [];
  }

  const data = (await res.json()) as {
    places?: Array<{
      id?: string;
      displayName?: { text?: string } | string;
      formattedAddress?: string;
      location?: {
        latitude?: number;
        longitude?: number;
        lat?: number;
        lng?: number;
      };
      businessStatus?: string;
      rating?: number;
      userRatingCount?: number;
      googleMapsUri?: string;
      primaryType?: string;
      types?: string[];
    }>;
  };

  const results: VerifiedPlace[] = [];
  for (const p of data.places ?? []) {
    const coords = normalizeLatLng(p.location);
    if (!p.id || !coords) continue;

    const displayName =
      typeof p.displayName === "string"
        ? p.displayName
        : (p.displayName?.text ?? "Unknown Place");

    results.push({
      id: p.id,
      displayName,
      formattedAddress: p.formattedAddress ?? "",
      lat: coords.lat,
      lng: coords.lng,
      businessStatus: p.businessStatus,
      rating: p.rating,
      userRatingCount: p.userRatingCount,
      googleMapsUri: p.googleMapsUri,
      primaryType: p.primaryType,
      types: p.types,
    });
  }

  return results;
}

export async function verifyAndHealPlace(
  input: VerifyAndHealInput
): Promise<VerifyAndHealResult> {
  const anchorCenter =
    normalizeLatLng(input.bias) ?? lookupKnownCityCenter(input.destination);

  const queries = [input.searchQuery, input.fallbackSearchQuery].filter(
    (q): q is string => Boolean(q && q.trim())
  );

  let replacedFromOriginal = false;
  const allowsLodging = Boolean(input.allowsLodging);

  for (let qIdx = 0; qIdx < queries.length; qIdx++) {
    const query = queries[qIdx]!;
    const candidates = await searchPlacesText(
      query,
      anchorCenter,
      input.diagnostic
    );

    for (const candidate of candidates) {
      if (input.usedPlaceIds.has(candidate.id)) continue;

      const candidateCoords = normalizeLatLng({
        lat: candidate.lat,
        lng: candidate.lng,
      });
      if (!candidateCoords) continue;

      if (anchorCenter) {
        const distanceMeters = haversineDistanceMeters(
          anchorCenter.lat,
          anchorCenter.lng,
          candidateCoords.lat,
          candidateCoords.lng
        );

        if (Number.isFinite(distanceMeters) && distanceMeters > MAX_RADIUS_METERS) {
          console.warn(
            `[PlacesVerify] Rejected out-of-radius match "${candidate.displayName}" (> 15 km from ${input.destination}).`,
            {
              distanceKm: Number((distanceMeters / 1000).toFixed(2)),
              anchorCenter,
              candidate: candidateCoords,
            }
          );
          continue;
        }
      }

      const disallowed = isDisallowedVenue(
        candidate,
        input.category,
        allowsLodging
      );
      if (disallowed.rejected) {
        console.warn(
          `[PlacesVerify] Rejected disallowed venue "${candidate.displayName}" (${disallowed.reason}).`
        );
        continue;
      }

      if (
        input.strictInterestTag &&
        !matchesPolicyForInterest(candidate, input.strictInterestTag)
      ) {
        console.warn(
          `[PlacesVerify] Rejected type mismatch "${candidate.displayName}" for interest "${input.strictInterestTag}".`
        );
        continue;
      }

      input.usedPlaceIds.add(candidate.id);
      return {
        place: {
          ...candidate,
          lat: candidateCoords.lat,
          lng: candidateCoords.lng,
        },
        replacedFromOriginal: qIdx > 0 || replacedFromOriginal,
      };
    }

    replacedFromOriginal = true;
  }

  return { place: null, replacedFromOriginal };
}
