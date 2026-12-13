"use client";

import { useState, type FormEvent, type KeyboardEvent } from "react";
import type { BudgetTier, Pace, TravelMode } from "@/lib/schemas/itinerary";

export interface TripFormValues {
  destination: string;
  days: number;
  travelMode: TravelMode;
  budget: BudgetTier;
  pace: Pace;
  interests: string[];
  notes: string;
}

interface TripConfiguratorProps {
  values: TripFormValues;
  loading: boolean;
  hasItinerary: boolean;
  onChange: (next: TripFormValues) => void;
  onSubmit: (values: TripFormValues) => void;
}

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

const TRAVEL_MODES: Array<{ value: TravelMode; label: string }> = [
  { value: "WALKING", label: "Walk" },
  { value: "TRANSIT", label: "Transit" },
  { value: "DRIVING", label: "Drive" },
];

const BUDGETS: Array<{ value: BudgetTier; label: string }> = [
  { value: "budget", label: "Budget" },
  { value: "moderate", label: "Moderate" },
  { value: "luxury", label: "Luxury" },
];

const PACES: Array<{ value: Pace; label: string }> = [
  { value: "relaxed", label: "Relaxed" },
  { value: "balanced", label: "Balanced" },
  { value: "packed", label: "Packed" },
];

const MAX_DESTINATION_WORDS = 5;
const MAX_INTERESTS = 12;
const MAX_NOTES_LENGTH = 200;

function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).length : 0;
}

function sanitizePlainText(text: string): string {
  return text.replace(/[<>]/g, "").slice(0, MAX_NOTES_LENGTH);
}

