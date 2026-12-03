import type { HydratedDay, HydratedItinerary } from "@/lib/schemas/hydrated-itinerary";

export function formatItineraryAsMarkdown(
  itinerary: HydratedItinerary,
  days: HydratedDay[]
): string {
  const lines: string[] = [
    `# ${itinerary.tripTitle}`,
    "",
    itinerary.summary,
    "",
  ];

  for (const day of days) {
    const activeMinutes = day.stops.reduce((sum, s) => sum + s.durationMinutes, 0);
    const distanceLabel =
      day.totalDistanceMeters > 0
        ? ` · ${(day.totalDistanceMeters / 1000).toFixed(1)} km`
        : "";

    lines.push(
      `## Day ${day.dayNumber}: ${day.theme}`,
      `*Focus: ${day.neighborhoodFocus} · ${activeMinutes} min${distanceLabel}*`,
      ""
    );

    for (const stop of day.stops) {
      if (stop.legFromPreviousStop) {
        lines.push(
          `> Travel: ${stop.legFromPreviousStop.durationText} (${stop.legFromPreviousStop.distanceText})`
        );
      }

      const status = stop.isVerifiedPlace ? "Verified" : "AI Suggestion";
      lines.push(
        `- **${stop.suggestedStartTime} — ${stop.title}** (${stop.durationMinutes} min · ${status})`
      );
      lines.push(`  ${stop.rationale}`);

      if (stop.place?.formattedAddress) {
        lines.push(`  Address: ${stop.place.formattedAddress}`);
      }
    }

    lines.push("");
  }

  return lines.join("\n").trim();
}