import type {
  HydratedDay,
  HydratedItinerary,
} from "@/lib/schemas/hydrated-itinerary";

export function computeDayTotalDistanceMeters(day: HydratedDay): number {
  const legSum = day.stops.reduce(
    (sum, stop, idx) =>
      idx === 0 ? sum : sum + (stop.legFromPreviousStop?.distanceMeters ?? 0),
    0
  );
  return legSum > 0 ? legSum : day.totalDistanceMeters;
}

export function computeDayTotalDistanceKm(day: HydratedDay): number {
  return Number((computeDayTotalDistanceMeters(day) / 1000).toFixed(1));
}

export function formatItineraryAsMarkdown(
  itinerary: HydratedItinerary,
  days: HydratedDay[]
): string {
  const lines: string[] = [
    `# ${itinerary.tripTitle}`,
    "",
    `**Destination:** ${itinerary.destination} | **Days:** ${days.length} | **Mode:** ${itinerary.travelMode} | **Pace:** ${itinerary.pace}`,
    "",
    itinerary.summary,
    "",
  ];

  for (const day of days) {
    const activeMinutes = day.stops.reduce(
      (sum, s) => sum + s.durationMinutes,
      0
    );
    const distanceKm = computeDayTotalDistanceKm(day);
    const windowLabel = day.resolvedWindow
      ? ` (${day.resolvedWindow.startTime}–${day.resolvedWindow.endTime})`
      : "";

    lines.push(
      `## Day ${day.dayNumber}: ${day.theme}${windowLabel}`,
      `Stops: ${day.stops.length} · Active: ${activeMinutes} min · Distance: ${distanceKm.toFixed(1)} km`,
      ""
    );

    day.stops.forEach((stop, index) => {
      if (index > 0 && stop.legFromPreviousStop) {
        lines.push(
          `- *Transit (${stop.legFromPreviousStop.travelMode.toLowerCase()}):* ${stop.legFromPreviousStop.distanceText} · ${stop.legFromPreviousStop.durationText}`
        );
      }
      lines.push(
        `- **${index + 1}. ${stop.suggestedStartTime} — ${stop.title}** (${stop.durationMinutes} min): ${stop.rationale}`
      );
      if (stop.place?.formattedAddress) {
        lines.push(`  - Address: ${stop.place.formattedAddress}`);
      }
    });

    lines.push("");
  }

  return lines.join("\n").trim();
}