export function TripConfigurator({
  values,
  loading,
  hasItinerary,
  onChange,
  onSubmit,
}: TripConfiguratorProps) {
  const [customInterest, setCustomInterest] = useState("");
  const [validationError, setValidationError] = useState<string | null>(null);

  const destinationWords = countWords(values.destination);
  const destinationOverLimit = destinationWords > MAX_DESTINATION_WORDS;

  function toggleInterest(tag: string) {
    const normalized = tag.trim();
    if (!normalized) return;

    const exists = values.interests.some(
      (item) => item.toLowerCase() === normalized.toLowerCase()
    );

    if (exists) {
      onChange({
        ...values,
        interests: values.interests.filter(
          (item) => item.toLowerCase() !== normalized.toLowerCase()
        ),
      });
      setValidationError(null);
      return;
    }

    if (values.interests.length >= MAX_INTERESTS) {
      setValidationError(`You can select up to ${MAX_INTERESTS} interests.`);
      return;
    }

    onChange({
      ...values,
      interests: [...values.interests, normalized],
    });
    setValidationError(null);
  }

  function handleAddCustomInterest() {
    const cleaned = customInterest.replace(/[<>]/g, "").trim();
    if (!cleaned) return;
    toggleInterest(cleaned);
    setCustomInterest("");
  }

  function handleCustomInterestKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      handleAddCustomInterest();
    }
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const trimmedDest = values.destination.trim();

    if (!trimmedDest) {
      setValidationError("Please enter a destination city or region.");
      return;
    }
    if (countWords(trimmedDest) > MAX_DESTINATION_WORDS) {
      setValidationError(
        `Destination must be ${MAX_DESTINATION_WORDS} words or fewer.`
      );
      return;
    }
    if (values.interests.length === 0) {
      setValidationError("Pick at least one interest to shape your route.");
      return;
    }

    setValidationError(null);
    onSubmit({
      ...values,
      destination: trimmedDest,
      notes: sanitizePlainText(values.notes),
    });
  }

  const allDisplayInterests = Array.from(
    new Set([...PRESET_INTERESTS, ...values.interests])
  );

  return (
    <form
      onSubmit={handleFormSubmit}
      className="rounded-2xl border border-white/[0.08] bg-[#0E131B] p-5 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]"
    >
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-3.5">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-[#F8FAFC]">
            Trip Setup
          </h2>
          <p className="mt-0.5 text-xs text-[#94A3B8]">
            Configure destination, pacing & route preferences
          </p>
        </div>
        <span className="rounded-md border border-white/[0.08] bg-[#131A24] px-2 py-0.5 font-mono text-[11px] text-sky-300">
          {values.days}D · {values.travelMode.toLowerCase()}
        </span>
      </div>

      <div
        aria-disabled={loading}
        className={`mt-4 space-y-4 transition-opacity duration-200 ${
          loading ? "pointer-events-none opacity-70" : "opacity-100"
        }`}
      >
        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="destination-input"
              className="text-xs font-medium text-[#CBD5E1]"
            >
              Destination
            </label>
            <span
              className={`font-mono text-[11px] ${
                destinationOverLimit ? "text-red-400" : "text-[#94A3B8]"
              }`}
            >
              {destinationWords}/{MAX_DESTINATION_WORDS} words
            </span>
          </div>
          <input
            id="destination-input"
            type="text"
            value={values.destination}
            onChange={(e) =>
              onChange({ ...values, destination: e.target.value })
            }
            placeholder="e.g. Paris, Kyoto, Rome"
            className="mt-1.5 w-full rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-2 text-sm text-[#F8FAFC] placeholder-[#64748B] transition-colors focus:border-sky-400/50 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label
              htmlFor="days-select"
              className="block text-xs font-medium text-[#CBD5E1]"
            >
              Duration
            </label>
            <select
              id="days-select"
              value={values.days}
              onChange={(e) =>
                onChange({ ...values, days: Number(e.target.value) })
              }
              className="mt-1.5 w-full rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-2 text-sm text-[#F8FAFC] transition-colors focus:border-sky-400/50 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
            >
              {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                <option key={d} value={d} className="bg-[#0E131B]">
                  {d} {d === 1 ? "Day" : "Days"}
                </option>
              ))}
            </select>
          </div>

          <div>
            <span className="block text-xs font-medium text-[#CBD5E1]">
              Default Mode
            </span>
            <div className="mt-1.5 grid grid-cols-3 rounded-xl border border-white/[0.08] bg-[#131A24] p-0.5">
              {TRAVEL_MODES.map((m) => {
                const active = values.travelMode === m.value;
                return (
                  <button
                    key={m.value}
                    type="button"
                    onClick={() =>
                      onChange({ ...values, travelMode: m.value })
                    }
                    className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                      active
                        ? "bg-sky-500 font-semibold text-slate-950"
                        : "text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {m.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-[#CBD5E1]">
            Daily Pace
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-[#131A24] p-1">
            {PACES.map((p) => {
              const active = values.pace === p.value;
              return (
                <button
                  key={p.value}
                  type="button"
                  onClick={() => onChange({ ...values, pace: p.value })}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-sky-500 font-semibold text-slate-950"
                      : "text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  {p.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span className="block text-xs font-medium text-[#CBD5E1]">
            Budget Tier
          </span>
          <div className="mt-1.5 grid grid-cols-3 gap-1.5 rounded-xl border border-white/[0.08] bg-[#131A24] p-1">
            {BUDGETS.map((b) => {
              const active = values.budget === b.value;
              return (
                <button
                  key={b.value}
                  type="button"
                  onClick={() => onChange({ ...values, budget: b.value })}
                  className={`rounded-lg py-1.5 text-xs font-medium transition-colors ${
                    active
                      ? "bg-sky-500 font-semibold text-slate-950"
                      : "text-[#94A3B8] hover:text-[#F8FAFC]"
                  }`}
                >
                  {b.label}
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#CBD5E1]">
              Interests
            </span>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              {values.interests.length}/{MAX_INTERESTS}
            </span>
          </div>

          <div className="mt-2 flex flex-wrap gap-1.5">
            {allDisplayInterests.map((tag) => {
              const selected = values.interests.some(
                (i) => i.toLowerCase() === tag.toLowerCase()
              );
              return (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? "border-sky-400/50 bg-sky-500/15 text-sky-300"
                      : "border-white/[0.08] bg-[#131A24] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]"
                  }`}
                >
                  {tag}
                </button>
              );
            })}
          </div>

          <div className="mt-2 flex gap-1.5">
            <input
              type="text"
              value={customInterest}
              onChange={(e) => setCustomInterest(e.target.value)}
              onKeyDown={handleCustomInterestKeyDown}
              placeholder="Add custom interest..."
              className="min-w-0 flex-1 rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-1.5 text-xs text-[#F8FAFC] placeholder-[#64748B] transition-colors focus:border-sky-400/50 focus:outline-none"
            />
            <button
              type="button"
              onClick={handleAddCustomInterest}
              className="rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition-colors hover:border-sky-400/30 hover:text-[#F8FAFC]"
            >
              Add
            </button>
          </div>
        </div>

        <div>
          <div className="flex items-center justify-between">
            <label
              htmlFor="notes-input"
              className="text-xs font-medium text-[#CBD5E1]"
            >
              Special Notes <span className="text-[#64748B]">(optional)</span>
            </label>
            <span className="font-mono text-[11px] text-[#94A3B8]">
              {values.notes.length}/{MAX_NOTES_LENGTH}
            </span>
          </div>
          <textarea
            id="notes-input"
            rows={2}
            value={values.notes}
            onChange={(e) =>
              onChange({
                ...values,
                notes: sanitizePlainText(e.target.value),
              })
            }
            placeholder="e.g. Vegetarian spots, start near Louvre, avoid steep climbs"
            className="mt-1.5 w-full resize-none rounded-xl border border-white/[0.08] bg-[#131A24] px-3 py-2 text-xs text-[#F8FAFC] placeholder-[#64748B] transition-colors focus:border-sky-400/50 focus:outline-none focus:ring-2 focus:ring-sky-400/20"
          />
        </div>
      </div>

      {validationError && (
        <p className="mt-3 rounded-xl border border-red-400/30 bg-red-500/10 px-3 py-2 text-xs text-red-300">
          {validationError}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm transition-colors hover:bg-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/50 disabled:cursor-wait disabled:bg-sky-500/80"
      >
        {loading ? (
          <>
            <span className="relative flex h-2.5 w-2.5">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-slate-950 opacity-60" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-slate-950" />
            </span>
            <span>Generating...</span>
          </>
        ) : (
          <span>{hasItinerary ? "Regenerate Itinerary" : "Generate Itinerary"}</span>
        )}
      </button>
    </form>
  );
}
