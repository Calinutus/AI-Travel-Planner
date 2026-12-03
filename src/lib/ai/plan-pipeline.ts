import { generateDraftItinerary } from "./generate-draft";
import {
  resolveDestinationBias,
  verifyAndHealPlace,
  type VerifiedPlace,
} from "@/lib/maps/places-verify";
import {
  computeDayRouteMetrics,
  type RouteLegMetric,
} from "@/lib/maps/routes-metrics";
import {
  TripRequestSchema,
  type TripRequest,
} from "@/lib/schemas/itinerary";
import type {
  HydratedDay,
  HydratedItinerary,
  HydratedStop,
} from "@/lib/schemas/hydrated-itinerary";

export async function buildGroundedItinerary(
  rawRequest: unknown
): Promise<HydratedItinerary> {
  const parsedRequest = TripRequestSchema.safeParse(rawRequest);
  if (!parsedRequest.success) {
    throw new Error(
      `Invalid trip request: ${JSON.stringify(parsedRequest.error.flatten())}`
    );
  }

  const request: TripRequest = parsedRequest.data;
  const draft = await generateDraftItinerary(request);
  const destinationBias = await resolveDestinationBias(request.destination);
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

    const routeMetrics = await computeDayRouteMetrics(
      verifiedEntries.map((entry) => entry.place),
      request.travelMode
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
              travelMode: request.travelMode,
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

  return {
    id: `trip-${Date.now()}`,
    destination: request.destination,
    tripTitle: draft.tripTitle,
    summary: draft.summary,
    travelMode: request.travelMode,
    budget: request.budget,
    pace: request.pace,
    days: hydratedDays,
  };
}