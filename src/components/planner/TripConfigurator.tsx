"use client";

import { useState, type FormEvent } from "react";
import type { TravelMode } from "@/lib/schemas/itinerary";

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

const INTEREST_OPTIONS = [
  "Food",
  "Culture",
  "Architecture",
  "Nature",
  "Nightlife",
  "Shopping",
  "Museums",
  "Hidden Gems",
];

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

  function toggleInterest(interest: string) {
    const exists = values.interests.includes(interest);
    const nextInterests = exists
      ? values.interests.filter((item) => item !== interest)
      : [...values.interests, interest];
    onChange({ ...values, interests: nextInterests });
  }

  function addCustomInterest() {
    const trimmed = customInterest.trim();
    if (!trimmed) return;
    const alreadyExists = values.interests.some(
      (item) => item.toLowerCase() === trimmed.toLowerCase()
    );
    if (!alreadyExists) {
      onChange({ ...values, interests: [...values.interests, trimmed] });
    }
    setCustomInterest("");
  }

  function handleFormSubmit(e: FormEvent) {
    e.preventDefault();
    if (!values.destination.trim()) return;
    onSubmit({
      ...values,
      travelMode: values.travelMode ?? "TRANSIT",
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
              onClick={() => onChange(preset.values)}
              className="flex w-full items-center justify-center rounded-xl border border-white/10 bg-[#0B0D10] px-2.5 py-2 text-center text-xs font-medium text-[#CBD5E1] transition hover:border-sky-400/40 hover:bg-sky-500/10 hover:text-[#F8FAFC] disabled:opacity-50"
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {/* Destination & Days */}
      <div className="grid grid-cols-[minmax(0,1fr)_84px] gap-2.5">
        <label className="space-y-1.5">
          <span className="block text-xs font-medium text-[#CBD5E1]">
            Destination
          </span>
          <input
            type="text"
            required
            value={values.destination}
            onChange={(e) =>
              onChange({ ...values, destination: e.target.value })
            }
            placeholder="e.g., Cluj-Napoca"
            className="w-full rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-2 text-sm text-[#F8FAFC] placeholder-[#64748B] focus:border-sky-400 focus:outline-none"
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
                : Math.min(7, Math.max(1, parsed));
              onChange({ ...values, days: clamped });
            }}
            className="w-full rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-2 text-sm text-[#F8FAFC] focus:border-sky-400 focus:outline-none"
          />
        </label>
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

      {/* Interests */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className="font-medium text-[#CBD5E1]">Interests</span>
          <span className="text-[#94A3B8]">
            {values.interests.length} selected
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {INTEREST_OPTIONS.map((interest) => {
            const selected = values.interests.includes(interest);
            return (
              <button
                key={interest}
                type="button"
                onClick={() => toggleInterest(interest)}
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
        </div>

        <div className="flex gap-1.5 pt-1">
          <input
            type="text"
            value={customInterest}
            onChange={(e) => setCustomInterest(e.target.value)}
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
      </div>

      {/* Notes */}
      <label className="block space-y-1.5">
        <span className="block text-xs font-medium text-[#CBD5E1]">
          Notes (optional)
        </span>
        <input
          type="text"
          value={values.notes}
          onChange={(e) => onChange({ ...values, notes: e.target.value })}
          placeholder="e.g., vegetarian friendly, avoid long queues"
          className="w-full rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-2 text-xs text-[#F8FAFC] placeholder-[#64748B] focus:border-sky-400 focus:outline-none"
        />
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
