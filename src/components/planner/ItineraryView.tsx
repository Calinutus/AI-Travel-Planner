"use client";

import { useState } from "react";
import {
  DndContext,
  PointerSensor,
  KeyboardSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type {
  HydratedDay,
  HydratedItinerary,
  HydratedStop,
} from "@/lib/schemas/hydrated-itinerary";
import type { TravelMode } from "@/lib/schemas/itinerary";
import {
  computeDayTotalDistanceMeters,
  formatItineraryAsMarkdown,
} from "@/lib/itinerary-export";

interface ItineraryViewProps {
  itinerary: HydratedItinerary;
  days: HydratedDay[];
  loadingLegKey: string | null;
  loadingDayNumber?: number | null;
  onReorderStop: (
    dayNumber: number,
    sourceIndex: number,
    targetIndex: number
  ) => void;
  onRemoveStop: (dayNumber: number, stopId: string) => void;
  onChangeLegMode: (
    dayNumber: number,
    stopIndex: number,
    mode: TravelMode
  ) => void;
  onChangeDayMode: (dayNumber: number, mode: TravelMode) => void;
  onResetEdits: () => void;
  hasEdits: boolean;
}

const LEG_MODES: Array<{ mode: TravelMode; icon: string; label: string }> = [
  { mode: "WALKING", icon: "🚶", label: "Walk" },
  { mode: "TRANSIT", icon: "🚌", label: "Transit" },
  { mode: "DRIVING", icon: "🚗", label: "Drive" },
];

function getUniformDayMode(
  day: HydratedDay,
  defaultMode: TravelMode
): TravelMode | null {
  if (day.stops.length < 2) return null;
  const modes = day.stops
    .slice(1)
    .map((stop) => stop.legFromPreviousStop?.travelMode ?? defaultMode);
  const first = modes[0];
  if (!first) return null;
  return modes.every((m) => m === first) ? first : null;
}

function buildExactMapsUrl(stop: HydratedStop, destination: string): string {
  if (stop.place?.googleMapsUri) {
    return stop.place.googleMapsUri;
  }
  const query = encodeURIComponent(`${stop.title} ${destination}`);
  if (stop.place?.placeId) {
    return `https://www.google.com/maps/search/?api=1&query=${query}&query_place_id=${encodeURIComponent(
      stop.place.placeId
    )}`;
  }
  return `https://www.google.com/maps/search/?api=1&query=${query}`;
}

interface SortableStopRowProps {
  dayNumber: number;
  stop: HydratedStop;
  index: number;
  isLast: boolean;
  defaultMode: TravelMode;
  destination: string;
  copiedId: string | null;
  isLegLoading: boolean;
  onCopy: (id: string, text: string) => void;
  onRemoveStop: (dayNumber: number, stopId: string) => void;
  onChangeLegMode: (
    dayNumber: number,
    stopIndex: number,
    mode: TravelMode
  ) => void;
}

function SortableStopRow({
  dayNumber,
  stop,
  index,
  isLast,
  defaultMode,
  destination,
  copiedId,
  isLegLoading,
  onCopy,
  onRemoveStop,
  onChangeLegMode,
}: SortableStopRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: stop.id });

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const mapsUrl = buildExactMapsUrl(stop, destination);
  const leg = stop.legFromPreviousStop;
  const activeLegMode: TravelMode = leg?.travelMode ?? defaultMode;

  return (
    <div ref={setNodeRef} style={style} className="relative">
      {index > 0 && (
        <div className="relative flex flex-wrap items-center gap-2 py-2 pl-8">
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-[23px] border-l border-dashed border-sky-500/20"
          />

          <div className="inline-flex items-center gap-1.5 rounded-full border border-sky-400/25 bg-sky-500/10 px-3 py-1 text-xs font-medium text-sky-200">
            {isLegLoading ? (
              <span className="inline-block h-3 w-3 animate-spin rounded-full border-2 border-sky-300 border-t-transparent" />
            ) : (
              <>
                <span>{leg?.distanceText ?? "~0.5 km"}</span>
                <span>·</span>
                <span>{leg?.durationText ?? "~5 min"}</span>
              </>
            )}
          </div>

          <div
            role="group"
            aria-label={`Transport mode for leg ${index} to ${index + 1}`}
            className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#070B10] p-0.5 text-xs"
          >
            {LEG_MODES.map((m) => {
              const selected = activeLegMode === m.mode;
              return (
                <button
                  key={m.mode}
                  type="button"
                  disabled={isLegLoading}
                  onClick={() => onChangeLegMode(dayNumber, index, m.mode)}
                  title={`${m.label} mode`}
                  className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                    selected
                      ? "bg-sky-500 font-semibold text-slate-950"
                      : "text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  <span aria-hidden="true">{m.icon}</span>
                  <span>{m.label}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div
        className={`relative rounded-xl border p-4 transition-colors ${
          isDragging
            ? "z-20 border-sky-400 bg-[#192230] shadow-lg shadow-black/50 ring-2 ring-sky-400/40"
            : "border-white/[0.08] bg-[#131A24] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)] hover:border-sky-400/30"
        }`}
      >
        {index > 0 && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-[23px] h-4 border-l border-dashed border-sky-500/20"
          />
        )}
        {!isLast && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute top-10 bottom-0 left-[23px] border-l border-dashed border-sky-500/20"
          />
        )}

        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="relative z-10 inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sky-500 text-xs font-bold text-slate-950 ring-4 ring-[#131A24]">
              {index + 1}
            </span>

            <button
              type="button"
              {...attributes}
              {...listeners}
              title="Drag to reorder stop"
              aria-label={`Drag to reorder ${stop.title}`}
              className="cursor-grab touch-none select-none rounded px-1 py-0.5 text-sm text-[#94A3B8] transition-colors hover:bg-white/[0.06] hover:text-[#F8FAFC] active:cursor-grabbing"
            >
              ⋮⋮
            </button>

            <span className="rounded-lg border border-white/[0.06] bg-[#070B10] px-2.5 py-1 font-mono text-xs font-semibold text-sky-300">
              {stop.suggestedStartTime}
            </span>

            <h4 className="text-base font-semibold text-[#F8FAFC]">
              {stop.title}
            </h4>

            <span className="rounded-md bg-white/[0.06] px-2.5 py-0.5 text-xs font-medium text-[#CBD5E1]">
              {stop.durationMinutes} min
            </span>
          </div>

          {stop.isVerifiedPlace && (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-2.5 py-0.5 text-xs font-medium text-emerald-300">
              ✓ Verified
              {typeof stop.place?.rating === "number"
                ? ` · ★ ${stop.place.rating.toFixed(1)}`
                : ""}
            </span>
          )}
        </div>

        <p className="mt-2 pl-8 text-sm leading-relaxed text-[#CBD5E1]">
          {stop.rationale}
        </p>

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5 pl-8 text-xs">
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
                onClick={() => onCopy(stop.id, stop.place!.formattedAddress)}
                className="rounded-lg border border-white/[0.08] bg-[#070B10] px-2.5 py-1 font-medium text-[#CBD5E1] transition-colors hover:border-white/25 hover:text-[#F8FAFC]"
              >
                {copiedId === stop.id ? "Copied" : "Copy Address"}
              </button>
            )}

            <a
              href={mapsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="rounded-lg border border-white/[0.08] bg-[#070B10] px-2.5 py-1 font-medium text-sky-300 transition-colors hover:border-sky-400/40 hover:bg-sky-500/10"
            >
              Open in Maps ↗
            </a>

            <button
              type="button"
              onClick={() => onRemoveStop(dayNumber, stop.id)}
              aria-label={`Remove ${stop.title}`}
              title="Remove stop"
              className="rounded-lg border border-white/[0.08] bg-[#070B10] px-2.5 py-1 font-medium text-[#94A3B8] transition-colors hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-300"
            >
              Remove
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function ItineraryView({
  itinerary,
  days,
  loadingLegKey,
  loadingDayNumber = null,
  onReorderStop,
  onRemoveStop,
  onChangeLegMode,
  onChangeDayMode,
  onResetEdits,
  hasEdits,
}: ItineraryViewProps) {
  const [selectedDay, setSelectedDay] = useState<number | "all">("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const activeDayFilter =
    selectedDay !== "all" && !days.some((d) => d.dayNumber === selectedDay)
      ? "all"
      : selectedDay;

  const visibleDays =
    activeDayFilter === "all"
      ? days
      : days.filter((day) => day.dayNumber === activeDayFilter);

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
    <section className="min-w-0 space-y-5">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0E131B] p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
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
                className="rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-2 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-white/20 hover:text-[#F8FAFC]"
              >
                Reset Edits
              </button>
            )}
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="rounded-xl border border-white/[0.08] bg-[#131A24] px-3.5 py-2 text-xs font-semibold text-[#F8FAFC] transition-colors hover:border-sky-400/40 hover:bg-sky-500/15 focus:outline-none focus:ring-2 focus:ring-sky-400/50"
            >
              {copiedId === "export" ? "✓ Copied Itinerary" : "Copy Itinerary"}
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Itinerary days"
          className="mt-5 flex flex-wrap gap-1.5 border-t border-white/[0.08] pt-4"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeDayFilter === "all"}
            onClick={() => setSelectedDay("all")}
            className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
              activeDayFilter === "all"
                ? "bg-sky-500 text-slate-950"
                : "bg-[#070B10] text-[#94A3B8] hover:text-[#F8FAFC]"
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
                className={`rounded-xl px-3.5 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
                  active
                    ? "bg-sky-500 text-slate-950"
                    : "bg-[#070B10] text-[#94A3B8] hover:text-[#F8FAFC]"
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
        const totalMeters = computeDayTotalDistanceMeters(day);
        const distanceLabel =
          totalMeters > 0 ? `${(totalMeters / 1000).toFixed(1)} km` : "0.0 km";

        const uniformDayMode = getUniformDayMode(day, itinerary.travelMode);
        const isDayBusy = loadingDayNumber === day.dayNumber;

        function handleDragEnd(event: DragEndEvent) {
          const { active, over } = event;
          if (!over || active.id === over.id) return;
          const oldIndex = day.stops.findIndex((s) => s.id === active.id);
          const newIndex = day.stops.findIndex((s) => s.id === over.id);
          if (oldIndex !== -1 && newIndex !== -1 && oldIndex !== newIndex) {
            onReorderStop(day.dayNumber, oldIndex, newIndex);
          }
        }

        return (
          <article
            key={day.dayNumber}
            className="rounded-2xl border border-white/[0.08] bg-[#0E131B] p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-white/[0.08] pb-4">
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

              <div className="flex flex-wrap items-center gap-3 text-xs text-[#94A3B8]">
                {day.stops.length >= 2 && (
                  <div
                    role="group"
                    aria-label={`Set transport mode for all legs in Day ${day.dayNumber}`}
                    className="inline-flex items-center rounded-full border border-white/[0.08] bg-[#070B10] p-0.5 text-xs"
                  >
                    {LEG_MODES.map((m) => {
                      const active = uniformDayMode === m.mode;
                      return (
                        <button
                          key={m.mode}
                          type="button"
                          disabled={isDayBusy}
                          onClick={() => onChangeDayMode(day.dayNumber, m.mode)}
                          title={`Set all Day ${day.dayNumber} legs to ${m.label}`}
                          className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors disabled:opacity-50 ${
                            active
                              ? "bg-sky-500 font-semibold text-slate-950"
                              : "text-[#94A3B8] hover:text-[#F8FAFC]"
                          }`}
                        >
                          <span aria-hidden="true">{m.icon}</span>
                          <span>{m.label}</span>
                        </button>
                      );
                    })}
                    {isDayBusy && (
                      <span
                        aria-hidden="true"
                        className="mx-1.5 inline-block h-3 w-3 animate-spin rounded-full border-2 border-sky-300 border-t-transparent"
                      />
                    )}
                  </div>
                )}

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
              <p className="mt-4 rounded-xl border border-dashed border-white/[0.08] bg-[#070B10] p-4 text-center text-sm text-[#94A3B8]">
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
              <DndContext
                sensors={sensors}
                collisionDetection={closestCenter}
                onDragEnd={handleDragEnd}
              >
                <SortableContext
                  items={day.stops.map((s) => s.id)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="mt-4">
                    {day.stops.map((stop, index) => {
                      const legKey = `${day.dayNumber}-${index}`;
                      const isLegLoading =
                        isDayBusy || loadingLegKey === legKey;

                      return (
                        <SortableStopRow
                          key={stop.id}
                          dayNumber={day.dayNumber}
                          stop={stop}
                          index={index}
                          isLast={index === day.stops.length - 1}
                          defaultMode={itinerary.travelMode}
                          destination={itinerary.destination}
                          copiedId={copiedId}
                          isLegLoading={isLegLoading}
                          onCopy={copyText}
                          onRemoveStop={onRemoveStop}
                          onChangeLegMode={onChangeLegMode}
                        />
                      );
                    })}
                  </div>
                </SortableContext>
              </DndContext>
            )}
          </article>
        );
      })}
    </section>
  );
}
