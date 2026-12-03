import { NextResponse } from "next/server";
import { generateDraftItinerary } from "@/lib/ai/generate-draft";
import { hydrateItinerary } from "@/lib/maps/hydrate-itinerary";
import { TripRequestSchema } from "@/lib/schemas/itinerary";

export async function POST(request: Request) {
    let rawBody: unknown;
    try{
        rawBody = await request.json();
    } catch (error) {
        return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    const parsedRequest = TripRequestSchema.safeParse(rawBody);
  if (!parsedRequest.success) {
    return NextResponse.json(
      {
        error: "Invalid trip request",
        details: parsedRequest.error.flatten(),
      },
      { status: 400 }
    );
  }

  const tripRequest = parsedRequest.data;

  try {
    const draft = await generateDraftItinerary(tripRequest);
    const hydrated = await hydrateItinerary({
      draft,
      destination: tripRequest.destination,
      travelMode: tripRequest.travelMode,
      budget: tripRequest.budget,
      pace: tripRequest.pace,
    });
    return NextResponse.json({ itinerary: hydrated }, { status: 200 });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Failed to generate itinerary";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}