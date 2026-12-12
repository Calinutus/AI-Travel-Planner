import { NextResponse } from "next/server";
import { z } from "zod";
import { getEnv } from "@/lib/env";
import { computeLegMetric } from "@/lib/maps/routes-metrics";

const PointSchema = z.object({
  placeId: z.string().optional(),
  displayName: z.string().optional(),
  formattedAddress: z.string().optional(),
  lat: z.number(),
  lng: z.number(),
});

const SingleLegSchema = z.object({
  origin: PointSchema,
  destination: PointSchema,
  travelMode: z.string().min(1),
});

const BatchStopSchema = z.object({
  placeId: z.string(),
  displayName: z.string(),
  formattedAddress: z.string().default(""),
  lat: z.number(),
  lng: z.number(),
  rating: z.number().optional(),
  userRatingCount: z.number().optional(),
  googleMapsUri: z.string().optional(),
});

const BatchRouteSchema = z.object({
  travelMode: z.enum(["WALKING", "DRIVING", "TRANSIT"]),
  stops: z.array(BatchStopSchema),
});

type AppTravelMode = "WALKING" | "TRANSIT" | "DRIVING";
type GoogleRouteMode = "WALK" | "TRANSIT" | "DRIVE";

function normalizeModes(rawMode: string): {
  appMode: AppTravelMode;
  googleMode: GoogleRouteMode;
} {
  const upper = rawMode.trim().toUpperCase();
  if (upper === "WALK" || upper === "WALKING") {
    return { appMode: "WALKING", googleMode: "WALK" };
  }
  if (upper === "DRIVE" || upper === "DRIVING") {
    return { appMode: "DRIVING", googleMode: "DRIVE" };
  }
  return { appMode: "TRANSIT", googleMode: "TRANSIT" };
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number }
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinA =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) *
      Math.cos(lat2) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const straight = 2 * R * Math.atan2(Math.sqrt(sinA), Math.sqrt(1 - sinA));
  return Math.max(60, Math.round(straight * 1.25));
}

function buildFallbackLeg(
  origin: { lat: number; lng: number },
  destination: { lat: number; lng: number },
  appMode: AppTravelMode
) {
  const distanceMeters = haversineMeters(origin, destination);
  const metersPerMinute =
    appMode === "DRIVING" ? 550 : appMode === "WALKING" ? 80 : 300;
  const durationSeconds = Math.max(
    60,
    Math.round((distanceMeters / metersPerMinute) * 60)
  );
  const mins = Math.max(1, Math.round(durationSeconds / 60));

  return {
    travelMode: appMode,
    distanceMeters,
    distanceText:
      distanceMeters < 1000
        ? `~${distanceMeters} m`
        : `~${(distanceMeters / 1000).toFixed(1)} km`,
    durationSeconds,
    durationText: `~${mins} min`,
  };
}

async function resolveSingleLeg(
  origin: z.infer<typeof PointSchema>,
  destination: z.infer<typeof PointSchema>,
  rawMode: string
) {
  const { appMode, googleMode } = normalizeModes(rawMode);
  const fallback = buildFallbackLeg(origin, destination, appMode);
  const apiKey = getEnv().GOOGLE_MAPS_API_KEY;

  if (!apiKey) {
    return fallback;
  }

  try {
    const response = await fetch(
      "https://routes.googleapis.com/directions/v2:computeRoutes",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Goog-Api-Key": apiKey,
          "X-Goog-FieldMask": "routes.distanceMeters,routes.duration",
        },
        body: JSON.stringify({
          origin: origin.placeId
            ? { placeId: origin.placeId }
            : { location: { latLng: { latitude: origin.lat, longitude: origin.lng } } },
          destination: destination.placeId
            ? { placeId: destination.placeId }
            : {
                location: {
                  latLng: { latitude: destination.lat, longitude: destination.lng },
                },
              },
          travelMode: googleMode,
        }),
      }
    );

    if (!response.ok) return fallback;

    const data = (await response.json()) as {
      routes?: Array<{ distanceMeters?: number; duration?: string }>;
    };
    const route = data.routes?.[0];
    if (!route || typeof route.distanceMeters !== "number") {
      return fallback;
    }

    const parsedDuration = route.duration
      ? Math.round(Number(route.duration.replace(/s$/i, "")))
      : NaN;
    const durationSeconds =
      Number.isFinite(parsedDuration) && parsedDuration > 0
        ? Math.max(60, parsedDuration)
        : fallback.durationSeconds;

    const distanceMeters = Math.max(1, Math.round(route.distanceMeters));
    const mins = Math.max(1, Math.round(durationSeconds / 60));

    return {
      travelMode: appMode,
      distanceMeters,
      distanceText:
        distanceMeters < 1000
          ? `${distanceMeters} m`
          : `${(distanceMeters / 1000).toFixed(1)} km`,
      durationSeconds,
      durationText: `${mins} min`,
    };
  } catch {
    return fallback;
  }
}

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();

    // 1. Single-leg request: { origin, destination, travelMode }
    const singleParsed = SingleLegSchema.safeParse(body);
    if (singleParsed.success) {
      const { origin, destination, travelMode } = singleParsed.data;
      const leg = await resolveSingleLeg(origin, destination, travelMode);
      return NextResponse.json({ ...leg, leg }, { status: 200 });
    }

    // 2. Batch multi-stop request (used when reordering/removing stops): { travelMode, stops }
    const batchParsed = BatchRouteSchema.safeParse(body);
    if (batchParsed.success) {
      const { travelMode, stops } = batchParsed.data;
      if (stops.length < 2) {
        return NextResponse.json(
          { totalDistanceMeters: 0, legsBeforeStop: stops.map(() => null) },
          { status: 200 }
        );
      }

      const legResults = await Promise.all(
        stops.slice(1).map((curr, idx) => {
          const prev = stops[idx]!;
          return computeLegMetric(
            {
              id: prev.placeId,
              displayName: prev.displayName,
              formattedAddress: prev.formattedAddress,
              lat: prev.lat,
              lng: prev.lng,
              rating: prev.rating ?? 4.0,
            },
            {
              id: curr.placeId,
              displayName: curr.displayName,
              formattedAddress: curr.formattedAddress,
              lat: curr.lat,
              lng: curr.lng,
              rating: curr.rating ?? 4.0,
            },
            travelMode
          );
        })
      );

      const legsBeforeStop = [null, ...legResults];
      const totalDistanceMeters = legResults.reduce(
        (sum, leg) => sum + leg.distanceMeters,
        0
      );

      return NextResponse.json(
        { totalDistanceMeters, legsBeforeStop },
        { status: 200 }
      );
    }

    return NextResponse.json(
      { error: "Invalid route request payload" },
      { status: 400 }
    );
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to compute route";
    console.error("[POST /api/routes]", message, err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
