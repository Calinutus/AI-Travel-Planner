import { NextResponse } from "next/server";
import { buildGroundedItinerary } from "@/lib/ai/plan-pipeline";
import { parseSpecialNotes } from "@/lib/ai/generate-draft";
import { TripRequestSchema } from "@/lib/schemas/itinerary";

export async function POST(request: Request) {
  try {
    const body: unknown = await request.json();
    const parsed = TripRequestSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: "Invalid trip request.",
          details: parsed.error.flatten(),
        },
        { status: 400 }
      );
    }

    const parsedNotes = parseSpecialNotes(
      parsed.data.notes,
      parsed.data.destination
    );
    const itinerary = await buildGroundedItinerary(parsed.data);

     const summary = itinerary.days.map((d) => {
      const win = d.resolvedWindow;
      const windowLabel = win
        ? `${win.startTime}-${win.endTime} (${win.availableMinutes}m)`
        : "default";
      return {
        day: d.dayNumber,
        window: windowLabel,
        stops: d.stops.length,
        totalMin: d.totalDurationMinutes,
      };
    });


    console.info("[POST /api/plan] itinerary summary:", {
      destination: itinerary.destination,
      pace: itinerary.pace,
      specialNotes: parsedNotes.raw || null,
      noteQueries: parsedNotes.searchQueries.map((q) => q.query),
      stages: itinerary.stageDiagnostics ?? [],
      days: summary,
    });

    return NextResponse.json({ itinerary }, { status: 200 });
  } catch (err) {
    console.error("[POST /api/plan] failed:", err);
    return NextResponse.json(
      {
        error:
          err instanceof Error ? err.message : "Failed to generate itinerary.",
      },
      { status: 500 }
    );
  }
}
