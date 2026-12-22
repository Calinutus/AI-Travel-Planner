"use client";

import { useState, type FormEvent } from "react";
import type { BudgetTier, Pace, TravelMode } from "@/lib/schemas/itinerary";
import type { DayTimeWindow } from "@/lib/day-windows";

export interface TripFormValues {
  destination: string;
  days: number;
  travelMode: TravelMode;
  budget: BudgetTier;
  pace: Pace;
  interests: string[];
  notes: string;
  dayWindows: DayTimeWindow[];
}

interface TripConfiguratorProps {
  values: TripFormValues;
  loading: boolean;
  hasItinerary: boolean;
  externalError?: string | null;
  onChange: (next: TripFormValues) => void;
  onSubmit: (values: TripFormValues) => void | Promise<void>;
}

const TRAVEL_MODES: Array<{ value: TravelMode; label: string }> = [
  { value: "WALKING", label: "Walk" },
  { value: "TRANSIT", label: "Transit" },
  { value: "DRIVING", label: "Drive" },
];

const PACES: Array<{ value: Pace; label: string }> = [
  { value: "relaxed", label: "Relaxed" },
  { value: "balanced", label: "Balanced" },
  { value: "packed", label: "Packed" },
];

const BUDGETS: Array<{ value: BudgetTier; label: string }> = [
  { value: "budget", label: "Budget" },
  { value: "moderate", label: "Moderate" },
  { value: "luxury", label: "Luxury" },
];

const PRESET_INTERESTS = [
  "Food",
  "Culture",
  "Architecture",
  "Museums",
  "Nature",
  "Local Markets",
  "Nightlife",
  "Hidden Gems",
];

