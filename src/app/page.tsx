"use client";

import { useEffect, useState } from "react";
import type {
  HydratedDay,
  HydratedItinerary,
  HydratedStop,
} from "@/lib/schemas/hydrated-itinerary";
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

export default function HomePage() {
  const [formValues, setFormValues] = useState<TripFormValues>(INITIAL_VALUES);
  const [lastSubmitted, setLastSubmitted] =
    useState<TripFormValues>(INITIAL_VALUES);

  const [itinerary, setItinerary] = useState<HydratedItinerary | null>(null);
  const [editedDays, setEditedDays] = useState<HydratedDay[] | null>(null);
  const [hasEdits, setHasEdits] = useState(false);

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
        itinerary?: HydratedItinerary;
        error?: string;
      };

      if (!response.ok || !payload.itinerary) {
        throw new Error(payload.error ?? "Failed to generate itinerary");
      }

      setItinerary(payload.itinerary);
      setEditedDays(payload.itinerary.days);
      setHasEdits(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setLoading(false);
    }
  }

  async function refreshDayRoute(dayNumber: number, nextStops: HydratedStop[]) {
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

      setEditedDays((prev) =>
        prev
          ? prev.map((d) => {
              if (d.dayNumber !== dayNumber) return d;
              const updatedStops = nextStops.map((stop, idx) => {
                const leg = metrics.legsBeforeStop[idx];
                return {
                  ...stop,
                  legFromPreviousStop: leg
                    ? {
                        travelMode: itinerary.travelMode,
                        distanceMeters: leg.distanceMeters,
                        distanceText: leg.distanceText,
                        durationSeconds: leg.durationSeconds,
                        durationText: leg.durationText,
                      }
                    : null,
                };
              });
              const activityMins = updatedStops.reduce(
                (acc, st) => acc + st.durationMinutes,
                0
              );
              const travelMins = updatedStops.reduce(
                (acc, st) =>
                  acc +
                  (st.legFromPreviousStop
                    ? Math.round(st.legFromPreviousStop.durationSeconds / 60)
                    : 0),
                0
              );
              return {
                ...d,
                stops: updatedStops,
                totalDistanceMeters: metrics.totalDistanceMeters,
                totalDurationMinutes: activityMins + travelMins,
              };
            })
          : prev
      );
    } catch {
      // Keep optimistic stop order even if route refresh fails
    }
  }

  function handleMoveStop(
    dayNumber: number,
    stopIndex: number,
    direction: "up" | "down"
  ) {
    if (!editedDays) return;
    const targetIndex = direction === "up" ? stopIndex - 1 : stopIndex + 1;
    let updatedStopsForDay: HydratedStop[] | null = null;

    const nextDays = editedDays.map((day) => {
      if (day.dayNumber !== dayNumber) return day;
      if (targetIndex < 0 || targetIndex >= day.stops.length) return day;

      const nextStops = [...day.stops];
      const moved = nextStops[stopIndex];
      if (!moved) return day;

      nextStops.splice(stopIndex, 1);
      nextStops.splice(targetIndex, 0, moved);
      updatedStopsForDay = nextStops;
      return { ...day, stops: nextStops };
    });

    setEditedDays(nextDays);
    setHasEdits(true);
    if (updatedStopsForDay) {
      void refreshDayRoute(dayNumber, updatedStopsForDay);
    }
  }

  function handleRemoveStop(dayNumber: number, stopId: string) {
    if (!editedDays) return;
    let updatedStopsForDay: HydratedStop[] | null = null;

    const nextDays = editedDays.map((day) => {
      if (day.dayNumber !== dayNumber) return day;
      const filtered = day.stops.filter((stop) => stop.id !== stopId);
      updatedStopsForDay = filtered;
      return { ...day, stops: filtered };
    });

    setEditedDays(nextDays);
    setHasEdits(true);
    if (updatedStopsForDay) {
      void refreshDayRoute(dayNumber, updatedStopsForDay);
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
                hasEdits={hasEdits}
                onMoveStop={handleMoveStop}
                onRemoveStop={handleRemoveStop}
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