"use client";

import { useState, type FormEvent } from "react";
import type { HydratedItinerary } from "@/lib/schemas/hydrated-itinerary";
import type { TravelMode } from "@/lib/schemas/itinerary";

type BudgetOption = HydratedItinerary["budget"];
type PaceOption = HydratedItinerary["pace"];

export default function HomePage() {
  const [destination, setDestination] = useState("Tokyo");
  const [days, setDays] = useState(3);
  const [travelMode, setTravelMode] = useState<TravelMode>("TRANSIT");
  const [budget, setBudget] = useState<BudgetOption>("moderate");
  const [pace, setPace] = useState<PaceOption>("balanced");
  const [interestsInput, setInterestsInput] = useState("food, culture, architecture");
  const [notes, setNotes] = useState("");

  const [itinerary, setItinerary] = useState<HydratedItinerary | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setLoading(true);
    setError(null);

    const interests = interestsInput
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item.length > 0);

    try {
      const response = await fetch("/api/plan", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          destination: destination.trim(),
          days,
          travelMode,
          budget,
          pace,
          interests,
          ...(notes.trim() ? { notes: notes.trim() } : {}),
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
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unexpected error");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-10">
      <h1 className="text-3xl font-bold tracking-tight">AI Travel Planner</h1>
      <p className="mt-1 text-sm text-neutral-600">
        Generate a structured itinerary and hydrate stops with Google Places & Routes.
      </p>

      <form
        onSubmit={handleSubmit}
        className="mt-6 grid gap-4 rounded-xl border border-neutral-200 p-6 shadow-sm sm:grid-cols-2"
      >
        <label className="flex flex-col gap-1 text-sm font-medium">
          Destination
          <input
            type="text"
            required
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-2 font-normal"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          Days (1–14)
          <input
            type="number"
            min={1}
            max={14}
            required
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
            className="rounded-lg border border-neutral-300 px-3 py-2 font-normal"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          Travel Mode
          <select
            value={travelMode}
            onChange={(e) => setTravelMode(e.target.value as TravelMode)}
            className="rounded-lg border border-neutral-300 px-3 py-2 font-normal"
          >
            <option value="WALK">Walking</option>
            <option value="TRANSIT">Transit</option>
            <option value="DRIVE">Driving</option>
            <option value="BICYCLE">Bicycle</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          Budget
          <select
            value={budget}
            onChange={(e) => setBudget(e.target.value as BudgetOption)}
            className="rounded-lg border border-neutral-300 px-3 py-2 font-normal"
          >
            <option value="budget">Budget</option>
            <option value="moderate">Moderate</option>
            <option value="luxury">Luxury</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          Pace
          <select
            value={pace}
            onChange={(e) => setPace(e.target.value as PaceOption)}
            className="rounded-lg border border-neutral-300 px-3 py-2 font-normal"
          >
            <option value="relaxed">Relaxed</option>
            <option value="balanced">Balanced</option>
            <option value="packed">Packed</option>
          </select>
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium">
          Interests (comma-separated)
          <input
            type="text"
            value={interestsInput}
            onChange={(e) => setInterestsInput(e.target.value)}
            className="rounded-lg border border-neutral-300 px-3 py-2 font-normal"
          />
        </label>

        <label className="flex flex-col gap-1 text-sm font-medium sm:col-span-2">
          Notes (optional)
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., vegetarian friendly, avoid long queues"
            className="rounded-lg border border-neutral-300 px-3 py-2 font-normal"
          />
        </label>

        <div className="sm:col-span-2">
          <button
            type="submit"
            disabled={loading}
            className="rounded-lg bg-neutral-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
          >
            {loading ? "Planning & Hydrating..." : "Generate Itinerary"}
          </button>
        </div>
      </form>

      {error && (
        <div className="mt-6 rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800">
          {error}
        </div>
      )}

      {itinerary && (
        <section className="mt-8 space-y-6">
          <div className="rounded-xl border border-neutral-200 p-6">
            <h2 className="text-2xl font-semibold">{itinerary.tripTitle}</h2>
            <p className="mt-2 text-sm text-neutral-700">{itinerary.summary}</p>
          </div>

          {itinerary.days.map((day) => (
            <div
              key={day.dayNumber}
              className="rounded-xl border border-neutral-200 p-6 space-y-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-lg font-semibold">
                  Day {day.dayNumber}: {day.theme}
                </h3>
                <span className="text-xs text-neutral-600">
                  {day.neighborhoodFocus} · {day.totalDurationMinutes} min total ·{" "}
                  {(day.totalDistanceMeters / 1000).toFixed(1)} km
                </span>
              </div>

              <div className="space-y-3">
                {day.stops.map((stop) => (
                  <div
                    key={stop.id}
                    className="rounded-lg border border-neutral-100 bg-neutral-50 p-4"
                  >
                    {stop.legFromPreviousStop && (
                      <p className="mb-2 text-xs font-medium text-neutral-500">
                        Travel from previous stop: {stop.legFromPreviousStop.durationText} (
                        {stop.legFromPreviousStop.distanceText})
                      </p>
                    )}

                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium">
                        {stop.suggestedStartTime} · {stop.title}
                      </span>
                      <span className="text-xs text-neutral-600">
                        {stop.durationMinutes} min ·{" "}
                        {stop.isVerifiedPlace ? "Verified Place" : "Unverified"}
                      </span>
                    </div>

                    <p className="mt-1 text-sm text-neutral-700">{stop.rationale}</p>

                    {stop.place && (
                      <p className="mt-1 text-xs text-neutral-600">
                        {stop.place.formattedAddress}
                        {stop.place.rating !== undefined ? ` · ★ ${stop.place.rating}` : ""}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}