export function TripConfigurator({
  values,
  loading,
  hasItinerary,
  externalError = null,
  onChange,
  onSubmit,
}: TripConfiguratorProps) {
  const [customInterest, setCustomInterest] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  function toggleInterest(interest: string) {
    const exists = values.interests.includes(interest);
    const next = exists
      ? values.interests.filter((i) => i !== interest)
      : values.interests.length < 12
        ? [...values.interests, interest]
        : values.interests;
    onChange({ ...values, interests: next });
  }

  function addCustomInterest() {
    const trimmed = customInterest.trim();
    if (!trimmed) return;
    if (!values.interests.includes(trimmed) && values.interests.length < 12) {
      onChange({ ...values, interests: [...values.interests, trimmed] });
    }
    setCustomInterest("");
  }

  async function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    const cleanDest = values.destination.trim();
    if (!cleanDest) {
      setFormError("Please enter a destination city.");
      return;
    }
    if (externalError) {
      setFormError(externalError);
      return;
    }
    setFormError(null);
    await onSubmit({ ...values, destination: cleanDest });
  }

  const visibleError = formError ?? externalError;

  return (
    <form
      onSubmit={handleFormSubmit}
      className="space-y-4 rounded-2xl border border-white/[0.08] bg-[#0E131B] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]"
    >
      <div>
        <h2 className="text-sm font-semibold text-[#F8FAFC]">Trip Setup</h2>
        <p className="text-xs text-[#94A3B8]">
          Destination, pacing & preferences
        </p>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-xs">
          <label htmlFor="destination" className="font-medium text-[#CBD5E1]">
            Destination
          </label>
          <span className="font-mono text-[11px] text-[#64748B]">
            {values.destination.length}/80
          </span>
        </div>
        <input
          id="destination"
          type="text"
          maxLength={80}
          disabled={loading}
          value={values.destination}
          onChange={(e) => {
            setFormError(null);
            onChange({ ...values, destination: e.target.value });
          }}
          placeholder="e.g. Paris, Rome, Tokyo"
          className="w-full rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-sky-400/50 focus:outline-none disabled:opacity-50"
        />
      </div>

      <div>
        <label
          htmlFor="duration"
          className="mb-1 block text-xs font-medium text-[#CBD5E1]"
        >
          Duration
        </label>
        <select
          id="duration"
          disabled={loading}
          value={values.days}
          onChange={(e) =>
            onChange({ ...values, days: Number(e.target.value) || 3 })
          }
          className="w-full rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-2 text-sm text-[#F8FAFC] focus:border-sky-400/50 focus:outline-none disabled:opacity-50"
        >
          {[1, 2, 3, 4, 5, 6, 7].map((d) => (
            <option key={d} value={d}>
              {d} {d === 1 ? "Day" : "Days"}
            </option>
          ))}
        </select>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
          Default Mode
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {TRAVEL_MODES.map((m) => {
            const active = values.travelMode === m.value;
            return (
              <button
                key={m.value}
                type="button"
                disabled={loading}
                onClick={() => onChange({ ...values, travelMode: m.value })}
                className={`rounded-xl border py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  active
                    ? "border-sky-400 bg-sky-500 text-slate-950"
                    : "border-white/[0.08] bg-[#131A24] text-[#CBD5E1] hover:border-white/20"
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
          Daily Pace
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {PACES.map((p) => {
            const active = values.pace === p.value;
            return (
              <button
                key={p.value}
                type="button"
                disabled={loading}
                onClick={() => onChange({ ...values, pace: p.value })}
                className={`rounded-xl border py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  active
                    ? "border-sky-400 bg-sky-500 text-slate-950"
                    : "border-white/[0.08] bg-[#131A24] text-[#CBD5E1] hover:border-white/20"
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <span className="mb-1.5 block text-xs font-medium text-[#CBD5E1]">
          Budget Tier
        </span>
        <div className="grid grid-cols-3 gap-1.5">
          {BUDGETS.map((b) => {
            const active = values.budget === b.value;
            return (
              <button
                key={b.value}
                type="button"
                disabled={loading}
                onClick={() => onChange({ ...values, budget: b.value })}
                className={`rounded-xl border py-1.5 text-xs font-semibold transition-colors disabled:opacity-50 ${
                  active
                    ? "border-sky-400 bg-sky-500 text-slate-950"
                    : "border-white/[0.08] bg-[#131A24] text-[#CBD5E1] hover:border-white/20"
                }`}
              >
                {b.label}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-medium text-[#CBD5E1]">Interests</span>
          <span className="font-mono text-[11px] text-[#64748B]">
            {values.interests.length}/12
          </span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {PRESET_INTERESTS.map((interest) => {
            const active = values.interests.includes(interest);
            return (
              <button
                key={interest}
                type="button"
                disabled={loading}
                onClick={() => toggleInterest(interest)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors disabled:opacity-50 ${
                  active
                    ? "border-sky-400 bg-sky-500 text-slate-950"
                    : "border-white/[0.08] bg-[#131A24] text-[#CBD5E1] hover:border-white/20"
                }`}
              >
                {interest}
              </button>
            );
          })}
        </div>

        <div className="mt-2 flex gap-1.5">
          <input
            type="text"
            disabled={loading}
            value={customInterest}
            onChange={(e) => setCustomInterest(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustomInterest();
              }
            }}
            placeholder="Add custom interest..."
            className="min-w-0 flex-1 rounded-lg border border-white/[0.08] bg-[#131A24] px-2.5 py-1.5 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-sky-400/50 focus:outline-none disabled:opacity-50"
          />
          <button
            type="button"
            disabled={loading}
            onClick={addCustomInterest}
            className="rounded-lg border border-white/[0.08] bg-[#131A24] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] hover:border-sky-400/40 hover:text-white disabled:opacity-50"
          >
            Add
          </button>
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between text-xs">
          <label htmlFor="notes" className="font-medium text-[#CBD5E1]">
            Special Notes (optional)
          </label>
          <span className="font-mono text-[11px] text-[#64748B]">
            {values.notes.length}/500
          </span>
        </div>
        <textarea
          id="notes"
          rows={3}
          maxLength={500}
          disabled={loading}
          value={values.notes}
          onChange={(e) => onChange({ ...values, notes: e.target.value })}
          placeholder="e.g. Vegetarian spots, start near Louvre"
          className="w-full resize-none rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-2 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-sky-400/50 focus:outline-none disabled:opacity-50"
        />
      </div>

      {visibleError && (
        <div
          role="alert"
          className="rounded-xl border border-red-400/35 bg-red-500/10 px-3 py-2 text-xs text-red-200"
        >
          {visibleError}
        </div>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading
          ? "Generating..."
          : hasItinerary
            ? "Regenerate Itinerary"
            : "Generate Itinerary"}
      </button>
    </form>
  );
}
