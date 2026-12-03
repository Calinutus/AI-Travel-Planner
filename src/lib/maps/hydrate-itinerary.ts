import { getEnv } from "@/lib/env";
import {
  HydratedItinerarySchema,
  type GeoPoint,
  type HydratedDay,
  type HydratedItinerary,
  type HydratedStop,
  type LegMetrics,
  type PlaceDetails,
} from "@/lib/schemas/hydrated-itinerary";
import type { AIDraftItinerary, AIPlannedStop, TravelMode } from "@/lib/schemas/itinerary";

type PlacesTextSearchResponse = {
  places?: Array<{
    id?: string;
    formattedAddress?: string;
    location?: { latitude?: number; longitude?: number };
    rating?: number;
    userRatingCount?: number;
    googleMapsUri?: string;
  }>;
};

type RoutesComputeResponse = {
  routes?: Array<{
    duration?: string;
    distanceMeters?: number;
  }>;
};

function parseDurationSeconds(duration: string | undefined): number {
  if (!duration) return 0;
  const seconds = Number.parseInt(duration.replace(/s$/, ""), 10);
  return Number.isFinite(seconds) && seconds >= 0 ? seconds : 0;
}

function formatDurationText(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) return `${mins} min`;
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins === 0 ? `${hours} hr` : `${hours} hr ${remMins} min`;
}

function formatDistanceText(meters: number): string {
  if (meters < 1000) return `${meters} m`;
  return `${(meters / 1000).toFixed(1)} km`;
}

async function findPlace(
  query: string,
  destination: string,
  apiKey: string
): Promise<PlaceDetails | null> {
  const response = await fetch("https://places.googleapis.com/v1/places:searchText", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask":
        "places.id,places.formattedAddress,places.location,places.rating,places.userRatingCount,places.googleMapsUri",
    },
    body: JSON.stringify({
      textQuery: `${query} in ${destination}`,
      maxResultCount: 1,
    }),
  });

  if (!response.ok) return null;

  const data = (await response.json()) as PlacesTextSearchResponse;
  const place = data.places?.[0];
  const lat = place?.location?.latitude;
  const lng = place?.location?.longitude;

  if (!place?.id || !place.formattedAddress || lat === undefined || lng === undefined) {
    return null;
  }

  return {
    placeId: place.id,
    formattedAddress: place.formattedAddress,
    location: { lat, lng },
    ...(place.rating !== undefined ? { rating: place.rating } : {}),
    ...(place.userRatingCount !== undefined
      ? { userRatingCount: place.userRatingCount }
      : {}),
    ...(place.googleMapsUri !== undefined
      ? { googleMapsUri: place.googleMapsUri }
      : {}),
  };
}

async function computeLeg(
  origin: GeoPoint,
  destination: GeoPoint,
  travelMode: TravelMode,
  apiKey: string
): Promise<LegMetrics | null> {
  const response = await fetch("https://routes.googleapis.com/directions/v2:computeRoutes", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Goog-Api-Key": apiKey,
      "X-Goog-FieldMask": "routes.duration,routes.distanceMeters",
    },
    body: JSON.stringify({
      origin: {
        location: { latLng: { latitude: origin.lat, longitude: origin.lng } },
      },
      destination: {
        location: { latLng: { latitude: destination.lat, longitude: destination.lng } },
      },
      travelMode,
    }),
  });

  if (!response.ok) return null;

  const data = (await response.json()) as RoutesComputeResponse;
  const route = data.routes?.[0];
  if (!route || route.distanceMeters === undefined) return null;

  const durationSeconds = parseDurationSeconds(route.duration);
  const distanceMeters = route.distanceMeters;

  return {
    travelMode,
    durationSeconds,
    distanceMeters,
    durationText: formatDurationText(durationSeconds),
    distanceText: formatDistanceText(distanceMeters),
  };
}

export async function hydrateItinerary(params: {
  draft: AIDraftItinerary;
  destination: string;
  travelMode: TravelMode;
  budget: HydratedItinerary["budget"];
  pace: HydratedItinerary["pace"];
}): Promise<HydratedItinerary> {
  const env = getEnv();
  const apiKey = env.GOOGLE_MAPS_SERVER_KEY ?? env.GOOGLE_MAPS_API_KEY;

  const hydratedDays: HydratedDay[] = [];

  for (const day of params.draft.days) {
    const hydratedStops: HydratedStop[] = [];
    let previousLocation: GeoPoint | null = null;
    let totalLegSeconds = 0;
    let totalDistanceMeters = 0;

    for (let i = 0; i < day.stops.length; i++) {
      const stop: AIPlannedStop | undefined = day.stops[i];
      if (!stop) continue;

      const place = apiKey
        ? await findPlace(stop.searchQuery, params.destination, apiKey)
        : null;

      let legFromPreviousStop: LegMetrics | null = null;
      if (apiKey && place && previousLocation) {
        legFromPreviousStop = await computeLeg(
          previousLocation,
          place.location,
          params.travelMode,
          apiKey
        );
        if (legFromPreviousStop) {
          totalLegSeconds += legFromPreviousStop.durationSeconds;
          totalDistanceMeters += legFromPreviousStop.distanceMeters;
        }
      }

      if (place) {
        previousLocation = place.location;
      }

      hydratedStops.push({
        ...stop,
        id: `day-${day.dayNumber}-stop-${i + 1}`,
        place,
        legFromPreviousStop,
        isVerifiedPlace: place !== null,
      });
    }

    const stopMinutes = hydratedStops.reduce((sum, s) => sum + s.durationMinutes, 0);
    const totalDurationMinutes = stopMinutes + Math.round(totalLegSeconds / 60);

    hydratedDays.push({
      dayNumber: day.dayNumber,
      theme: day.theme,
      neighborhoodFocus: day.neighborhoodFocus,
      stops: hydratedStops,
      totalDurationMinutes,
      totalDistanceMeters,
    });
  }

  const result: HydratedItinerary = {
    id: `trip-${Date.now()}`,
    destination: params.destination,
    tripTitle: params.draft.tripTitle,
    summary: params.draft.summary,
    travelMode: params.travelMode,
    budget: params.budget,
    pace: params.pace,
    days: hydratedDays,
  };

  return HydratedItinerarySchema.parse(result);
}