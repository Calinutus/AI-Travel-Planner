import { generateDraftItinerary } from "./generate-draft";
import {
  haversineDistanceMeters,
  resolveDestinationBias,
  verifyAndHealPlace,
  type MapsDiagnostic,
  type VerifiedPlace,
} from "@/lib/maps/places-verify";
import {
  computeDayRouteMetrics,
  type RouteLegMetric,
} from "@/lib/maps/routes-metrics";
import {
  TripRequestSchema,
  type TravelMode,
  type TripRequest,
} from "@/lib/schemas/itinerary";
import type {
  HydratedDay,
  HydratedItinerary,
  HydratedStop,
} from "@/lib/schemas/hydrated-itinerary";

function pickSmartLegMode(
  prev: VerifiedPlace,
  curr: VerifiedPlace,
  preferredMode: TravelMode
): TravelMode {
  const straightMeters = haversineDistanceMeters(
    prev.lat,
    prev.lng,
    curr.lat,
    curr.lng
  );
  if (straightMeters <= 1200) {
    return "WALKING";
  }
  return preferredMode;
}

export async function buildGroundedItinerary(
  rawRequest: unknown
): Promise<HydratedItinerary & { mapsWarning?: string }> {
  const parsedRequest = TripRequestSchema.safeParse(rawRequest);
  if (!parsedRequest.success) {
    throw new Error(
      `Invalid trip request: ${JSON.stringify(parsedRequest.error.flatten())}`
    );
  }

  const request: TripRequest = parsedRequest.data;
  const draft = await generateDraftItinerary(request);
  const diagnostic: MapsDiagnostic = {
    keyMissing: false,
    apiBlockedOrFailed: false,
  };
  const destinationBias = await resolveDestinationBias(
    request.destination,
    diagnostic
  );
  const usedPlaceIds = new Set<string>();

  const hydratedDays: HydratedDay[] = [];

  for (const day of draft.days) {
    const verifiedEntries: Array<{
      stop: (typeof day.stops)[number];
      place: VerifiedPlace;
      replacedFromOriginal: boolean;
    }> = [];

    for (const draftStop of day.stops) {
      const check = await verifyAndHealPlace({
        venueName: draftStop.venueName || draftStop.title,
        searchQuery: draftStop.searchQuery,
        fallbackSearchQuery: draftStop.fallbackSearchQuery,
        neighborhood: draftStop.neighborhood || day.neighborhoodFocus,
        category: draftStop.category,
        destination: request.destination,
        bias: destinationBias,
        usedPlaceIds,
        diagnostic,
      });

      if (!check.place) {
        continue;
      }

      verifiedEntries.push({
        stop: draftStop,
        place: check.place,
        replacedFromOriginal: check.replacedFromOriginal,
      });
    }

    const places = verifiedEntries.map((entry) => entry.place);
    const legModes: Array<TravelMode | undefined> = places.map((place, idx) => {
      if (idx === 0 || !place) return undefined;
      const prev = places[idx - 1];
      if (!prev) return request.travelMode;
      return pickSmartLegMode(prev, place, request.travelMode);
    });

    const routeMetrics = await computeDayRouteMetrics(
      places,
      legModes,
      diagnostic
    );

    const stops: HydratedStop[] = verifiedEntries.map((entry, idx) => {
      const leg: RouteLegMetric | undefined = routeMetrics.legsBeforeStop[idx];
      const title = entry.place.displayName;
      const rationale = entry.replacedFromOriginal
        ? `Verified operational ${entry.stop.category} in ${entry.stop.neighborhood || day.neighborhoodFocus} selected as a grounded replacement.`
        : entry.stop.rationale;

      return {
        id: `d${day.dayNumber}-s${idx + 1}-${entry.place.id}`,
        title,
        searchQuery: entry.stop.searchQuery,
        category: entry.stop.category,
        timeSlot: entry.stop.timeSlot,
        suggestedStartTime: entry.stop.suggestedStartTime,
        durationMinutes: entry.stop.durationMinutes,
        rationale,
        isVerifiedPlace: true,
        place: {
          placeId: entry.place.id,
          displayName: entry.place.displayName,
          formattedAddress: entry.place.formattedAddress,
          location: {
            lat: entry.place.lat,
            lng: entry.place.lng,
          },
          businessStatus: entry.place.businessStatus,
          rating: entry.place.rating,
          userRatingCount: entry.place.userRatingCount,
          googleMapsUri: entry.place.googleMapsUri,
        },
        legFromPreviousStop: leg
          ? {
              travelMode: leg.travelMode,
              distanceMeters: leg.distanceMeters,
              distanceText: leg.distanceText,
              durationSeconds: leg.durationSeconds,
              durationText: leg.durationText,
            }
          : null,
      };
    });

    const activityMinutes = stops.reduce(
      (sum, stop) => sum + stop.durationMinutes,
      0
    );
    const travelMinutes = stops.reduce(
      (sum, stop) =>
        sum +
        (stop.legFromPreviousStop
          ? Math.round(stop.legFromPreviousStop.durationSeconds / 60)
          : 0),
      0
    );

    hydratedDays.push({
      dayNumber: day.dayNumber,
      theme: day.theme,
      neighborhoodFocus: day.neighborhoodFocus,
      totalDurationMinutes: activityMinutes + travelMinutes,
      totalDistanceMeters: routeMetrics.totalDistanceMeters,
      stops,
    });
  }

  let mapsWarning: string | undefined;
  if (diagnostic.keyMissing) {
    mapsWarning =
      "Google Maps API key is missing: venue grounding and route metrics used approximate fallbacks. Add GOOGLE_MAPS_API_KEY in .env.local.";
  } else if (diagnostic.apiBlockedOrFailed) {
    mapsWarning = `Google Maps API reported an error or restriction (${diagnostic.lastError ?? "check Places & Routes APIs in Google Cloud Console"}).`;
  }

  return {
    id: `trip-${Date.now()}`,
    destination: request.destination,
    tripTitle: draft.tripTitle,
    summary: draft.summary,
    travelMode: request.travelMode,
    budget: request.budget,
    pace: request.pace,
    days: hydratedDays,
    ...(mapsWarning ? { mapsWarning } : {}),
  };
}