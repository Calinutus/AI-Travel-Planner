"use client";

import { useEffect, useState } from "react";
import type {
  HydratedDay,
  HydratedItinerary,
  HydratedStop,
} from "@/lib/schemas/hydrated-itinerary";
import type { TravelMode } from "@/lib/schemas/itinerary";
import {
  TripConfigurator,
  type TripFormValues,
} from "@/components/planner/TripConfigurator";
import { ItineraryView } from "@/components/planner/ItineraryView";

const INITIAL_VALUES: TripFormValues = {
  destination: "Paris",
  days: 3,
  travelMode: "TRANSIT",
  budget: "moderate",
  pace: "balanced",
  interests: ["Food", "Culture", "Architecture"],
  notes: "",
};

function parseTimeToMinutes(hhmm: string): number | null {
  const match = /^(\d{1,2}):(\d{2})$/.exec(hhmm.trim());
  if (!match?.[1] || !match?.[2]) return null;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (
    Number.isNaN(h) ||
    Number.isNaN(m) ||
    h < 0 ||
    h > 23 ||
    m < 0 ||
    m > 59
  ) {
    return null;
  }
  return h * 60 + m;
}

function formatMinutesToTime(totalMinutes: number): string {
  const wrapped = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const h = Math.floor(wrapped / 60);
  const m = wrapped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function estimateLocalLeg(
  prev: HydratedStop,
  curr: HydratedStop,
  mode: TravelMode
): NonNullable<HydratedStop["legFromPreviousStop"]> {
  const a = prev.place?.location;
  const b = curr.place?.location;
  let meters = 500;
  if (a && b) {
    const toRad = (deg: number) => (deg * Math.PI) / 180;
    const R = 6371000;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const sinA =
      Math.sin(dLat / 2) * Math.sin(dLat / 2) +
      Math.cos(toRad(a.lat)) *
        Math.cos(toRad(b.lat)) *
        Math.sin(dLng / 2) *
        Math.sin(dLng / 2);
    const straight = 2 * R * Math.atan2(Math.sqrt(sinA), Math.sqrt(1 - sinA));
    meters = Math.max(60, Math.round(straight * 1.25));
  }

  const speedPerMin =
    mode === "DRIVING" ? 550 : mode === "WALKING" ? 80 : 300;
  const durationSeconds = Math.max(60, Math.round((meters / speedPerMin) * 60));
  const mins = Math.max(1, Math.round(durationSeconds / 60));

  return {
    travelMode: mode,
    distanceMeters: meters,
    distanceText:
      meters < 1000 ? `~${meters} m` : `~${(meters / 1000).toFixed(1)} km`,
    durationSeconds,
    durationText: `~${mins} min`,
  };
}

function ensureLegsAndSequentialTimes(
  stops: HydratedStop[],
  fallbackMode: TravelMode,
  anchorStartTime = "09:30"
): HydratedStop[] {
  if (stops.length === 0) return [];
  const baseMinutes = parseTimeToMinutes(anchorStartTime) ?? 570;
  let cursor = baseMinutes;

  return stops.map((stop, idx) => {
    if (idx === 0) {
      const startStr = formatMinutesToTime(cursor);
      cursor += stop.durationMinutes;
      return {
        ...stop,
        suggestedStartTime: startStr,
        legFromPreviousStop: null,
      };
    }

    const prev = stops[idx - 1];
    const mode = stop.legFromPreviousStop?.travelMode ?? fallbackMode;
    const leg =
      stop.legFromPreviousStop ??
      (prev ? estimateLocalLeg(prev, stop, mode) : null);

    const travelMins = leg
      ? Math.max(1, Math.round(leg.durationSeconds / 60))
      : 8;
    cursor += travelMins;
    const startStr = formatMinutesToTime(cursor);
    cursor += stop.durationMinutes;

    return {
      ...stop,
      suggestedStartTime: startStr,
      legFromPreviousStop: leg,
    };
  });
}

function summarizeDay(
  day: HydratedDay,
  stops: HydratedStop[],
  totalDistanceMeters?: number
): HydratedDay {
  const dist =
    typeof totalDistanceMeters === "number"
      ? totalDistanceMeters
      : stops.reduce(
          (sum, s) => sum + (s.legFromPreviousStop?.distanceMeters ?? 0),
          0
        );
  const activityMins = stops.reduce((sum, s) => sum + s.durationMinutes, 0);
  const travelMins = stops.reduce(
    (sum, s) =>
      sum +
      (s.legFromPreviousStop
        ? Math.round(s.legFromPreviousStop.durationSeconds / 60)
        : 0),
    0
  );

  return {
    ...day,
    stops,
    totalDistanceMeters: dist,
    totalDurationMinutes: activityMins + travelMins,
  };
}

async function computeSingleLeg(
  prevStop: HydratedStop,
  currStop: HydratedStop,
  mode: TravelMode
): Promise<NonNullable<HydratedStop["legFromPreviousStop"]>> {
  const fallback = estimateLocalLeg(prevStop, currStop, mode);
  if (!prevStop.place?.location || !currStop.place?.location) {
    return fallback;
  }

  try {
    const res = await fetch("/api/routes", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        origin: {
          placeId: prevStop.place.placeId,
          displayName: prevStop.title,
          formattedAddress: prevStop.place.formattedAddress,
          lat: prevStop.place.location.lat,
          lng: prevStop.place.location.lng,
        },
        destination: {
          placeId: currStop.place.placeId,
          displayName: currStop.title,
          formattedAddress: currStop.place.formattedAddress,
          lat: currStop.place.location.lat,
          lng: currStop.place.location.lng,
        },
        travelMode: mode,
      }),
    });

    if (!res.ok) return fallback;

    const data = (await res.json()) as {
      distanceMeters?: number;
      distanceText?: string;
      durationSeconds?: number;
      durationText?: string;
      leg?: {
        distanceMeters?: number;
        distanceText?: string;
        durationSeconds?: number;
        durationText?: string;
      };
    };

    const metric = data.leg ?? data;
    if (
      typeof metric.distanceMeters !== "number" ||
      typeof metric.durationSeconds !== "number"
    ) {
      return fallback;
    }

    const mins = Math.max(1, Math.round(metric.durationSeconds / 60));

    return {
      travelMode: mode,
      distanceMeters: metric.distanceMeters,
      distanceText:
        metric.distanceText?.trim() ||
        (metric.distanceMeters < 1000
          ? `${metric.distanceMeters} m`
          : `${(metric.distanceMeters / 1000).toFixed(1)} km`),
      durationSeconds: metric.durationSeconds,
      durationText: metric.durationText?.trim() || `${mins} min`,
    };
  } catch {
    return fallback;
  }
}

