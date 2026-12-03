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
  destination: "Târgu Mureș",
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
  if (Number.isNaN(h) || Number.isNaN(m) || h < 0 || h > 23 || m < 0 || m > 59) {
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

    const travelMins = leg ? Math.max(1, Math.round(leg.durationSeconds / 60)) : 8;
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

export default function HomePage() {
  const [formValues, setFormValues] = useState<TripFormValues>(INITIAL_VALUES);
  const [lastSubmitted, setLastSubmitted] =
    useState<TripFormValues>(INITIAL_VALUES);

  const [itinerary, setItinerary] = useState<HydratedItinerary | null>(null);
  const [mapsWarning, setMapsWarning] = useState<string | null>(null);
  const [editedDays, setEditedDays] = useState<HydratedDay[] | null>(null);
  const [hasEdits, setHasEdits] = useState(false);
  const [loadingLegKey, setLoadingLegKey] = useState<string | null>(null);

  const [loading, setLoading] = useState(false);
  const [loadingStep, setLoadingStep] = useState<0 | 1>(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading) {
      setLoadingStep(0);
      return;
    }
    const timer = setTimeout(() => setLoadingStep(1), 2200);
    return () => clearTimeout(timer);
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
          travelMode: values.travelMode,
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
            const mode = stop.legFromPreviousStop?.travelMode ?? itinerary.travelMode;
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
                : stop.legFromPreviousStop ??
                  (prevStop ? estimateLocalLeg(prevStop, stop, mode) : null),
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
        const mode = stop.legFromPreviousStop?.travelMode ?? itinerary.travelMode;
        return {
          ...stop,
          legFromPreviousStop: prev
            ? estimateLocalLeg(prev, stop, mode)
            : stop.legFromPreviousStop ?? null,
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
        const mode = stop.legFromPreviousStop?.travelMode ?? itinerary.travelMode;
        return {
          ...stop,
          legFromPreviousStop: prev
            ? estimateLocalLeg(prev, stop, mode)
            : stop.legFromPreviousStop ?? null,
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
    if (!prevStop?.place?.location || !currStop?.place?.location) {
      return;
    }

    const legKey = `${dayNumber}-${stopIndex}`;
    setLoadingLegKey(legKey);

    try {
      const res = await fetch("/api/routes/leg", {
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

      let nextLeg: NonNullable<HydratedStop["legFromPreviousStop"]> =
        estimateLocalLeg(prevStop, currStop, mode);

      if (res.ok) {
        const data = (await res.json()) as {
          leg?: {
            travelMode?: TravelMode;
            distanceMeters: number;
            distanceText: string;
            durationSeconds: number;
            durationText: string;
          };
        };
        if (data.leg) {
          nextLeg = {
            travelMode: mode,
            distanceMeters: data.leg.distanceMeters,
            distanceText: data.leg.distanceText,
            durationSeconds: data.leg.durationSeconds,
            durationText: data.leg.durationText,
          };
        }
      }

      setEditedDays((prev) => {
        if (!prev) return prev;
        return prev.map((d) => {
          if (d.dayNumber !== dayNumber) return d;
          const anchorStart = d.stops[0]?.suggestedStartTime ?? "09:30";
          const updatedStops = d.stops.map((st, idx) =>
            idx === stopIndex ? { ...st, legFromPreviousStop: nextLeg } : st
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
    } catch {
      const fallbackLeg = estimateLocalLeg(prevStop, currStop, mode);
      setEditedDays((prev) => {
        if (!prev) return prev;
        return prev.map((d) => {
          if (d.dayNumber !== dayNumber) return d;
          const anchorStart = d.stops[0]?.suggestedStartTime ?? "09:30";
          const updatedStops = d.stops.map((st, idx) =>
            idx === stopIndex ? { ...st, legFromPreviousStop: fallbackLeg } : st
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
      setLoadingLegKey(null);
    }
  }

  function handleResetEdits() {
    if (!itinerary) return;
    setEditedDays(itinerary.days);
    setHasEdits(false);
  }

  return (
    <div className="min-h-screen bg-[#0B0D10] text-[#F8FAFC]">
      <header className="border-b border-white/10 bg-[#0B0D10]/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-4 sm:px-6">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#F8FAFC] sm:text-2xl">
              AI Travel Planner
            </h1>
            <p className="text-xs text-[#94A3B8] sm:text-sm">
              Structured day-by-day itineraries enriched with Google Places & Routes
            </p>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:py-8">
        <div className="grid items-start gap-6 lg:grid-cols-[340px_minmax(0,1fr)]">
          <div className="lg:sticky lg:top-6">
            <TripConfigurator
              values={formValues}
              loading={loading}
              hasItinerary={Boolean(itinerary)}
              onChange={setFormValues}
              onSubmit={generatePlan}
            />
          </div>

          <div className="min-w-0 space-y-5">
            {mapsWarning && (
              <div
                role="status"
                className="rounded-2xl border border-amber-400/30 bg-amber-950/35 px-4 py-3 text-xs text-amber-200"
              >
                <strong className="font-semibold text-amber-100">
                  Maps Notice:
                </strong>{" "}
                {mapsWarning}
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex flex-wrap items-start justify-between gap-3 rounded-2xl border border-red-400/30 bg-red-950/40 p-4 text-sm text-red-200"
              >
                <div className="min-w-0 flex-1">
                  <p className="font-semibold text-red-100">
                    Unable to generate itinerary
                  </p>
                  <p className="mt-1 break-words text-xs text-red-200/90">
                    {error}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => generatePlan(lastSubmitted)}
                    className="rounded-xl bg-red-500/25 px-3 py-1.5 text-xs font-semibold text-red-100 transition hover:bg-red-500/35 disabled:opacity-50"
                  >
                    Retry
                  </button>
                  <button
                    type="button"
                    onClick={() => setError(null)}
                    aria-label="Dismiss error"
                    className="rounded-xl px-2 py-1.5 text-xs text-red-200/80 hover:bg-white/10 hover:text-white"
                  >
                    Dismiss
                  </button>
                </div>
              </div>
            )}

            {loading ? (
              <div className="space-y-4 rounded-2xl border border-white/10 bg-[#13171E] p-6">
                <div className="flex flex-wrap items-center gap-3 text-xs font-semibold">
                  <span
                    className={`inline-flex items-center gap-2 rounded-full px-3 py-1 ${
                      loadingStep === 0
                        ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40"
                        : "bg-emerald-500/15 text-emerald-300"
                    }`}
                  >
                    {loadingStep === 0 ? "1. Drafting itinerary..." : "✓ Draft ready"}
                  </span>
                  <span className="text-[#64748B]">→</span>
                  <span
                    className={`inline-flex items-center gap-2 rounded-full px-3 py-1 ${
                      loadingStep === 1
                        ? "bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/40"
                        : "bg-white/5 text-[#94A3B8]"
                    }`}
                  >
                    2. Verifying places & routes...
                  </span>
                </div>

                <div className="space-y-3 pt-2 animate-pulse">
                  <div className="h-6 w-2/3 rounded-lg bg-white/10" />
                  <div className="h-4 w-full rounded-lg bg-white/5" />
                  <div className="mt-4 space-y-3">
                    {[1, 2, 3].map((item) => (
                      <div
                        key={item}
                        className="rounded-xl border border-white/10 bg-[#1A202B] p-4 space-y-2.5"
                      >
                        <div className="h-4 w-1/3 rounded bg-white/10" />
                        <div className="h-3 w-5/6 rounded bg-white/5" />
                        <div className="h-3 w-1/2 rounded bg-white/5" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : itinerary && editedDays ? (
              <ItineraryView
                itinerary={itinerary}
                days={editedDays}
                loadingLegKey={loadingLegKey}
                hasEdits={hasEdits}
                onReorderStop={handleReorderStop}
                onRemoveStop={handleRemoveStop}
                onChangeLegMode={handleChangeLegMode}
                onResetEdits={handleResetEdits}
              />
            ) : (
              <div className="rounded-2xl border border-dashed border-white/15 bg-[#13171E]/60 p-10 text-center">
                <h2 className="text-lg font-semibold text-[#F8FAFC]">
                  Ready to plan your next trip
                </h2>
                <p className="mx-auto mt-1.5 max-w-md text-sm text-[#94A3B8]">
                  Choose a quick preset on the left or customize your destination,
                  travel mode, and interests to build a verified day-by-day plan.
                </p>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}