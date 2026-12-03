import type {
  HydratedDay,
  HydratedItinerary,
  HydratedStop,
} from "@/lib/schemas/hydrated-itinerary";
import type { TravelMode } from "@/lib/schemas/itinerary";

function formatTransportMode(mode: TravelMode | undefined): string {
  switch (mode) {
    case "WALKING":
      return "Walk";
    case "DRIVING":
      return "Drive";
    case "TRANSIT":
    default:
      return "Transit";
  }
}

export function parseLegDistanceMeters(
  leg: HydratedStop["legFromPreviousStop"] | null | undefined
): number {
  if (!leg) return 0;
  if (typeof leg.distanceMeters === "number" && leg.distanceMeters > 0) {
    return leg.distanceMeters;
  }
  if (!leg.distanceText) return 0;

  const kmMatch = /([\d.]+)\s*km/i.exec(leg.distanceText);
  if (kmMatch?.[1]) {
    const km = Number(kmMatch[1]);
    if (!Number.isNaN(km)) return Math.round(km * 1000);
  }

  const mMatch = /([\d.]+)\s*m\b/i.exec(leg.distanceText);
  if (mMatch?.[1]) {
    const meters = Number(mMatch[1]);
    if (!Number.isNaN(meters)) return Math.round(meters);
  }

  return 0;
}

export function computeDayTotalDistanceMeters(day: HydratedDay): number {
  const summedLegs = day.stops.reduce(
    (sum, stop, index) =>
      index === 0 ? sum : sum + parseLegDistanceMeters(stop.legFromPreviousStop),
    0
  );
  if (summedLegs > 0) {
    return summedLegs;
  }
  return typeof day.totalDistanceMeters === "number" && day.totalDistanceMeters > 0
    ? day.totalDistanceMeters
    : 0;
}

export function formatItineraryAsMarkdown(
  itinerary: HydratedItinerary,
  days: HydratedDay[]
): string {
  const lines: string[] = [`# ${itinerary.tripTitle}`];

  for (const day of days) {
    const totalMinutes =
      typeof day.totalDurationMinutes === "number" && day.totalDurationMinutes > 0
        ? day.totalDurationMinutes
        : day.stops.reduce((sum, s) => sum + s.durationMinutes, 0);
    const totalDistanceKm = (computeDayTotalDistanceMeters(day) / 1000).toFixed(
      1
    );

    lines.push(
      "",
      `## Day ${day.dayNumber}: ${day.theme}`,
      `Focus: ${day.neighborhoodFocus} · ${totalMinutes} min · ${totalDistanceKm} km`,
      ""
    );

    day.stops.forEach((stop, index) => {
      const leg = stop.legFromPreviousStop;
      if (index > 0 && leg) {
        const modeLabel = formatTransportMode(
          leg.travelMode ?? itinerary.travelMode
        );
        lines.push(`  > ${leg.distanceText} · ${leg.durationText} (${modeLabel})`);
      }

      const address =
        stop.place?.formattedAddress ||
        `${day.neighborhoodFocus}, ${itinerary.destination}`;

      lines.push(
        `- ${stop.suggestedStartTime} — ${stop.title}`,
        `  Address: ${address}`
      );
    });
  }

  return lines.join("\n").trim();
}