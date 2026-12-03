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
  "Nature",
  "Nightlife",
  "Shopping",
  "Museums",
  "Hidden Gems",
];

const SAMPLE_TRIPS: Array<{ label: string; values: TripFormValues }> = [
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
      travelMode: "WALKING",
      budget: "moderate",
      pace: "relaxed",
      interests: ["Food", "Hidden Gems", "Architecture", "Culture"],
      notes: "Scenic viewpoints and local pastéis de nata spots",
    },
  },
  {
    label: "2 Days in Rome",
    values: {
      destination: "Rome",
      days: 2,
      travelMode: "WALKING",
      budget: "moderate",
      pace: "packed",
      interests: ["Museums", "Culture", "Food"],
      notes: "",
    },
  },
];

const TRAVEL_MODES: Array<{ value: TravelMode; label: string }> = [
  { value: "TRANSIT", label: "Transit" },
  { value: "WALKING", label: "Walk" },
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

export function TripConfigurator({
  values,
  loading,
  hasItinerary,
  onChange,
  onSubmit,
}: TripConfiguratorProps) {
  const [customTag, setCustomTag] = useState("");
  const [mobileOpen, setMobileOpen] = useState(true);

  function toggleInterest(tag: string) {
    const exists = values.interests.some(
      (item) => item.toLowerCase() === tag.toLowerCase()
    );
    if (exists) {
      onChange({
        ...values,
        interests: values.interests.filter(
          (item) => item.toLowerCase() !== tag.toLowerCase()
        ),
      });
      return;
    }
    if (values.interests.length >= 8) return;
    onChange({ ...values, interests: [...values.interests, tag] });
  }

  function addCustomTag() {
    const cleaned = customTag.trim();
    if (!cleaned || values.interests.length >= 8) return;
    const exists = values.interests.some(
      (item) => item.toLowerCase() === cleaned.toLowerCase()
    );
    if (!exists) {
      onChange({ ...values, interests: [...values.interests, cleaned] });
    }
    setCustomTag("");
  }

  function handleTagKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter") {
      e.preventDefault();
      addCustomTag();
    }
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    onSubmit(values);
    if (hasItinerary) {
      setMobileOpen(false);
    }
  }

  const customSelected = values.interests.filter(
    (tag) => !PRESET_INTERESTS.some((p) => p.toLowerCase() === tag.toLowerCase())
  );

  return (
    <aside className="rounded-2xl border border-white/10 bg-[#13171E] p-5 shadow-xl shadow-black/20">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-[#F8FAFC]">
            Trip Setup
          </h2>
          <p className="text-xs text-[#94A3B8]">
            Configure destination, pace, and interests
          </p>
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#F8FAFC] hover:bg-white/10 lg:hidden"
        >
          {mobileOpen ? "Collapse" : "Edit Trip"}
        </button>
      </div>

      <div className={`${mobileOpen ? "mt-4 block" : "hidden"} lg:mt-4 lg:block`}>
        {/* Sample Trip Presets */}
        <div className="mb-4">
          <span className="block text-[11px] font-medium uppercase tracking-wider text-[#94A3B8]">
            Quick Presets
          </span>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {SAMPLE_TRIPS.map((sample) => (
              <button
                key={sample.label}
                type="button"
                disabled={loading}
                onClick={() => {
                  onChange(sample.values);
                  onSubmit(sample.values);
                }}
                className="rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-xs font-medium text-[#CBD5E1] transition hover:border-sky-400/40 hover:bg-sky-500/10 hover:text-[#F8FAFC] focus:outline-none focus:ring-2 focus:ring-sky-400/50 disabled:opacity-50"
              >
                {sample.label}
              </button>
            ))}
          </div>
        </div>

        <form onSubmit={handleFormSubmit} className="space-y-4">
          {/* Destination & Days */}
          <div className="grid grid-cols-3 gap-2.5">
            <label className="col-span-2 flex flex-col gap-1.5 text-xs font-medium text-[#CBD5E1]">
              Destination
              <input
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={values.destination}
                onChange={(e) =>
                  onChange({ ...values, destination: e.target.value })
                }
                placeholder="e.g., Kyoto"
                className="rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/30"
              />
            </label>

            <label className="flex flex-col gap-1.5 text-xs font-medium text-[#CBD5E1]">
              Days (1–7)
              <input
                type="number"
                min={1}
                max={7}
                required
                value={values.days}
                onChange={(e) =>
                  onChange({
                    ...values,
                    days: Math.min(7, Math.max(1, Number(e.target.value) || 1)),
                  })
                }
                className="rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-2 text-sm text-[#F8FAFC] focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/30"
              />
            </label>
          </div>

          {/* Travel Mode Segmented Control */}
          <div>
            <span className="block text-xs font-medium text-[#CBD5E1]">
              Travel Mode
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#0B0D10] p-1">
              {TRAVEL_MODES.map((mode) => {
                const active = values.travelMode === mode.value;
                return (
                  <button
                    key={mode.value}
                    type="button"
                    onClick={() =>
                      onChange({ ...values, travelMode: mode.value })
                    }
                    className={`rounded-lg py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
                      active
                        ? "bg-sky-500 text-slate-950 shadow-sm"
                        : "text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {mode.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Pace Segmented Control */}
          <div>
            <span className="block text-xs font-medium text-[#CBD5E1]">Pace</span>
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#0B0D10] p-1">
              {PACES.map((item) => {
                const active = values.pace === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => onChange({ ...values, pace: item.value })}
                    className={`rounded-lg py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
                      active
                        ? "bg-sky-500 text-slate-950 shadow-sm"
                        : "text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Budget Segmented Control */}
          <div>
            <span className="block text-xs font-medium text-[#CBD5E1]">
              Budget
            </span>
            <div className="mt-1.5 grid grid-cols-3 gap-1 rounded-xl border border-white/10 bg-[#0B0D10] p-1">
              {BUDGETS.map((item) => {
                const active = values.budget === item.value;
                return (
                  <button
                    key={item.value}
                    type="button"
                    onClick={() => onChange({ ...values, budget: item.value })}
                    className={`rounded-lg py-1.5 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
                      active
                        ? "bg-sky-500 text-slate-950 shadow-sm"
                        : "text-[#94A3B8] hover:text-[#F8FAFC]"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Interests Pills */}
          <div>
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#CBD5E1]">
                Interests
              </span>
              <span className="text-[11px] text-[#94A3B8]">
                {values.interests.length}/8 selected
              </span>
            </div>

            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {PRESET_INTERESTS.map((interest) => {
                const selected = values.interests.some(
                  (i) => i.toLowerCase() === interest.toLowerCase()
                );
                return (
                  <button
                    key={interest}
                    type="button"
                    onClick={() => toggleInterest(interest)}
                    className={`rounded-full border px-2.5 py-1 text-xs font-medium transition focus:outline-none focus:ring-2 focus:ring-sky-400/50 ${
                      selected
                        ? "border-sky-400/60 bg-sky-500/20 text-sky-200"
                        : "border-white/10 bg-[#0B0D10] text-[#94A3B8] hover:border-white/20 hover:text-[#F8FAFC]"
                    }`}
                  >
                    {selected ? `✓ ${interest}` : interest}
                  </button>
                );
              })}

              {customSelected.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => toggleInterest(tag)}
                  className="rounded-full border border-sky-400/60 bg-sky-500/20 px-2.5 py-1 text-xs font-medium text-sky-200 transition hover:bg-sky-500/30"
                >
                  ✓ {tag} ×
                </button>
              ))}
            </div>

            <div className="mt-2 flex gap-1.5">
              <input
                type="text"
                maxLength={40}
                value={customTag}
                onChange={(e) => setCustomTag(e.target.value)}
                onKeyDown={handleTagKeyDown}
                placeholder="Add custom interest..."
                className="min-w-0 flex-1 rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-1.5 text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/30"
              />
              <button
                type="button"
                onClick={addCustomTag}
                disabled={!customTag.trim() || values.interests.length >= 8}
                className="rounded-xl border border-white/10 bg-white/5 px-3 py-1.5 text-xs font-medium text-[#F8FAFC] hover:bg-white/10 disabled:opacity-40"
              >
                Add
              </button>
            </div>
          </div>

          {/* Notes */}
          <label className="flex flex-col gap-1.5 text-xs font-medium text-[#CBD5E1]">
            Notes (optional)
            <input
              type="text"
              maxLength={400}
              value={values.notes}
              onChange={(e) => onChange({ ...values, notes: e.target.value })}
              placeholder="e.g., vegetarian friendly, avoid long queues"
              className="rounded-xl border border-white/10 bg-[#0B0D10] px-3 py-2 text-sm text-[#F8FAFC] placeholder:text-[#64748B] focus:border-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-400/30"
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-sky-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-sm transition hover:bg-sky-400 focus:outline-none focus:ring-2 focus:ring-sky-300 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {loading ? "Generating Itinerary..." : "Generate Itinerary"}
          </button>
        </form>
      </div>
    </aside>
  );
}