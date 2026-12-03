import type { TravelMode } from "@/lib/schemas/itinerary";
import {
  getMapsServerKey,
  haversineDistanceMeters,
  type MapsDiagnostic,
  type VerifiedPlace,
} from "./places-verify";

const ROUTES_COMPUTE_URL =
  "https://routes.googleapis.com/directions/v2:computeRoutes";

export interface RouteLegMetric {
  travelMode: TravelMode;
  distanceMeters: number;
  distanceText: string;
  durationSeconds: number;
  durationText: string;
  encodedPolyline?: string;
  isApproximate?: boolean;
}

export interface DayRouteMetrics {
  totalDistanceMeters: number;
  legsBeforeStop: Array<RouteLegMetric | undefined>;
}

function formatDistance(meters: number, approximate = false): string {
  const prefix = approximate ? "~" : "";
  if (meters < 1000) {
    return `${prefix}${Math.max(50, Math.round(meters))} m`;
  }
  return `${prefix}${(meters / 1000).toFixed(1)} km`;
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

export function estimateLegFromCoordinates(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  travelMode: TravelMode
): RouteLegMetric {
  const straightMeters = haversineDistanceMeters(
    origin.lat,
    origin.lng,
    destination.lat,
    destination.lng
  );
  const approxMeters = Math.max(60, Math.round(straightMeters * 1.25));
  const speedMetersPerMin =
    travelMode === "DRIVING" ? 550 : travelMode === "WALKING" ? 80 : 300;
  const estSeconds = Math.max(
    60,
    Math.round((approxMeters / speedMetersPerMin) * 60)
  );

  return {
    travelMode,
    distanceMeters: approxMeters,
    distanceText: formatDistance(approxMeters, true),
    durationSeconds: estSeconds,
    durationText: `~${formatDuration(estSeconds)}`,
    isApproximate: true,
  };
}

export async function computeLegMetric(
  origin: VerifiedPlace,
  destination: VerifiedPlace,
  travelMode: TravelMode,
  diagnostic?: MapsDiagnostic
): Promise<RouteLegMetric> {
  const apiKey = getMapsServerKey();
  const routesTravelMode = mapTravelMode(travelMode);

  if (!apiKey) {
    if (diagnostic) {
      diagnostic.keyMissing = true;
    }
    return estimateLegFromCoordinates(origin, destination, travelMode);
  }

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
      if (diagnostic) {
        diagnostic.apiBlockedOrFailed =
          res.status === 403 || res.status === 400;
        diagnostic.lastError = `Routes API (${res.status}): ${errorBody}`;
      }
      console.error(
        `[RoutesMetrics] HTTP ${res.status} (${routesTravelMode}) "${origin.displayName}" -> "${destination.displayName}": ${errorBody}`
      );
      return estimateLegFromCoordinates(origin, destination, travelMode);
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
      console.warn(
        `[RoutesMetrics] Empty ${routesTravelMode} route for "${origin.displayName}" -> "${destination.displayName}". Using fallback.`
      );
      return estimateLegFromCoordinates(origin, destination, travelMode);
    }

    const durationSeconds = parseDurationSeconds(route.duration);
    return {
      travelMode,
      distanceMeters: route.distanceMeters,
      distanceText: formatDistance(route.distanceMeters, false),
      durationSeconds,
      durationText: formatDuration(durationSeconds),
      encodedPolyline: route.polyline?.encodedPolyline,
      isApproximate: false,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (diagnostic) {
      diagnostic.apiBlockedOrFailed = true;
      diagnostic.lastError = `Routes request error: ${msg}`;
    }
    console.error(
      `[RoutesMetrics] Request error "${origin.displayName}" -> "${destination.displayName}":`,
      err
    );
    return estimateLegFromCoordinates(origin, destination, travelMode);
  }
}

export async function computeDayRouteMetrics(
  places: Array<VerifiedPlace | null>,
  travelMode: TravelMode | Array<TravelMode | undefined>,
  diagnostic?: MapsDiagnostic
): Promise<DayRouteMetrics> {
  const legsBeforeStop: Array<RouteLegMetric | undefined> = places.map(
    () => undefined
  );
  let totalDistanceMeters = 0;

  for (let i = 1; i < places.length; i++) {
    const prev = places[i - 1];
    const curr = places[i];
    if (!prev || !curr) continue;

    const legMode: TravelMode = Array.isArray(travelMode)
      ? travelMode[i] ?? "TRANSIT"
      : travelMode;

    const leg = await computeLegMetric(prev, curr, legMode, diagnostic);
    legsBeforeStop[i] = leg;
    totalDistanceMeters += leg.distanceMeters;
  }

  return { totalDistanceMeters, legsBeforeStop };
}