function TripBlueprintEmptyState() {
  return (
    <div className="animate-panel-enter flex min-h-[540px] flex-col items-center justify-center rounded-2xl border border-white/[0.08] bg-[#0E131B]/90 px-6 py-12 text-center shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
      <div className="mb-6 w-full max-w-md">
        <svg
          viewBox="0 0 420 132"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          aria-hidden="true"
          className="mx-auto h-auto w-full"
        >
          <path
            d="M16 32 Q 210 6 404 32"
            stroke="#38BDF8"
            strokeOpacity="0.12"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <path
            d="M16 104 Q 210 126 404 104"
            stroke="#38BDF8"
            strokeOpacity="0.12"
            strokeWidth="1"
            strokeDasharray="3 5"
          />
          <path
            d="M68 82 C 130 32, 165 38, 210 64 C 255 90, 295 86, 352 44"
            stroke="#38BDF8"
            strokeOpacity="0.22"
            strokeWidth="5"
            strokeLinecap="round"
          />
          <path
            d="M68 82 C 130 32, 165 38, 210 64 C 255 90, 295 86, 352 44"
            stroke="#38BDF8"
            strokeOpacity="0.7"
            strokeWidth="1.75"
            strokeDasharray="5 5"
            strokeLinecap="round"
          />
          <g transform="translate(68, 82)">
            <circle r="13" fill="#0EA5E9" fillOpacity="0.14" />
            <circle r="5.5" fill="#070B10" stroke="#38BDF8" strokeWidth="2" />
            <text
              y="26"
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="10"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              letterSpacing="0.06em"
            >
              START
            </text>
          </g>
          <g transform="translate(210, 64)">
            <circle r="14" fill="#0EA5E9" fillOpacity="0.16" />
            <circle r="6" fill="#0EA5E9" />
            <circle r="2.2" fill="#070B10" />
            <text
              y="-20"
              textAnchor="middle"
              fill="#CBD5E1"
              fontSize="10"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              letterSpacing="0.06em"
            >
              EXPLORE
            </text>
          </g>
          <g transform="translate(352, 44)">
            <circle r="13" fill="#10B981" fillOpacity="0.14" />
            <circle r="5.5" fill="#070B10" stroke="#10B981" strokeWidth="2" />
            <text
              y="26"
              textAnchor="middle"
              fill="#94A3B8"
              fontSize="10"
              fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
              letterSpacing="0.06em"
            >
              DISCOVER
            </text>
          </g>
        </svg>
      </div>

      <span className="mb-2.5 inline-flex items-center gap-1.5 rounded-full border border-sky-400/20 bg-sky-500/10 px-3 py-1 text-[11px] font-medium tracking-wide text-sky-300">
        TRIP BLUEPRINT CANVAS
      </span>

      <h1 className="text-xl font-semibold tracking-tight text-[#F8FAFC] sm:text-2xl">
        Design your custom day-by-day itinerary
      </h1>

      <p className="mt-2.5 max-w-lg text-sm leading-relaxed text-[#94A3B8]">
        Pick a city, set your pace and interests on the left, and we'll
        build a verified schedule with real transit times.
      </p>

      <div className="mt-7 flex flex-wrap items-center justify-center gap-2">
        <span className="rounded-lg border border-white/[0.06] bg-[#131A24] px-3 py-1.5 text-xs font-medium text-slate-300">
          1. AI-Curated Pacing
        </span>
        <span className="rounded-lg border border-white/[0.06] bg-[#131A24] px-3 py-1.5 text-xs font-medium text-slate-300">
          2. Verified Google Places
        </span>
        <span className="rounded-lg border border-white/[0.06] bg-[#131A24] px-3 py-1.5 text-xs font-medium text-slate-300">
          3. Live Walk / Transit / Drive Legs
        </span>
      </div>
    </div>
  );
}

