"use client";

import { useState } from "react";
import type {
  HydratedDay,
  HydratedItinerary,
  HydratedStop,
} from "@/lib/schemas/hydrated-itinerary";
import type { TravelMode } from "@/lib/schemas/itinerary";
import { formatItineraryAsMarkdown } from "@/lib/itinerary-export";
import { DayRouteMap } from "./DayRouteMap";

interface ItineraryViewProps {
  itinerary: HydratedItinerary;
  days: HydratedDay[];
  onMoveStop: (
    dayNumber: number,
    stopIndex: number,
    direction: "up" | "down"
  ) => void;
  onRemoveStop: (dayNumber: number, stopId: string) => void;
  onResetEdits: () => void;
  hasEdits: boolean;
}

function modeIcon(mode: TravelMode): string {
  switch (mode) {
    case "WALKING":
      return "🚶";
    case "DRIVING":
      return "🚗";
    case "TRANSIT":
    default:
      return "🚇";
  }
}

function buildExactMapsUrl(stop: HydratedStop): string {
  if (stop.place?.googleMapsUri) {
    return stop.place.googleMapsUri;
  }
  const query = encodeURIComponent(
    stop.title || stop.place?.formattedAddress || ""
  );
  if (stop.place?.placeId) {
    return `https://www.google.com/maps/search/?api=1&query=${query}&query_place_id=${encodeURIComponent(
      stop.place.placeId
    )}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

export function ItineraryView({
  itinerary,
  days,
  onMoveStop,
  onRemoveStop,
  onResetEdits,
  hasEdits,
}: ItineraryViewProps) {
  const [selectedDay, setSelectedDay] = useState<number | "all">("all");
  const [selectedStopId, setSelectedStopId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const activeDayFilter =
    selectedDay !== "all" && !days.some((d) => d.dayNumber === selectedDay)
      ? "all"
      : selectedDay;

  const visibleDays =
    activeDayFilter === "all"
      ? days
      : days.filter((day) => day.dayNumber === activeDayFilter);

  const mapDay =
    activeDayFilter === "all"
      ? days[0] ?? null
      : days.find((d) => d.dayNumber === activeDayFilter) ?? days[0] ?? null;

  async function copyText(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 2000);
    } catch {
      // Ignore clipboard permission errors
    }
  }

  async function handleExportMarkdown() {
    const markdown = formatItineraryAsMarkdown(itinerary, days);
    await copyText("export", markdown);
  }

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
      <section className="min-w-0 space-y-5">
        <div className="rounded-2xl border border-white/10 bg-[#13171E] p-6">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="max-w-2xl">
              <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-sky-300">
                <span className="rounded-full border border-sky-400/30 bg-sky-500/10 px-2.5 py-0.5">
                  {itinerary.destination}
                </span>
                <span className="text-[#94A3B8]">
                  {days.length} {days.length === 1 ? "Day" : "Days"} ·{" "}
                  {itinerary.travelMode.toLowerCase()} · {itinerary.pace} pace
                </span>
              </div>

              <h2 className="mt-2.5 text-2xl font-bold tracking-tight text-[#F8FAFC]">
                {itinerary.tripTitle}
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[#CBD5E1]">
                {itinerary.summary}
              </p>
            </div>

            <div className="flex items-center gap-2">
              {hasEdits && (
                <button
                  type="button"
                  onClick={onResetEdits}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition hover:bg-white/10 hover:text-[#F8FAFC]"
                >
                  Reset Edits
                </button>
              )}
              <button
                type="button"
                onClick={handleExportMarkdown}
                className="rounded-xl border border-white/10 bg-white/[0.06] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] transition hover:border-sky-400/40 hover:bg-sky-500/15 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
              >
                {copiedId === "export" ? "✓ Copied Markdown" : "Copy Itinerary"}
              </button>
            </div>
          </div>

          <div
            role="tablist"
            aria-label="Itinerary days"
            className="mt-5 flex flex-wrap gap-1.5 border-t border-white/10 pt-4"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeDayFilter === "all"}
              onClick={() => setSelectedDay("all")}
              className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
                activeDayFilter === "all"
                  ? "bg-sky-500 text-slate-950"
                  : "bg-[#0B0D10] text-[#94A3B8] hover:text-[#F8FAFC]"
              }`}
            >
              All Days ({days.length})
            </button>

            {days.map((day) => {
              const active = activeDayFilter === day.dayNumber;
              return (
                <button
                  key={day.dayNumber}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedDay(day.dayNumber)}
                  className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
                    active
                      ? "bg-sky-500 text-slate-950"
                      : "bg-[#0B0D10] text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  Day {day.dayNumber}
                </button>
              );
            })}
          </div>
        </div>

        {visibleDays.map((day) => {
          const activeMinutes = day.stops.reduce(
            (sum, stop) => sum + stop.durationMinutes,
            0
          );
          const distanceLabel =
            day.totalDistanceMeters > 0
              ? `${(day.totalDistanceMeters / 1000).toFixed(1)} km`
              : "—";

          return (
            <article
              key={day.dayNumber}
              className="rounded-2xl border border-white/10 bg-[#13171E] p-6"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-white/10 pb-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded-md bg-sky-500/15 px-2 py-0.5 text-xs font-bold uppercase tracking-wide text-sky-300">
                      Day {day.dayNumber}
                    </span>
                    <span className="text-xs font-medium text-[#94A3B8]">
                      {day.neighborhoodFocus}
                    </span>
                  </div>
                  <h3 className="mt-1.5 text-lg font-semibold text-[#F8FAFC]">
                    {day.theme}
                  </h3>
                </div>

                <div className="flex items-center gap-3 text-xs text-[#94A3B8]">
                  <span>
                    Stops:{" "}
                    <strong className="text-[#F8FAFC]">{day.stops.length}</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Active:{" "}
                    <strong className="text-[#F8FAFC]">{activeMinutes} min</strong>
                  </span>
                  <span>·</span>
                  <span>
                    Distance:{" "}
                    <strong className="text-[#F8FAFC]">{distanceLabel}</strong>
                  </span>
                </div>
              </div>

              {day.stops.length === 0 ? (
                <p className="mt-4 rounded-xl border border-dashed border-white/10 bg-[#0B0D10] p-4 text-center text-sm text-[#94A3B8]">
                  All stops removed for Day {day.dayNumber}. Click{" "}
                  <button
                    type="button"
                    onClick={onResetEdits}
                    className="font-medium text-sky-300 underline hover:text-sky-200"
                  >
                    Reset Edits
                  </button>{" "}
                  to restore them.
                </p>
              ) : (
                <div className="mt-4 space-y-2.5">
                  {day.stops.map((stop, index) => {
                    const isSelected = selectedStopId === stop.id;
                    const mapsUrl = buildExactMapsUrl(stop);
                    const leg = stop.legFromPreviousStop;

                    return (
                      <div key={stop.id} className="space-y-2.5">
                        {index > 0 && leg && (
                          <div className="flex items-center justify-center py-0.5">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-200">
                              <span aria-hidden="true">
                                {modeIcon(leg.travelMode ?? itinerary.travelMode)}
                              </span>
                              <span>{leg.distanceText}</span>
                              <span>·</span>
                              <span>{leg.durationText}</span>
                            </span>
                          </div>
                        )}

                        <div
                          onClick={() => setSelectedStopId(stop.id)}
                          className={`cursor-pointer rounded-xl border p-4 transition ${
                            isSelected
                              ? "border-sky-400 bg-[#1F2736] ring-1 ring-sky-400/50"
                              : "border-white/10 bg-[#1A202B] hover:border-white/20"
                          }`}
                        >
                          <div className="flex flex-wrap items-start justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-slate-950">
                                {index + 1}
                              </span>
                              <span className="rounded-lg bg-[#0B0D10] px-2.5 py-1 font-mono text-xs font-semibold text-sky-300">
                                {stop.suggestedStartTime}
                              </span>
                              <h4 className="text-base font-semibold text-[#F8FAFC]">
                                {stop.title}
                              </h4>
                              <span className="rounded-md bg-white/[0.06] px-2 py-0.5 text-xs font-medium text-[#CBD5E1]">
                                {stop.durationMinutes} min
                              </span>
                            </div>

                            <div className="flex items-center gap-2">
                              {stop.isVerifiedPlace ? (
                                <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
                                  ✓ Verified
                                  {typeof stop.place?.rating === "number"
                                    ? ` · ★ ${stop.place.rating.toFixed(1)}`
                                    : ""}
                                </span>
                              ) : (
                                <span className="rounded-full border border-white/10 bg-white/[0.05] px-2.5 py-0.5 text-xs font-medium text-[#94A3B8]">
                                  AI Suggestion
                                </span>
                              )}
                            </div>
                          </div>

                          <p className="mt-2 text-sm leading-relaxed text-[#CBD5E1]">
                            {stop.rationale}
                          </p>

                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs"
                          >
                            <div className="min-w-0 flex-1 text-[#94A3B8]">
                              {stop.place?.formattedAddress ? (
                                <span className="block truncate">
                                  {stop.place.formattedAddress}
                                </span>
                              ) : (
                                <span className="capitalize">
                                  {stop.category} · {stop.timeSlot}
                                </span>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5">
                              {stop.place?.formattedAddress && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    copyText(
                                      stop.id,
                                      stop.place!.formattedAddress
                                    )
                                  }
                                  className="rounded-lg border border-white/10 bg-[#0B0D10] px-2.5 py-1 font-medium text-[#CBD5E1] transition hover:border-white/25 hover:text-[#F8FAFC]"
                                >
                                  {copiedId === stop.id
                                    ? "Copied"
                                    : "Copy Address"}
                                </button>
                              )}

                              <a
                                href={mapsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="rounded-lg border border-white/10 bg-[#0B0D10] px-2.5 py-1 font-medium text-sky-300 transition hover:border-sky-400/40 hover:bg-sky-500/10"
                              >
                                Open in Maps ↗
                              </a>

                              <button
                                type="button"
                                disabled={index === 0}
                                onClick={() =>
                                  onMoveStop(day.dayNumber, index, "up")
                                }
                                aria-label={`Move ${stop.title} up`}
                                title="Move up"
                                className="rounded-lg border border-white/10 bg-[#0B0D10] px-2 py-1 font-medium text-[#CBD5E1] transition hover:border-white/25 hover:text-[#F8FAFC] disabled:opacity-30"
                              >
                                ↑
                              </button>

                              <button
                                type="button"
                                disabled={index === day.stops.length - 1}
                                onClick={() =>
                                  onMoveStop(day.dayNumber, index, "down")
                                }
                                aria-label={`Move ${stop.title} down`}
                                title="Move down"
                                className="rounded-lg border border-white/10 bg-[#0B0D10] px-2 py-1 font-medium text-[#CBD5E1] transition hover:border-white/25 hover:text-[#F8FAFC] disabled:opacity-30"
                              >
                                ↓
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  onRemoveStop(day.dayNumber, stop.id)
                                }
                                aria-label={`Remove ${stop.title}`}
                                title="Remove stop"
                                className="rounded-lg border border-white/10 bg-[#0B0D10] px-2 py-1 font-medium text-[#94A3B8] transition hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-300"
                              >
                                Remove
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          );
        })}
      </section>

      {mapDay && (
        <div className="xl:sticky xl:top-6">
          <DayRouteMap
            dayNumber={mapDay.dayNumber}
            stops={mapDay.stops}
            selectedStopId={selectedStopId}
            onSelectStop={(id) => setSelectedStopId(id)}
          />
        </div>
      )}
    </div>
  );
}