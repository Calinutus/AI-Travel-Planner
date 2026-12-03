import type { TravelMode } from "@/lib/schemas/itinerary";
import { getMapsServerKey, type VerifiedPlace } from "./places-verify";

const ROUTES_COMPUTE_URL =
  "https://routes.googleapis.com/directions/v2:computeRoutes";

export interface RouteLegMetric {
  distanceMeters: number;
  distanceText: string;
  durationSeconds: number;
  durationText: string;
  encodedPolyline?: string;
}

export interface DayRouteMetrics {
  totalDistanceMeters: number;
  legsBeforeStop: Array<RouteLegMetric | undefined>;
}

function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  return `${(meters / 1000).toFixed(1)} km`;
}

function parseDurationSeconds(duration: string | undefined): number {
  if (!duration) return 0;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(duration.trim());
  if (!match?.[1]) return 0;
  return Math.round(Number(match[1]));
}

function formatDuration(seconds: number): string {
  const mins = Math.max(1, Math.round(seconds / 60));
  if (mins < 60) {
    return `${mins} min`;
  }
  const hours = Math.floor(mins / 60);
  const remMins = mins % 60;
  return remMins > 0 ? `${hours}h ${remMins}m` : `${hours}h`;
}

function mapTravelMode(mode: TravelMode): "TRANSIT" | "WALK" | "DRIVE" {
  switch (mode) {
    case "WALKING":
      return "WALK";
    case "DRIVING":
      return "DRIVE";
    case "TRANSIT":
    default:
      return "TRANSIT";
  }
}

async function computeSingleLeg(
  origin: VerifiedPlace,
  destination: VerifiedPlace,
  travelMode: TravelMode,
  apiKey: string
): Promise<RouteLegMetric | undefined> {
  const routesTravelMode = mapTravelMode(travelMode);

  try {
    const body: Record<string, unknown> = {
      origin: {
        location: {
          latLng: {
            latitude: origin.lat,
            longitude: origin.lng,
          },
        },
      },
      destination: {
        location: {
          latLng: {
            latitude: destination.lat,
            longitude: destination.lng,
          },
        },
      },
      travelMode: routesTravelMode,
    };

    if (routesTravelMode === "DRIVE") {
      body.routingPreference = "TRAFFIC_AWARE";
    }

    const res = await fetch(ROUTES_COMPUTE_URL, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey,
        "X-Goog-FieldMask":
          "routes.distanceMeters,routes.duration,routes.polyline.encodedPolyline",
      },
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const errorBody = await res.text();
      console.error(
        `[RoutesMetrics] HTTP ${res.status} (${routesTravelMode}) "${origin.displayName}" -> "${destination.displayName}": ${errorBody}`
      );
      return undefined;
    }

    const data = (await res.json()) as {
      routes?: Array<{
        distanceMeters?: number;
        duration?: string;
        polyline?: { encodedPolyline?: string };
      }>;
    };
    const route = data.routes?.[0];
    if (!route || typeof route.distanceMeters !== "number") {
      return undefined;
    }

    const durationSeconds = parseDurationSeconds(route.duration);
    return {
      distanceMeters: route.distanceMeters,
      distanceText: formatDistance(route.distanceMeters),
      durationSeconds,
      durationText: formatDuration(durationSeconds),
      encodedPolyline: route.polyline?.encodedPolyline,
    };
  } catch (err) {
    console.error(
      `[RoutesMetrics] Request error "${origin.displayName}" -> "${destination.displayName}":`,
      err
    );
    return undefined;
  }
}

export async function computeDayRouteMetrics(
  places: Array<VerifiedPlace | null>,
  travelMode: TravelMode
): Promise<DayRouteMetrics> {
  const legsBeforeStop: Array<RouteLegMetric | undefined> = places.map(
    () => undefined
  );
  let totalDistanceMeters = 0;

  const apiKey = getMapsServerKey();
  if (!apiKey) {
    console.error(
      "[RoutesMetrics] Missing GOOGLE_MAPS_SERVER_KEY / GOOGLE_MAPS_API_KEY."
    );
    return { totalDistanceMeters, legsBeforeStop };
  }

  for (let i = 1; i < places.length; i++) {
    const prev = places[i - 1];
    const curr = places[i];
    if (!prev || !curr) continue;

    const leg = await computeSingleLeg(prev, curr, travelMode, apiKey);
    if (leg) {
      legsBeforeStop[i] = leg;
      totalDistanceMeters += leg.distanceMeters;
    }
  }

  return { totalDistanceMeters, legsBeforeStop };
}