function RoutePlottingLoadingView({
  destination,
  days,
  step,
}: {
  destination: string;
  days: number;
  step: 0 | 1 | 2;
}) {
  const cleanDestination = destination.trim() || "your destination";
  const progressSteps = [
    `Structuring daily neighborhoods & pacing for ${cleanDestination}`,
    "Verifying real venues, addresses & ratings on Google Places",
    "Calculating Walk, Transit & Drive legs between stops",
  ];

  return (
    <div className="animate-panel-enter space-y-5">
      <div className="rounded-2xl border border-white/[0.08] bg-[#0E131B] p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.08] pb-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-medium text-sky-300">
              <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-sky-400" />
              <span>PLOTTING ROUTE TELEMETRY</span>
            </div>
            <h2 className="mt-1.5 text-lg font-semibold tracking-tight text-[#F8FAFC] sm:text-xl">
              Crafting your {days}-day {cleanDestination} itinerary...
            </h2>
          </div>

          <svg
            viewBox="0 0 210 44"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            aria-hidden="true"
            className="h-11 w-48 shrink-0"
          >
            <path
              d="M20 30 C 58 8, 82 10, 105 22 C 128 34, 152 34, 190 14"
              stroke="#38BDF8"
              strokeOpacity="0.2"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M20 30 C 58 8, 82 10, 105 22 C 128 34, 152 34, 190 14"
              stroke="#38BDF8"
              strokeWidth="2"
              strokeDasharray="6 6"
              strokeLinecap="round"
              className="animate-route-dash"
            />
            <circle cx="20" cy="30" r="4" fill="#070B10" stroke="#38BDF8" strokeWidth="2" />
            <circle cx="105" cy="22" r="4.5" fill="#0EA5E9" />
            <circle cx="190" cy="14" r="4" fill="#070B10" stroke="#10B981" strokeWidth="2" />
          </svg>
        </div>

        <ol className="mt-4 space-y-2.5">
          {progressSteps.map((label, idx) => {
            const isComplete = idx < step;
            const isActive = idx === step;

            return (
              <li
                key={label}
                className={`flex items-center gap-3 rounded-xl border px-3.5 py-2.5 text-xs transition-colors ${
                  isComplete
                    ? "border-emerald-400/20 bg-emerald-500/[0.06] text-emerald-200"
                    : isActive
                      ? "border-sky-400/30 bg-sky-500/[0.08] text-[#F8FAFC]"
                      : "border-white/[0.05] bg-[#131A24]/60 text-[#94A3B8]"
                }`}
              >
                {isComplete ? (
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/20 text-[11px] font-bold text-emerald-300">
                    ✓
                  </span>
                ) : isActive ? (
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-sky-400/40 bg-sky-500/20">
                    <span className="h-2 w-2 animate-ping rounded-full bg-sky-400" />
                  </span>
                ) : (
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/10 bg-[#070B10] font-mono text-[10px] text-[#94A3B8]">
                    {idx + 1}
                  </span>
                )}
                <span className="font-medium">{label}</span>
              </li>
            );
          })}
        </ol>
      </div>

      <div
        aria-hidden="true"
        className="rounded-2xl border border-white/[0.08] bg-[#0E131B] p-6 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]"
      >
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-4">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <div className="skeleton-obsidian h-5 w-14 rounded-md" />
              <div className="skeleton-obsidian h-4 w-28 rounded-md" />
            </div>
            <div className="skeleton-obsidian h-6 w-64 rounded-lg" />
          </div>
          <div className="flex items-center gap-2">
            <div className="skeleton-obsidian h-7 w-40 rounded-full" />
            <div className="skeleton-obsidian h-4 w-36 rounded-md" />
          </div>
        </div>

        <div className="mt-4 space-y-2.5">
          {[0, 1, 2].map((idx) => (
            <div key={idx} className="space-y-2.5">
              {idx > 0 && (
                <div className="flex items-center justify-center gap-2 py-0.5">
                  <div className="skeleton-obsidian h-6 w-28 rounded-full" />
                  <div className="skeleton-obsidian h-6 w-40 rounded-full" />
                </div>
              )}

              <div className="rounded-xl border border-white/[0.08] bg-[#131A24] p-4">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <div className="skeleton-obsidian h-6 w-6 rounded-full" />
                    <div className="skeleton-obsidian h-6 w-14 rounded-lg" />
                    <div className="skeleton-obsidian h-5 w-44 rounded-md" />
                    <div className="skeleton-obsidian h-5 w-16 rounded-md" />
                  </div>
                  <div className="skeleton-obsidian h-5 w-24 rounded-full" />
                </div>

                <div className="mt-3 space-y-1.5">
                  <div className="skeleton-obsidian h-3.5 w-full rounded" />
                  <div className="skeleton-obsidian h-3.5 w-3/4 rounded" />
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-white/[0.08] pt-2.5">
                  <div className="skeleton-obsidian h-3.5 w-48 rounded" />
                  <div className="flex gap-1.5">
                    <div className="skeleton-obsidian h-6 w-20 rounded-lg" />
                    <div className="skeleton-obsidian h-6 w-24 rounded-lg" />
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function HomePage() {
  const [formValues, setFormValues] = useState<TripFormValues>(INITIAL_VALUES);
  const [lastSubmitted, setLastSubmitted] =
    useState<TripFormValues>(INITIAL_VALUES);

  const [itinerary, setItinerary] = useState<HydratedItinerary | null>(null);
  const [mapsWarning, setMapsWarning] = useState<string | null>(null);
  const [editedDays, setEditedDays] = useState<HydratedDay[] | null>(null);
  const [hasEdits, setHasEdits] = useState(false);
  const [loadingLegKey, setLoadingLegKey] = useState<string | null>(null);
  const [loadingDayNumber, setLoadingDayNumber] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState<0 | 1 | 2>(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading) {
      setLoadingStep(0);
      return;
    }
    const stepOneTimer = setTimeout(() => setLoadingStep(1), 1800);
    const stepTwoTimer = setTimeout(() => setLoadingStep(2), 4200);
    return () => {
      clearTimeout(stepOneTimer);
      clearTimeout(stepTwoTimer);
    };
  }, [loading]);

  async function generatePlan(values: TripFormValues) {
    setLastSubmitted(values);
    setLoading(true);
    setError(null);
    setMapsWarning(null);

    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: values.destination.trim(),
          days: values.days,
          travelMode: values.travelMode ?? "TRANSIT",
          budget: values.budget,
          pace: values.pace,
          interests: values.interests,
          ...(values.notes.trim() ? { notes: values.notes.trim() } : {}),
        }),
      });

      const payload = (await response.json()) as {
        itinerary?: HydratedItinerary & { mapsWarning?: string };
        error?: string;
      };

      if (!response.ok || !payload.itinerary) {
        throw new Error(payload.error ?? "Failed to generate itinerary");
      }

      const normalizedDays = payload.itinerary.days.map((d) => {
        const timed = ensureLegsAndSequentialTimes(
          d.stops,
          payload.itinerary!.travelMode,
          d.stops[0]?.suggestedStartTime ?? "09:30"
        );
        return summarizeDay(d, timed, d.totalDistanceMeters);
      });

      setItinerary({ ...payload.itinerary, days: normalizedDays });
      setMapsWarning(payload.itinerary.mapsWarning ?? null);
      setEditedDays(normalizedDays);
      setHasEdits(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setLoading(false);
    }
  }

  async function refreshDayRoute(
    dayNumber: number,
    nextStops: HydratedStop[],
    anchorStartTime: string
  ) {
    if (!itinerary) return;

    const pinnedPayload = nextStops
      .filter((s) => s.place?.location)
      .map((s) => ({
        placeId: s.place!.placeId,
        displayName: s.title,
        formattedAddress: s.place!.formattedAddress,
        lat: s.place!.location.lat,
        lng: s.place!.location.lng,
        rating: s.place!.rating,
        userRatingCount: s.place!.userRatingCount,
        googleMapsUri: s.place!.googleMapsUri,
      }));

    try {
      const res = await fetch("/api/routes", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          travelMode: itinerary.travelMode,
          stops: pinnedPayload,
        }),
      });
      if (!res.ok) return;

      const metrics = (await res.json()) as {
        totalDistanceMeters: number;
        legsBeforeStop: Array<{
          distanceMeters: number;
          distanceText: string;
          durationSeconds: number;
          durationText: string;
        } | null>;
      };

      setEditedDays((prev) => {
        if (!prev) return prev;
        return prev.map((d) => {
          if (d.dayNumber !== dayNumber) return d;
          const merged = nextStops.map((stop, idx) => {
            if (idx === 0) return { ...stop, legFromPreviousStop: null };
            const apiLeg = metrics.legsBeforeStop[idx];
            const prevStop = nextStops[idx - 1];
            const mode =
              stop.legFromPreviousStop?.travelMode ?? itinerary.travelMode;
            return {
              ...stop,
              legFromPreviousStop: apiLeg
                ? {
                    travelMode: mode,
                    distanceMeters: apiLeg.distanceMeters,
                    distanceText: apiLeg.distanceText,
                    durationSeconds: apiLeg.durationSeconds,
                    durationText: apiLeg.durationText,
                  }
                : (stop.legFromPreviousStop ??
                  (prevStop ? estimateLocalLeg(prevStop, stop, mode) : null)),
            };
          });
          const timed = ensureLegsAndSequentialTimes(
            merged,
            itinerary.travelMode,
            anchorStartTime
          );
          return summarizeDay(d, timed, metrics.totalDistanceMeters);
        });
      });
    } catch {
      // Keep optimistic order, legs, and times
    }
  }

  function handleReorderStop(
    dayNumber: number,
    sourceIndex: number,
    targetIndex: number
  ) {
    if (!editedDays || !itinerary || sourceIndex === targetIndex) return;

    let updatedStopsForDay: HydratedStop[] | null = null;
    let anchorStart = "09:30";

    const nextDays = editedDays.map((day) => {
      if (day.dayNumber !== dayNumber) return day;
      if (
        sourceIndex < 0 ||
        sourceIndex >= day.stops.length ||
        targetIndex < 0 ||
        targetIndex >= day.stops.length
      ) {
        return day;
      }

      anchorStart = day.stops[0]?.suggestedStartTime ?? "09:30";
      const reordered = [...day.stops];
      const [moved] = reordered.splice(sourceIndex, 1);
      if (!moved) return day;
      reordered.splice(targetIndex, 0, moved);

      const recomputedLegs = reordered.map((stop, idx) => {
        if (idx === 0) return { ...stop, legFromPreviousStop: null };
        const prev = reordered[idx - 1];
        const mode =
          stop.legFromPreviousStop?.travelMode ?? itinerary.travelMode;
        return {
          ...stop,
          legFromPreviousStop: prev
            ? estimateLocalLeg(prev, stop, mode)
            : (stop.legFromPreviousStop ?? null),
        };
      });

      const timed = ensureLegsAndSequentialTimes(
        recomputedLegs,
        itinerary.travelMode,
        anchorStart
      );
      updatedStopsForDay = timed;
      return summarizeDay(day, timed);
    });

    setEditedDays(nextDays);
    setHasEdits(true);
    if (updatedStopsForDay) {
      void refreshDayRoute(dayNumber, updatedStopsForDay, anchorStart);
    }
  }

  function handleRemoveStop(dayNumber: number, stopId: string) {
    if (!editedDays || !itinerary) return;

    let updatedStopsForDay: HydratedStop[] | null = null;
    let anchorStart = "09:30";

    const nextDays = editedDays.map((day) => {
      if (day.dayNumber !== dayNumber) return day;
      anchorStart = day.stops[0]?.suggestedStartTime ?? "09:30";
      const filtered = day.stops.filter((stop) => stop.id !== stopId);

      const recomputedLegs = filtered.map((stop, idx) => {
        if (idx === 0) return { ...stop, legFromPreviousStop: null };
        const prev = filtered[idx - 1];
        const mode =
          stop.legFromPreviousStop?.travelMode ?? itinerary.travelMode;
        return {
          ...stop,
          legFromPreviousStop: prev
            ? estimateLocalLeg(prev, stop, mode)
            : (stop.legFromPreviousStop ?? null),
        };
      });

      const timed = ensureLegsAndSequentialTimes(
        recomputedLegs,
        itinerary.travelMode,
        anchorStart
      );
      updatedStopsForDay = timed;
      return summarizeDay(day, timed);
    });

    setEditedDays(nextDays);
    setHasEdits(true);
    if (updatedStopsForDay) {
      void refreshDayRoute(dayNumber, updatedStopsForDay, anchorStart);
    }
  }

  async function handleChangeLegMode(
    dayNumber: number,
    stopIndex: number,
    mode: TravelMode
  ) {
    if (!editedDays || !itinerary || stopIndex <= 0) return;
    const targetDay = editedDays.find((d) => d.dayNumber === dayNumber);
    if (!targetDay) return;

    const prevStop = targetDay.stops[stopIndex - 1];
    const currStop = targetDay.stops[stopIndex];
    if (!prevStop || !currStop) return;

    const legKey = `${dayNumber}-${stopIndex}`;
    setLoadingLegKey(legKey);

    try {
      const nextLeg = await computeSingleLeg(prevStop, currStop, mode);
      const anchorStart = targetDay.stops[0]?.suggestedStartTime ?? "09:30";

      setEditedDays((prev) => {
        if (!prev) return prev;
        return prev.map((d) => {
          if (d.dayNumber !== dayNumber) return d;
          const updatedStops = d.stops.map((stop, idx) =>
            idx === stopIndex ? { ...stop, legFromPreviousStop: nextLeg } : stop
          );
          const timed = ensureLegsAndSequentialTimes(
            updatedStops,
            itinerary.travelMode,
            anchorStart
          );
          return summarizeDay(d, timed);
        });
      });
      setHasEdits(true);
    } finally {
      setLoadingLegKey((prev) => (prev === legKey ? null : prev));
    }
  }

  async function handleChangeDayMode(dayNumber: number, mode: TravelMode) {
    if (!editedDays || !itinerary) return;
    const targetDay = editedDays.find((d) => d.dayNumber === dayNumber);
    if (!targetDay || targetDay.stops.length < 2) return;

    setLoadingDayNumber(dayNumber);
    try {
      const legUpdates = await Promise.all(
        targetDay.stops.slice(1).map(async (currStop, i) => {
          const prevStop = targetDay.stops[i]!;
          const nextLeg = await computeSingleLeg(prevStop, currStop, mode);
          return { stopId: currStop.id, leg: nextLeg };
        })
      );

      const legByStopId = new Map(
        legUpdates.map((item) => [item.stopId, item.leg])
      );
      const anchorStart = targetDay.stops[0]?.suggestedStartTime ?? "09:30";

      setEditedDays((prev) => {
        if (!prev) return prev;
        return prev.map((d) => {
          if (d.dayNumber !== dayNumber) return d;
          const updatedStops = d.stops.map((stop, idx) => {
            if (idx === 0) return { ...stop, legFromPreviousStop: null };
            const updatedLeg = legByStopId.get(stop.id);
            return updatedLeg
              ? { ...stop, legFromPreviousStop: updatedLeg }
              : stop;
          });
          const timed = ensureLegsAndSequentialTimes(
            updatedStops,
            itinerary.travelMode,
            anchorStart
          );
          return summarizeDay(d, timed);
        });
      });
      setHasEdits(true);
    } finally {
      setLoadingDayNumber((prev) => (prev === dayNumber ? null : prev));
    }
  }

  function handleResetEdits() {
    if (!itinerary) return;
    setEditedDays(itinerary.days);
    setHasEdits(false);
  }

  const activeDays = editedDays ?? itinerary?.days ?? [];

  return (
    <div className="cartographic-canvas min-h-screen text-[#F8FAFC]">
      <header className="border-b border-white/[0.08] bg-[#070B10]/70 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-sky-400/25 bg-[#0E131B] shadow-[inset_0_1px_0_0_rgba(255,255,255,0.06)]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
                aria-hidden="true"
                className="h-5 w-5 text-[#38BDF8]"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="9"
                  stroke="currentColor"
                  strokeOpacity="0.35"
                  strokeWidth="1.5"
                />
                <path
                  d="M7.5 16.5L10.2 10.2L16.5 7.5L13.8 13.8L7.5 16.5Z"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinejoin="round"
                />
                <circle cx="12" cy="12" r="1.25" fill="currentColor" />
              </svg>
            </div>

            <div>
              <span className="block text-lg font-semibold leading-tight tracking-tight text-white">
                AI Travel Planner
              </span>
              <p className="text-xs text-[#94A3B8]">
                Custom day-by-day itineraries grounded with real places &
                transit routes
              </p>
            </div>
          </div>

          <div className="inline-flex items-center gap-2 rounded-full border border-white/[0.08] bg-[#0E131B]/90 px-3 py-1 text-[11px] font-medium text-slate-300 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.04)]">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            <span>Gemini AI · Google Places · Live Routes</span>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-7 sm:px-6 lg:px-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_minmax(0,1fr)]">
          <aside className="lg:sticky lg:top-6 lg:self-start">
            <TripConfigurator
              values={formValues}
              loading={loading}
              hasItinerary={itinerary !== null}
              onChange={setFormValues}
              onSubmit={generatePlan}
            />
          </aside>

          <div className="min-w-0 space-y-4">
            {mapsWarning && (
              <div className="animate-panel-enter rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                {mapsWarning}
              </div>
            )}

            {error && (
              <div className="animate-panel-enter rounded-2xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
                {error}
              </div>
            )}

            {loading ? (
              <RoutePlottingLoadingView
                destination={lastSubmitted.destination || formValues.destination}
                days={lastSubmitted.days || formValues.days}
                step={loadingStep}
              />
            ) : itinerary ? (
              <div key={itinerary.tripTitle} className="animate-panel-enter">
                <ItineraryView
                  itinerary={itinerary}
                  days={activeDays}
                  loadingLegKey={loadingLegKey}
                  loadingDayNumber={loadingDayNumber}
                  onReorderStop={handleReorderStop}
                  onRemoveStop={handleRemoveStop}
                  onChangeLegMode={handleChangeLegMode}
                  onChangeDayMode={handleChangeDayMode}
                  onResetEdits={handleResetEdits}
                  hasEdits={hasEdits}
                />
              </div>
            ) : (
              <TripBlueprintEmptyState />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
