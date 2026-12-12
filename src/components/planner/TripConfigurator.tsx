"use client";

import { useState, type FormEvent } from "react";
import {
  MAX_INTERESTS,
  MAX_NOTES_LENGTH,
  normalizeWhitespace,
  sanitizeNotesInput,
  validateDestinationInput,
  validateInterestTag,
  validateNotesInput,
  type TravelMode,
} from "@/lib/schemas/itinerary";

export interface TripFormValues {
  destination: string;
  days: number;
  travelMode?: TravelMode;
  budget: "budget" | "moderate" | "luxury";
  pace: "relaxed" | "balanced" | "packed";
  interests: string[];
  notes: string;
}

interface QuickPreset {
  label: string;
  values: TripFormValues;
}

const QUICK_PRESETS: QuickPreset[] = [
  {
    label: "3 Days in Tokyo",
    values: {
      destination: "Tokyo",
      days: 3,
      travelMode: "TRANSIT",
      budget: "moderate",
      pace: "balanced",
      interests: ["Food", "Culture", "Architecture"],
      notes: "",
    },
  },
  {
    label: "4 Days in Lisbon",
    values: {
      destination: "Lisbon",
      days: 4,
      travelMode: "TRANSIT",
      budget: "moderate",
      pace: "balanced",
      interests: ["Food", "Culture", "Architecture"],
      notes: "",
    },
  },
  {
    label: "2 Days in Rome",
    values: {
      destination: "Rome",
      days: 2,
      travelMode: "TRANSIT",
      budget: "moderate",
      pace: "packed",
      interests: ["Culture", "Architecture", "Food"],
      notes: "",
    },
  },
  {
    label: "3 Days in Cluj-Napoca",
    values: {
      destination: "Cluj-Napoca",
      days: 3,
      travelMode: "TRANSIT",
      budget: "moderate",
      pace: "balanced",
      interests: ["Food", "Culture", "Architecture"],
      notes: "",
    },
  },
];

const BUDGET_OPTIONS: Array<{
  value: TripFormValues["budget"];
  label: string;
}> = [
  { value: "budget", label: "Budget" },
  { value: "moderate", label: "Moderate" },
  { value: "luxury", label: "Luxury" },
];

const PACE_OPTIONS: Array<{
  value: TripFormValues["pace"];
  label: string;
}> = [
  { value: "relaxed", label: "Relaxed" },
  { value: "balanced", label: "Balanced" },
  { value: "packed", label: "Packed" },
];

const PRESET_INTERESTS = [
  "Food",
  "Culture",
  "Architecture",
  "Nature",
  "Nightlife",
  "Shopping",
  "Museums",
  "Hidden Gems",
];

const PRESET_INTEREST_SET = new Set(
  PRESET_INTERESTS.map((item) => item.toLowerCase())
);

interface TripConfiguratorProps {
  values: TripFormValues;
  loading: boolean;
  hasItinerary: boolean;
  onChange: (next: TripFormValues) => void;
  onSubmit: (values: TripFormValues) => void;
}

