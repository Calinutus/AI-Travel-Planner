import {
  buildVenueSpecificRationale,
  generateDraftItinerary,
  parseSpecialNotes,
  resolvePrimaryCity,
} from "./generate-draft";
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
  type Pace,
  type TravelMode,
  type TripRequest,
} from "@/lib/schemas/itinerary";
import type {
  HydratedDay,
  HydratedItinerary,
  HydratedStop,
} from "@/lib/schemas/hydrated-itinerary";
import {
  formatMinutesToHHMM,
  parseHhMm,
  resolveDayTimeWindowSafe,
  syncDayWindows,
  type DayTimeWindow,
} from "@/lib/day-windows";

export interface FittedDaySchedule {
  stops: HydratedStop[];
  windowStartMin: number;
  windowEndMin: number;
  windowMinutes: number;
  activeMinutes: number;
  travelMinutes: number;
  totalDurationMinutes: number;
  totalDistanceMeters: number;
  totalDistanceKm: number;
  droppedStopCount: number;
  clampedStopCount: number;
  overflowMinutes: number;
}

export interface PipelineStageDiagnostic {
  dayNumber: number;
  drafted: number;
  afterPlacesGrounding: number;
  afterCityFilter: number;
  afterWindowFit: number;
  windowMinutes: number;
}

function safeMinutes(value: unknown, fallback: number): number {
  const num = Number(value);
  return Number.isFinite(num) ? Math.round(num) : fallback;
}

function normalizeStopCategory(category: string): HydratedStop["category"] {
  const normalized = category.trim().toLowerCase();

  switch (normalized) {
    case "museum":
      return "museum";
    case "cafe":
      return "cafe";
    case "food":
      return "food";
    case "landmark":
      return "landmark";
    case "nightlife":
      return "nightlife";
    case "park":
      return "park";
    case "neighborhood":
      return "neighborhood";
    case "shopping":
      return "shopping";
  }

  if (normalized.includes("museum") || normalized.includes("gallery")) {
    return "museum";
  }
  if (normalized.includes("cafe") || normalized.includes("coffee")) {
    return "cafe";
  }
  if (
    normalized.includes("food") ||
    normalized.includes("restaurant") ||
    normalized.includes("dining")
  ) {
    return "food";
  }
  if (normalized.includes("nightlife") || normalized.includes("bar")) {
    return "nightlife";
  }
  if (normalized.includes("park") || normalized.includes("nature")) {
    return "park";
  }
  if (normalized.includes("shop") || normalized.includes("retail")) {
    return "shopping";
  }
  if (normalized.includes("neighborhood") || normalized.includes("hidden")) {
    return "neighborhood";
  }

  return "landmark";
}

function paceStopBounds(pace: Pace): { minStop: number; defaultDuration: number } {
  if (pace === "relaxed") return { minStop: 45, defaultDuration: 105 };
  if (pace === "packed") return { minStop: 20, defaultDuration: 55 };
  return { minStop: 30, defaultDuration: 80 };
}

