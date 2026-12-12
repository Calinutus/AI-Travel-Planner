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

export default function HomePage() {
  const [formValues, setFormValues] = useState<TripFormValues>(INITIAL_VALUES);
  const [, setLastSubmitted] = useState<TripFormValues>(INITIAL_VALUES);

  const [itinerary, setItinerary] = useState<HydratedItinerary | null>(null);
  const [mapsWarning, setMapsWarning] = useState<string | null>(null);
  const [editedDays, setEditedDays] = useState<HydratedDay[] | null>(null);
  const [hasEdits, setHasEdits] = useState(false);
  const [loadingLegKey, setLoadingLegKey] = useState<string | null>(null);
  const [loadingDayNumber, setLoadingDayNumber] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [, setLoadingStep] = useState<0 | 1>(0);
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
    <main className="min-h-screen bg-[#0B0D10] text-[#F8FAFC]">
      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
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
              <div className="rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 text-xs text-amber-200">
                {mapsWarning}
              </div>
            )}

            {error && (
              <div className="rounded-2xl border border-red-400/30 bg-red-500/10 p-4 text-sm text-red-200">
                {error}
              </div>
            )}

            {itinerary ? (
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
            ) : (
              <div className="flex min-h-[420px] flex-col items-center justify-center rounded-2xl border border-dashed border-white/10 bg-[#13171E]/60 p-8 text-center">
                <h1 className="text-xl font-semibold text-[#F8FAFC]">
                  Plan your next trip
                </h1>
                <p className="mt-2 max-w-md text-sm text-[#94A3B8]">
                  Choose a destination, pace, and interests on the left to
                  generate a verified, route-aware itinerary.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </main>
  );
}