export function TripConfigurator({
  values,
  loading,
  hasItinerary,
  onChange,
  onSubmit,
}: TripConfiguratorProps) {
  const [customInterest, setCustomInterest] = useState("");
  const [interestError, setInterestError] = useState<string | null>(null);
  const [destinationError, setDestinationError] = useState<string | null>(null);
  const [notesError, setNotesError] = useState<string | null>(null);

  const customTags = values.interests.filter(
    (item) => !PRESET_INTEREST_SET.has(item.toLowerCase())
  );

  function togglePresetInterest(interest: string) {
    setInterestError(null);
    const exists = values.interests.some(
      (item) => item.toLowerCase() === interest.toLowerCase()
    );
    if (exists) {
      onChange({
        ...values,
        interests: values.interests.filter(
          (item) => item.toLowerCase() !== interest.toLowerCase()
        ),
      });
      return;
    }
    if (values.interests.length >= MAX_INTERESTS) {
      setInterestError(`Maximum of ${MAX_INTERESTS} interests reached.`);
      return;
    }
    onChange({ ...values, interests: [...values.interests, interest] });
  }

  function removeCustomInterest(tag: string) {
    setInterestError(null);
    onChange({
      ...values,
      interests: values.interests.filter(
        (item) => item.toLowerCase() !== tag.toLowerCase()
      ),
    });
  }

  function addCustomInterest() {
    if (values.interests.length >= MAX_INTERESTS) {
      setInterestError(`Maximum of ${MAX_INTERESTS} interests reached.`);
      return;
    }
    const validationError = validateInterestTag(
      customInterest,
      values.interests
    );
    if (validationError) {
      setInterestError(validationError);
      return;
    }
    const cleaned = normalizeWhitespace(customInterest);
    setInterestError(null);
    setCustomInterest("");
    onChange({ ...values, interests: [...values.interests, cleaned] });
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();

    const destErr = validateDestinationInput(values.destination);
    const noteErr = validateNotesInput(values.notes);
    setDestinationError(destErr);
    setNotesError(noteErr);

    if (destErr || noteErr) {
      return;
    }

    onSubmit({
      ...values,
      destination: normalizeWhitespace(values.destination),
      days: Math.min(7, Math.max(1, Math.round(values.days))),
      travelMode: values.travelMode ?? "TRANSIT",
      notes: sanitizeNotesInput(values.notes),
    });
  }

  return (
    <form
      onSubmit={handleFormSubmit}
      className="space-y-5 rounded-2xl border border-white/10 bg-[#13171E] p-5"
    >
      <div>
        <h2 className="text-base font-semibold text-[#F8FAFC]">Trip Setup</h2>
        <p className="mt-0.5 text-xs text-[#94A3B8]">
          Configure destination, pace, and interests
        </p>
      </div>

      {/* Quick Presets (2x2 Grid) */}
      <div className="space-y-2">
        <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8]">
          Quick Presets
        </span>
        <div className="grid grid-cols-2 gap-2">
          {QUICK_PRESETS.map((preset) => (
            <button
              key={preset.label}
              type="button"
              disabled={loading}
              onClick={() => {
                setDestinationError(null);
                setInterestError(null);
                setNotesError(null);
                onChange(preset.values);
              }}
              className="flex w-full items-center justify-center rounded-xl border border-white/10 bg-[#0B0D10] px-2.5 py-2 text-center text-xs font-medium text-[#CBD5E1] transition hover:border-sky-400/40 hover:bg-sky-500/10 hover:text-[#F8FAFC] disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Destination & Days */}
      <div className="space-y-1.5">
        <div className="grid grid-cols-[minmax(0,1fr)_84px] gap-2.5">
          <label className="space-y-1.5">
            <span className="block text-xs font-medium text-[#CBD5E1]">
              Destination
            </span>
            <input
              type="text"
              required
              maxLength={60}
              value={values.destination}
              onChange={(e) => {
                const nextDest = e.target.value;
                if (destinationError) {
                  setDestinationError(validateDestinationInput(nextDest));
                }
                onChange({ ...values, destination: nextDest });
              }}
              placeholder="e.g., Cluj-Napoca"
              className={`w-full rounded-xl border bg-[#0B0D10] px-3 py-2 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:outline-none ${
                destinationError
                  ? "border-red-400/70 focus:border-red-400"
                  : "border-white/10 focus:border-sky-400"
              }`}
            />
          </label>

          <label className="space-y-1.5">
            <span className="block text-xs font-medium text-[#CBD5E1]">
              Days (1-7)
            </span>
            <input
              type="number"
              min={1}
              max={7}
              required
              value={values.days}
              onChange={(e) => {
                const parsed = Number(e.target.value);
                const clamped = Number.isNaN(parsed)
                  ? 1
                  : Math.min(7, Math.max(1, Math.round(parsed)));
                onChange({ ...values, days: clamped });
              }}
              className="w-full rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-2 text-sm text-[#F8FAFC] focus:border-sky-400 focus:outline-none"
            />
          </label>
        </div>

        {destinationError && (
          <p className="text-xs text-red-400">{destinationError}</p>
        )}
      </div>

      {/* Pace */}
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-[#CBD5E1]">Pace</span>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0B0D10] p-1">
          {PACE_OPTIONS.map((opt) => {
            const active = values.pace === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange({ ...values, pace: opt.value })}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-sky-500 text-slate-950"
                    : "text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Budget */}
      <div className="space-y-1.5">
        <span className="block text-xs font-medium text-[#CBD5E1]">Budget</span>
        <div className="grid grid-cols-3 gap-1.5 rounded-xl bg-[#0B0D10] p-1">
          {BUDGET_OPTIONS.map((opt) => {
            const active = values.budget === opt.value;
            return (
              <button
                key={opt.value}
                type="button"
                onClick={() => onChange({ ...values, budget: opt.value })}
                className={`rounded-lg py-1.5 text-xs font-semibold transition ${
                  active
                    ? "bg-sky-500 text-slate-950"
                    : "text-[#94A3B8] hover:text-[#F8FAFC]"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Interests (Presets + Removable Custom Tags) */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#CBD5E1]">Interests</span>
          <span className="text-[#94A3B8]">
            {values.interests.length}/{MAX_INTERESTS} selected
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {PRESET_INTERESTS.map((interest) => {
            const selected = values.interests.some(
              (item) => item.toLowerCase() === interest.toLowerCase()
            );
            return (
              <button
                key={interest}
                type="button"
                onClick={() => togglePresetInterest(interest)}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                  selected
                    ? "border-sky-400/50 bg-sky-500/20 text-sky-200"
                    : "border-white/10 bg-[#0B0D10] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]"
                }`}
              >
                {selected ? `✓ ${interest}` : interest}
              </button>
            );
          })}

          {customTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => removeCustomInterest(tag)}
              title={`Remove "${tag}"`}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-medium text-emerald-200 transition hover:border-red-400/50 hover:bg-red-500/15 hover:text-red-200"
            >
              <span>{tag}</span>
              <span aria-hidden="true" className="text-[11px] leading-none">
                ×
              </span>
            </button>
          ))}
        </div>

        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            maxLength={25}
            value={customInterest}
            onChange={(e) => {
              setCustomInterest(e.target.value);
              if (interestError) setInterestError(null);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addCustomInterest();
              }
            }}
            placeholder="Add custom interest..."
            className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-1.5 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-sky-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={addCustomInterest}
            className="rounded-xl border border-white/10 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-[#CBD5E1] transition hover:bg-white/10 hover:text-[#F8FAFC]"
          >
            Add
          </button>
        </div>

        {interestError && (
          <p className="text-xs text-red-400">{interestError}</p>
        )}
      </div>

      {/* Special Notes & Constraints */}
      <label className="block space-y-1.5">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#CBD5E1]">
            Special Notes & Constraints (optional)
          </span>
          <span
            className={
              values.notes.length >= MAX_NOTES_LENGTH
                ? "text-amber-300"
                : "text-[#94A3B8]"
            }
          >
            {values.notes.length}/{MAX_NOTES_LENGTH}
          </span>
        </div>
        <input
          type="text"
          maxLength={MAX_NOTES_LENGTH}
          value={values.notes}
          onChange={(e) => {
            const nextNotes = e.target.value.slice(0, MAX_NOTES_LENGTH);
            if (notesError) {
              setNotesError(validateNotesInput(nextNotes));
            }
            onChange({ ...values, notes: nextNotes });
          }}
          placeholder="e.g., vegetarian only, no restaurants, step-free access, avoid crowds"
          className={`w-full rounded-xl border bg-[#0B0D10] px-3 py-2 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:outline-none ${
            notesError
              ? "border-red-400/70 focus:border-red-400"
              : "border-white/10 focus:border-sky-400"
          }`}
        />
        {notesError && <p className="text-xs text-red-400">{notesError}</p>}
      </label>

      <button
        type="submit"
        disabled={loading || !values.destination.trim()}
        className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-sky-400 disabled:cursor-not-allowed disabled:opacity-50"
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
