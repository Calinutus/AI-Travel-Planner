import { NextResponse } from "next/server";
import { z } from "zod";
import { computeLegMetric } from "@/lib/maps/routes-metrics";

const CoordSchema = z.object({
  placeId: z.string().optional(),
  displayName: z.string().optional(),
  formattedAddress: z.string().optional(),
  lat: z.number(),
  lng: z.number(),
});

const LegRequestSchema = z.object({
  origin: CoordSchema,
  destination: CoordSchema,
  travelMode: z.enum(["WALKING", "DRIVING", "TRANSIT"]),
});

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = LegRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Invalid leg request payload" },
        { status: 400 }
      );
    }

    const { origin, destination, travelMode } = parsed.data;
    const leg = await computeLegMetric(
      {
        id: origin.placeId ?? "origin",
        displayName: origin.displayName ?? "Origin",
        formattedAddress: origin.formattedAddress ?? "",
        lat: origin.lat,
        lng: origin.lng,
        rating: 4.0,
      },
      {
        id: destination.placeId ?? "destination",
        displayName: destination.displayName ?? "Destination",
        formattedAddress: destination.formattedAddress ?? "",
        lat: destination.lat,
        lng: destination.lng,
        rating: 4.0,
      },
      travelMode
    );

    return NextResponse.json({ leg }, { status: 200 });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Failed to compute leg metric";
    console.error("[POST /api/routes/leg]", message, err);
    return NextResponse.json({ error: message }, { status: 500 });
  }
}