export function fitDayStopsToWindow(
  rawStops: HydratedStop[],
  fallbackMode: TravelMode,
  startTime?: string,
  endTime?: string,
  pace: Pace = "balanced"
): FittedDaySchedule {
  const { minStop: minStopMinutes, defaultDuration } = paceStopBounds(pace);

  const parsedStart = parseHhMm(startTime) ?? 9 * 60 + 30;
  const parsedEndRaw = parseHhMm(endTime) ?? parsedStart + 600;
  const windowStartMin = Number.isFinite(parsedStart) ? parsedStart : 570;
  const windowEndMin =
    Number.isFinite(parsedEndRaw) && parsedEndRaw > windowStartMin
      ? parsedEndRaw
      : windowStartMin + 60;
  const windowMinutes = Math.max(30, windowEndMin - windowStartMin);

  const effectiveMinStop = windowMinutes < minStopMinutes ? 15 : minStopMinutes;

  let cursor = windowStartMin;
  let droppedStopCount = 0;
  let clampedStopCount = 0;
  const fitted: HydratedStop[] = [];

  for (let i = 0; i < rawStops.length; i++) {
    const stop = rawStops[i]!;
    const remainingBeforeLeg = windowEndMin - cursor;

    if (remainingBeforeLeg < effectiveMinStop) {
      droppedStopCount += rawStops.length - i;
      break;
    }

    let leg: HydratedStop["legFromPreviousStop"] = null;
    let legMinutes = 0;

    if (fitted.length > 0) {
      const existingLeg = stop.legFromPreviousStop;
      const mode = existingLeg?.travelMode ?? fallbackMode;
      const rawLegSec = existingLeg ? Number(existingLeg.durationSeconds) : NaN;
      legMinutes =
        Number.isFinite(rawLegSec) && rawLegSec > 0
          ? Math.max(1, Math.round(rawLegSec / 60))
          : pace === "packed"
            ? 6
            : 10;

      if (legMinutes >= remainingBeforeLeg) {
        droppedStopCount += rawStops.length - i;
        break;
      }

      const rawDist = existingLeg ? Number(existingLeg.distanceMeters) : NaN;
      const distanceMeters =
        Number.isFinite(rawDist) && rawDist > 0
          ? Math.round(rawDist)
          : legMinutes * 100;

      leg = existingLeg
        ? {
            ...existingLeg,
            travelMode: mode,
            distanceMeters,
            durationSeconds: legMinutes * 60,
          }
        : {
            travelMode: mode,
            distanceMeters,
            distanceText: `~${(distanceMeters / 1000).toFixed(1)} km`,
            durationSeconds: legMinutes * 60,
            durationText: `~${legMinutes} min`,
          };
      cursor += legMinutes;
    }

    const remainingForStop = windowEndMin - cursor;
    if (remainingForStop < effectiveMinStop) {
      if (fitted.length === 0 && remainingForStop >= 15) {
        clampedStopCount += 1;
        fitted.push({
          ...stop,
          suggestedStartTime: formatMinutesToHHMM(cursor),
          durationMinutes: remainingForStop,
          legFromPreviousStop: null,
        });
        cursor = windowEndMin;
        droppedStopCount += rawStops.length - (i + 1);
        break;
      }
      droppedStopCount += rawStops.length - i;
      break;
    }

    const rawDuration = safeMinutes(stop.durationMinutes, defaultDuration);
    let durationMinutes = Math.max(effectiveMinStop, rawDuration);
    if (durationMinutes > remainingForStop) {
      durationMinutes = remainingForStop;
      clampedStopCount += 1;
    }

    const startLabel = formatMinutesToHHMM(cursor);
    cursor += durationMinutes;

    fitted.push({
      ...stop,
      suggestedStartTime: startLabel,
      durationMinutes,
      legFromPreviousStop: leg,
    });
  }

  if (fitted.length === 0 && rawStops.length > 0 && windowMinutes >= 30) {
    const first = rawStops[0]!;
    const durationMinutes = Math.min(
      windowMinutes,
      Math.max(30, safeMinutes(first.durationMinutes, defaultDuration))
    );
    fitted.push({
      ...first,
      suggestedStartTime: formatMinutesToHHMM(windowStartMin),
      durationMinutes,
      legFromPreviousStop: null,
    });
    clampedStopCount += 1;
    droppedStopCount = Math.max(0, rawStops.length - 1);
    cursor = windowStartMin + durationMinutes;
  }

  const activeMinutes = fitted.reduce(
    (sum, s) => sum + safeMinutes(s.durationMinutes, 0),
    0
  );
  const travelMinutes = fitted.reduce((sum, s) => {
    const sec = s.legFromPreviousStop
      ? Number(s.legFromPreviousStop.durationSeconds)
      : 0;
    if (!Number.isFinite(sec) || sec <= 0) return sum;
    return sum + Math.max(1, Math.round(sec / 60));
  }, 0);
  const totalDistanceMeters = fitted.reduce((sum, s) => {
    const dist = s.legFromPreviousStop
      ? Number(s.legFromPreviousStop.distanceMeters)
      : 0;
    return sum + (Number.isFinite(dist) && dist > 0 ? Math.round(dist) : 0);
  }, 0);
  const overflowMinutes = Math.max(0, cursor - windowEndMin);

  return {
    stops: fitted,
    windowStartMin,
    windowEndMin,
    windowMinutes,
    activeMinutes,
    travelMinutes,
    totalDurationMinutes: activeMinutes + travelMinutes,
    totalDistanceMeters,
    totalDistanceKm: Number((totalDistanceMeters / 1000).toFixed(2)),
    droppedStopCount,
    clampedStopCount,
    overflowMinutes,
  };
}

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
  if (Number.isFinite(straightMeters) && straightMeters <= 1200) {
    return "WALKING";
  }
  return preferredMode;
}

function normalizeForMatch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .trim();
}

function isOutsideCityCluster(
  place: VerifiedPlace,
  anchor: VerifiedPlace | undefined,
  cityName: string
): boolean {
  const cityNorm = normalizeForMatch(cityName);
  const addrNorm = normalizeForMatch(place.formattedAddress ?? "");

  if (anchor) {
    const meters = haversineDistanceMeters(
      anchor.lat,
      anchor.lng,
      place.lat,
      place.lng
    );
    if (Number.isFinite(meters) && meters > 45_000) {
      return true;
    }
  }

  if (addrNorm && cityNorm && !addrNorm.includes(cityNorm)) {
    if (anchor) {
      const meters = haversineDistanceMeters(
        anchor.lat,
        anchor.lng,
        place.lat,
        place.lng
      );
      return Number.isFinite(meters) && meters > 20_000;
    }
    return false;
  }

  return false;
}

