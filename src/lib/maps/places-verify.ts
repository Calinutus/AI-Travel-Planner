import { getEnv } from "@/lib/env";
import {
  isGenericVenueName,
  resolvePrimaryCity,
} from "@/lib/ai/generate-draft";

const PLACES_TEXT_SEARCH_URL =
  "https://places.googleapis.com/v1/places:searchText";

const PLACE_FIELD_MASK = [
  "places.id",
  "places.displayName",
  "places.formattedAddress",
  "places.location",
  "places.businessStatus",
  "places.rating",
  "places.userRatingCount",
  "places.googleMapsUri",
].join(",");

const BIAS_FIELD_MASK = "places.location,places.formattedAddress";
const MAX_DISTANCE_FROM_CENTER_KM = 15;

export interface VerifiedPlace {
  id: string;
  displayName: string;
  formattedAddress: string;
  lat: number;
  lng: number;
  businessStatus?: string;
  rating: number;
  userRatingCount?: number;
  googleMapsUri?: string;
}

interface RawPlaceResult {
  id?: string;
  displayName?: { text?: string };
  formattedAddress?: string;
  location?: { latitude?: number; longitude?: number };
  businessStatus?: string;
  rating?: number;
  userRatingCount?: number;
  googleMapsUri?: string;
}

export interface DestinationBias {
  lat: number;
  lng: number;
  radiusMeters: number;
  resolvedCity: string;
}

export interface MapsDiagnostic {
  keyMissing: boolean;
  apiBlockedOrFailed: boolean;
  lastError?: string;
}

export function getMapsServerKey(): string | null {
  const env = getEnv();
  return (
    env.GOOGLE_MAPS_SERVER_KEY ??
    env.GOOGLE_MAPS_API_KEY ??
    env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY ??
    null
  );
}

export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371000;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export async function resolveDestinationBias(
  destination: string,
  diagnostic?: MapsDiagnostic
): Promise<DestinationBias | undefined> {
  const resolvedCity = resolvePrimaryCity(destination);
  const apiKey = getMapsServerKey();

  if (!apiKey) {
    if (diagnostic) {
      diagnostic.keyMissing = true;
      diagnostic.lastError =
        "GOOGLE_MAPS_API_KEY / GOOGLE_MAPS_SERVER_KEY is not configured.";
    }
    console.error(
      "[PlacesVerify] Missing GOOGLE_MAPS_SERVER_KEY / GOOGLE_MAPS_API_KEY."
    );
    return undefined;
  }

  try {
    const res = await fetch(PLACES_TEXT_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": BIAS_FIELD_MASK,
      },
      body: JSON.stringify({
        textQuery: `${resolvedCity}, Romania`,
        maxResultCount: 1,
      }),
    });

    if (!res.ok) {
      const errText = await res.text();
      if (diagnostic) {
        diagnostic.apiBlockedOrFailed = res.status === 403 || res.status === 400;
        diagnostic.lastError = `Places API (${res.status}): ${errText}`;
      }
      console.error(
        `[PlacesVerify] Destination lookup failed (${res.status}) for "${resolvedCity}": ${errText}`
      );
      return undefined;
    }

    const data = (await res.json()) as { places?: RawPlaceResult[] };
    const loc = data.places?.[0]?.location;
    if (typeof loc?.latitude === "number" && typeof loc?.longitude === "number") {
      return {
        lat: loc.latitude,
        lng: loc.longitude,
        radiusMeters: MAX_DISTANCE_FROM_CENTER_KM * 1000,
        resolvedCity,
      };
    }

    return undefined;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (diagnostic) {
      diagnostic.apiBlockedOrFailed = true;
      diagnostic.lastError = `Places network error: ${msg}`;
    }
    console.error(
      `[PlacesVerify] Network error resolving "${resolvedCity}":`,
      err
    );
    return undefined;
  }
}

function isWideRegionRequest(destination: string): boolean {
  return /\b(region|area|coast|valley|transylvania|alps|tuscany|andalusia)\b/i.test(
    destination
  );
}

function isWithinCityRadius(
  lat: number,
  lng: number,
  destination: string,
  bias?: DestinationBias
): boolean {
  if (!bias || isWideRegionRequest(destination)) return true;
  const distanceKm =
    haversineDistanceMeters(bias.lat, bias.lng, lat, lng) / 1000;
  return distanceKm <= MAX_DISTANCE_FROM_CENTER_KM;
}

function isValidCandidate(
  place: RawPlaceResult,
  destination: string,
  bias?: DestinationBias,
  minRating = 4.0
): VerifiedPlace | null {
  if (!place.id || !place.displayName?.text || !place.formattedAddress) {
    return null;
  }

  if (isGenericVenueName(place.displayName.text)) {
    return null;
  }

  const lat = place.location?.latitude;
  const lng = place.location?.longitude;
  if (typeof lat !== "number" || typeof lng !== "number") {
    return null;
  }

  if (
    place.businessStatus === "CLOSED_PERMANENTLY" ||
    place.businessStatus === "CLOSED_TEMPORARILY"
  ) {
    return null;
  }

  if (place.businessStatus && place.businessStatus !== "OPERATIONAL") {
    return null;
  }

  if (!isWithinCityRadius(lat, lng, destination, bias)) {
    console.warn(
      `[PlacesVerify] Rejected out-of-radius match "${place.displayName.text}" (> ${MAX_DISTANCE_FROM_CENTER_KM} km from ${bias?.resolvedCity ?? destination}).`
    );
    return null;
  }

  if (typeof place.rating !== "number" || place.rating < minRating) {
    return null;
  }

  return {
    id: place.id,
    displayName: place.displayName.text,
    formattedAddress: place.formattedAddress,
    lat,
    lng,
    businessStatus: place.businessStatus ?? "OPERATIONAL",
    rating: place.rating,
    userRatingCount: place.userRatingCount,
    googleMapsUri: place.googleMapsUri,
  };
}

