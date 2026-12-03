import { NextResponse } from "next/server";
import { z } from "zod";
import { computeDayRouteMetrics } from "@/lib/maps/routes-metrics";
import type { VerifiedPlace } from "@/lib/maps/places-verify";

const RouteRefreshSchema = z.object({
  travelMode: z.enum(["WALKING", "DRIVING", "TRANSIT"]),
  stops: z.array(
    z.object({
      placeId: z.string().min(1),
      displayName: z.string().min(1),
      formattedAddress: z.string().min(1),
      lat: z.number(),
      lng: z.number(),
      businessStatus: z.string().optional(),
      rating: z.number().optional(),
      userRatingCount: z.number().optional(),
      googleMapsUri: z.string().optional(),
    })
  ),
});

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = RouteRefreshSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid route refresh payload" },
        { status: 400 }
      );
    }

    const places: VerifiedPlace[] = parsed.data.stops.map((s) => ({
      id: s.placeId,
      displayName: s.displayName,
      formattedAddress: s.formattedAddress,
      lat: s.lat,
      lng: s.lng,
      businessStatus: s.businessStatus ?? "OPERATIONAL",
      rating: s.rating,
      userRatingCount: s.userRatingCount,
      googleMapsUri: s.googleMapsUri,
    }));

    const metrics = await computeDayRouteMetrics(places, parsed.data.travelMode);
    return NextResponse.json(metrics, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to compute route metrics";
    console.error("[POST /api/routes]", message, err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}