export async function buildGroundedItinerary(rawRequest: unknown): Promise<
  HydratedItinerary & {
    mapsWarning?: string;
    stageDiagnostics?: PipelineStageDiagnostic[];
  }
> {
  const parsedRequest = TripRequestSchema.safeParse(rawRequest);
  if (!parsedRequest.success) {
    throw new Error(
      `Invalid trip request: ${JSON.stringify(parsedRequest.error.flatten())}`
    );
  }

  const request: TripRequest = parsedRequest.data;
  const primaryCity = resolvePrimaryCity(request.destination);
  const parsedNotes = parseSpecialNotes(request.notes, primaryCity);

  const normalizedWindows: DayTimeWindow[] = (request.dayWindows ?? []).map(
    (w, idx) => ({
      dayNumber: typeof w.dayNumber === "number" ? w.dayNumber : idx + 1,
      startTime: w.startTime,
      endTime: w.endTime,
    })
  );
  const syncedWindows = syncDayWindows(normalizedWindows, request.days);
  const resolvedWindows = syncedWindows.map((entry, idx) =>
    resolveDayTimeWindowSafe(entry, request.pace, idx + 1)
  );

  const draft = await generateDraftItinerary({
    ...request,
    destination: primaryCity,
    dayWindows: syncedWindows,
  });

  const diagnostic: MapsDiagnostic = {
    keyMissing: false,
    apiBlockedOrFailed: false,
  };
  const destinationBias = await resolveDestinationBias(
    primaryCity,
    diagnostic
  );
  const usedPlaceIds = new Set<string>();
  const hydratedDays: HydratedDay[] = [];
  const stageDiagnostics: PipelineStageDiagnostic[] = [];
  const interestsList =
    request.interests.length > 0
      ? request.interests
      : ["Culture", "Food", "Architecture"];

  for (const day of draft.days) {
    const resolvedWindow =
      resolvedWindows[day.dayNumber - 1] ??
      resolveDayTimeWindowSafe(undefined, request.pace, day.dayNumber);

    const noteInjectionStops = parsedNotes.searchQueries.map((nq) => ({
      title: `${nq.tag} restaurant in ${primaryCity}`,
      searchQuery: nq.query,
      category: nq.category,
      interestTag: "Food",
      requiredNoteTag: nq.tag,
      timeSlot: "afternoon" as const,
      suggestedStartTime: resolvedWindow.startTime,
      durationMinutes: request.pace === "packed" ? 50 : 75,
      rationale: `Matches special note: ${nq.query}`,
    }));

    const candidateStops = [...noteInjectionStops, ...day.stops];

    const groundedEntries: Array<{
      stop: (typeof candidateStops)[number];
      place: VerifiedPlace;
      replacedFromOriginal: boolean;
      matchedNoteTag?: string;
      interestTag: string;
    }> = [];

    for (let sIdx = 0; sIdx < candidateStops.length; sIdx++) {
      const draftStop = candidateStops[sIdx]!;
      const interestTag =
        draftStop.interestTag ?? interestsList[sIdx % interestsList.length]!;

      const check = await verifyAndHealPlace({
        venueName: draftStop.title,
        searchQuery: draftStop.searchQuery.toLowerCase().includes(primaryCity.toLowerCase())
          ? draftStop.searchQuery
          : `${draftStop.searchQuery} ${primaryCity}`,
        fallbackSearchQuery: draftStop.requiredNoteTag
          ? `${draftStop.requiredNoteTag} ${primaryCity}`
          : `${interestTag} ${primaryCity}`,
        neighborhood: day.neighborhoodFocus,
        category: draftStop.category,
        destination: primaryCity,
        bias: destinationBias,
        usedPlaceIds,
        diagnostic,
        allowsLodging: parsedNotes.allowsLodging,
        strictInterestTag:
          interestTag === "Nightlife" || interestTag === "Museums"
            ? interestTag
            : undefined,
      });

      if (!check.place) continue;

      const haystack =
        `${check.place.displayName} ${check.place.formattedAddress} ${draftStop.requiredNoteTag ?? ""}`.toLowerCase();
      const matchedNoteTag = [
        ...parsedNotes.dietaryTags,
        ...parsedNotes.cuisineTags,
        ...parsedNotes.venueRequests,
      ].find((tag) => haystack.includes(tag) || draftStop.requiredNoteTag === tag);

      groundedEntries.push({
        stop: draftStop,
        place: check.place,
        replacedFromOriginal: check.replacedFromOriginal,
        matchedNoteTag,
        interestTag,
      });
    }

    const verifiedEntries: typeof groundedEntries = [];
    let cityAnchor: VerifiedPlace | undefined;

    for (const entry of groundedEntries) {
      if (isOutsideCityCluster(entry.place, cityAnchor, primaryCity)) {
        continue;
      }
      if (!cityAnchor) {
        cityAnchor = entry.place;
      }
      verifiedEntries.push(entry);
    }

    const entriesForDay =
      verifiedEntries.length > 0 ? verifiedEntries : groundedEntries;

    const places = entriesForDay.map((entry) => entry.place);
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
    

    const rawStops: HydratedStop[] =
      entriesForDay.length > 0
        ? entriesForDay.map((entry, idx) => {
            const leg: RouteLegMetric | undefined =
              routeMetrics.legsBeforeStop[idx];
            const title = entry.place.displayName;
            const rationale = buildVenueSpecificRationale({
              venueName: title,
              neighborhood: day.neighborhoodFocus,
              city: primaryCity,
              category: entry.stop.category,
              pace: request.pace,
              matchedNoteTag: entry.matchedNoteTag,
              interestTag: entry.interestTag,
              formattedAddress: entry.place.formattedAddress,
            });

            return {
              id: `d${day.dayNumber}-s${idx + 1}-${entry.place.id}`,
              title,
              searchQuery: entry.stop.searchQuery,
              category: normalizeStopCategory(entry.stop.category),
              timeSlot: entry.stop.timeSlot,
              suggestedStartTime: entry.stop.suggestedStartTime,
              durationMinutes: safeMinutes(
                entry.stop.durationMinutes,
                paceStopBounds(request.pace).defaultDuration
              ),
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
                    distanceMeters: safeMinutes(leg.distanceMeters, 0),
                    distanceText: leg.distanceText,
                    durationSeconds: safeMinutes(leg.durationSeconds, 0),
                    durationText: leg.durationText,
                  }
                : null,
            };
          })
        : day.stops.map((draftStop, idx) => ({
            id: `d${day.dayNumber}-fb${idx + 1}`,
            title: draftStop.title,
            searchQuery: draftStop.searchQuery,
            category: normalizeStopCategory(draftStop.category),
            timeSlot: draftStop.timeSlot,
            suggestedStartTime: resolvedWindow.startTime,
            durationMinutes: Math.min(
              resolvedWindow.availableMinutes,
              safeMinutes(
                draftStop.durationMinutes,
                paceStopBounds(request.pace).defaultDuration
              )
            ),
            rationale: buildVenueSpecificRationale({
              venueName: draftStop.title,
              neighborhood: day.neighborhoodFocus,
              city: primaryCity,
              category: draftStop.category,
              pace: request.pace,
              matchedNoteTag: draftStop.requiredNoteTag,
              interestTag: draftStop.interestTag,
            }),
            isVerifiedPlace: false,
            place: null,
            legFromPreviousStop:
              idx === 0
                ? null
                : {
                    travelMode: request.travelMode,
                    distanceMeters: 800,
                    distanceText: "~0.8 km",
                    durationSeconds: 600,
                    durationText: "~10 min",
                  },
          }));

    const fitted = fitDayStopsToWindow(
      rawStops,
      request.travelMode,
      resolvedWindow.startTime,
      resolvedWindow.endTime,
      request.pace
    );

    stageDiagnostics.push({
      dayNumber: day.dayNumber,
      drafted: candidateStops.length,
      afterPlacesGrounding: groundedEntries.length,
      afterCityFilter: verifiedEntries.length,
      afterWindowFit: fitted.stops.length,
      windowMinutes: fitted.windowMinutes,
    });

    hydratedDays.push({
      dayNumber: day.dayNumber,
      theme: day.theme,
      neighborhoodFocus: day.neighborhoodFocus,
      resolvedWindow: {
        dayNumber: resolvedWindow.dayNumber,
        startTime: resolvedWindow.startTime,
        endTime: resolvedWindow.endTime,
        availableMinutes: fitted.windowMinutes,
        source: resolvedWindow.source,
      },
      totalDurationMinutes: fitted.totalDurationMinutes,
      totalDistanceMeters: fitted.totalDistanceMeters,
      stops: fitted.stops,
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
    destination: primaryCity,
    tripTitle: draft.tripTitle,
    summary: draft.summary,
    travelMode: request.travelMode,
    budget: request.budget,
    pace: request.pace,
    days: hydratedDays,
    stageDiagnostics,
    ...(mapsWarning ? { mapsWarning } : {}),
    
  };
}