async function searchPlacesCandidates(params: {
  textQuery: string;
  bias?: DestinationBias;
  minRating?: number;
  maxResultCount?: number;
  diagnostic?: MapsDiagnostic;
}): Promise<RawPlaceResult[]> {
  const apiKey = getMapsServerKey();
  if (!apiKey) {
    if (params.diagnostic) {
      params.diagnostic.keyMissing = true;
    }
    console.error(
      "[PlacesVerify] GOOGLE_MAPS_SERVER_KEY / GOOGLE_MAPS_API_KEY is missing."
    );
    return [];
  }

  const body: Record<string, unknown> = {
    textQuery: params.textQuery,
    maxResultCount: params.maxResultCount ?? 5,
  };

  if (typeof params.minRating === "number") {
    body.minRating = params.minRating;
  }

  if (params.bias) {
    body.locationBias = {
      circle: {
        center: {
          latitude: params.bias.lat,
          longitude: params.bias.lng,
        },
        radius: params.bias.radiusMeters,
      },
    };
  }

  try {
    const res = await fetch(PLACES_TEXT_SEARCH_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask": PLACE_FIELD_MASK,
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errorText = await res.text();
      if (params.diagnostic) {
        params.diagnostic.apiBlockedOrFailed =
          res.status === 403 || res.status === 400;
        params.diagnostic.lastError = `Places API (${res.status}): ${errorText}`;
      }
      console.error(
        `[PlacesVerify] HTTP ${res.status} for "${params.textQuery}": ${errorText}`
      );
      return [];
    }

    const data = (await res.json()) as { places?: RawPlaceResult[] };
    const places = Array.isArray(data.places) ? data.places : [];
    if (places.length === 0) {
      console.warn(
        `[PlacesVerify] Empty places list returned for query: "${params.textQuery}"`
      );
    }
    return places;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (params.diagnostic) {
      params.diagnostic.apiBlockedOrFailed = true;
      params.diagnostic.lastError = `Places request error: ${msg}`;
    }
    console.error(
      `[PlacesVerify] Fetch error for "${params.textQuery}":`,
      err
    );
    return [];
  }
}

export interface VerifyWithFallbackInput {
  venueName: string;
  searchQuery: string;
  fallbackSearchQuery: string;
  neighborhood: string;
  category: string;
  destination: string;
  bias?: DestinationBias;
  usedPlaceIds: Set<string>;
  diagnostic?: MapsDiagnostic;
}

export interface VerifyWithFallbackResult {
  place: VerifiedPlace | null;
  replacedFromOriginal: boolean;
}

export async function verifyAndHealPlace(
  input: VerifyWithFallbackInput
): Promise<VerifyWithFallbackResult> {
  if (!isGenericVenueName(input.venueName)) {
    const primaryCandidates = await searchPlacesCandidates({
      textQuery: input.searchQuery,
      bias: input.bias,
      maxResultCount: 4,
      diagnostic: input.diagnostic,
    });

    for (const raw of primaryCandidates) {
      const verified = isValidCandidate(raw, input.destination, input.bias, 4.0);
      if (verified && !input.usedPlaceIds.has(verified.id)) {
        input.usedPlaceIds.add(verified.id);
        return { place: verified, replacedFromOriginal: false };
      }
    }
  }

  const fallbackCandidates = await searchPlacesCandidates({
    textQuery: input.fallbackSearchQuery,
    bias: input.bias,
    maxResultCount: 4,
    diagnostic: input.diagnostic,
  });

  for (const raw of fallbackCandidates) {
    const verified = isValidCandidate(raw, input.destination, input.bias, 4.0);
    if (verified && !input.usedPlaceIds.has(verified.id)) {
      input.usedPlaceIds.add(verified.id);
      return { place: verified, replacedFromOriginal: true };
    }
  }

  const city = input.bias?.resolvedCity ?? resolvePrimaryCity(input.destination);
  const queries = [
    `${input.category} in ${input.neighborhood}, ${city}`,
    `top ${input.category} in ${city}`,
    `popular attractions in ${city}`,
  ];

  for (const query of queries) {
    const replacementCandidates = await searchPlacesCandidates({
      textQuery: query,
      bias: input.bias,
      minRating: 4.0,
      maxResultCount: 8,
      diagnostic: input.diagnostic,
    });

    for (const raw of replacementCandidates) {
      const verified = isValidCandidate(raw, input.destination, input.bias, 4.0);
      if (verified && !input.usedPlaceIds.has(verified.id)) {
        input.usedPlaceIds.add(verified.id);
        return { place: verified, replacedFromOriginal: true };
      }
    }
  }

  console.warn(
    `[PlacesVerify] Could not find an unused operational place >= 4.0★ for "${input.venueName}" in "${city}".`
  );
  return { place: null, replacedFromOriginal: false };
}