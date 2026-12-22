"use client";

import { useEffect, useState } from "react";
import type { Pace } from "@/lib/schemas/itinerary";
import {
  normalizeTimeOnBlur,
  resolveDayTimeWindowSafe,
  sanitizeTimeInput,
  syncDayWindows,
  validateDayWindowPair,
  type DayTimeWindow,
} from "@/lib/day-windows";

interface DailyHoursPanelProps {
  days: number;
  pace: Pace;
  windows: DayTimeWindow[];
  disabled?: boolean;
  onChange: (nextWindows: DayTimeWindow[]) => void;
  onValidationChange?: (error: string | null) => void;
}

export function DailyHoursPanel({
  days,
  pace,
  windows,
  disabled = false,
  onChange,
  onValidationChange,
}: DailyHoursPanelProps) {
  const [collapsed, setCollapsed] = useState(false);

  const synced = syncDayWindows(windows, days);

  const errors = synced.map((w, idx) => validateDayWindowPair(w, idx + 1));
  const firstError = errors.find((e): e is string => Boolean(e)) ?? null;

  useEffect(() => {
    onValidationChange?.(firstError);
  }, [firstError, onValidationChange]);

  function updateDay(
    dayNumber: number,
    patch: Partial<Pick<DayTimeWindow, "startTime" | "endTime">>
  ) {
    const next = synced.map((item) =>
      item.dayNumber === dayNumber
        ? {
            ...item,
            startTime:
              patch.startTime !== undefined ? patch.startTime : item.startTime,
            endTime: patch.endTime !== undefined ? patch.endTime : item.endTime,
          }
        : item
    );
    onChange(next);
  }

  function handleCopyDay1ToAll() {
    const day1 = synced[0];
    if (!day1) return;
    const next = synced.map((item) => ({
      ...item,
      startTime: day1.startTime ?? "",
      endTime: day1.endTime ?? "",
    }));
    onChange(next);
  }

  function handleResetAll() {
    const next = synced.map((item) => ({
      ...item,
      startTime: "",
      endTime: "",
    }));
    onChange(next);
  }

  return (
    <section
      aria-label="Daily Hours"
      className="rounded-2xl border border-white/[0.08] bg-[#0E131B] p-4 shadow-[inset_0_1px_0_0_rgba(255,255,255,0.05)]"
    >
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          className="flex items-center gap-1.5 text-sm font-semibold text-[#F8FAFC] hover:text-sky-300"
        >
          <span className="text-xs text-[#94A3B8]">
            {collapsed ? "▸" : "▾"}
          </span>
          <span>Daily Hours</span>
        </button>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={disabled}
            onClick={handleCopyDay1ToAll}
            className="rounded-lg border border-white/[0.08] bg-[#131A24] px-2.5 py-1 text-[11px] font-medium text-[#CBD5E1] transition-colors hover:border-sky-400/40 hover:text-white disabled:opacity-50"
          >
            Copy to all
          </button>
          <button
            type="button"
            disabled={disabled}
            onClick={handleResetAll}
            className="rounded-lg border border-white/[0.08] bg-[#131A24] px-2.5 py-1 text-[11px] font-medium text-[#94A3B8] transition-colors hover:border-white/20 hover:text-white disabled:opacity-50"
          >
            Reset
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="mt-3 space-y-2.5">
          {synced.map((win, idx) => {
            const resolved = resolveDayTimeWindowSafe(win, pace, win.dayNumber);
            const rowError = errors[idx] ?? null;

            return (
              <div
                key={win.dayNumber}
                className={`rounded-xl border p-3 transition-colors ${
                  rowError
                    ? "border-red-400/40 bg-red-500/[0.06]"
                    : "border-white/[0.07] bg-[#131A24]"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#F8FAFC]">
                    Day {win.dayNumber}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      disabled={disabled}
                      aria-label={`Day ${win.dayNumber} Start`}
                      placeholder={resolved.startTime}
                      value={win.startTime ?? ""}
                      onChange={(e) =>
                        updateDay(win.dayNumber, {
                          startTime: sanitizeTimeInput(e.target.value),
                        })
                      }
                      onBlur={(e) =>
                        updateDay(win.dayNumber, {
                          startTime: normalizeTimeOnBlur(e.target.value),
                        })
                      }
                      className="w-[68px] rounded-lg border border-white/[0.08] bg-[#070B10] px-2 py-1 text-center font-mono text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-sky-400/50 focus:outline-none disabled:opacity-50"
                    />
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={5}
                      disabled={disabled}
                      aria-label={`Day ${win.dayNumber} End`}
                      placeholder={resolved.endTime}
                      value={win.endTime ?? ""}
                      onChange={(e) =>
                        updateDay(win.dayNumber, {
                          endTime: sanitizeTimeInput(e.target.value),
                        })
                      }
                      onBlur={(e) =>
                        updateDay(win.dayNumber, {
                          endTime: normalizeTimeOnBlur(e.target.value),
                        })
                      }
                      className="w-[68px] rounded-lg border border-white/[0.08] bg-[#070B10] px-2 py-1 text-center font-mono text-xs text-[#F8FAFC] placeholder:text-[#64748B] focus:border-sky-400/50 focus:outline-none disabled:opacity-50"
                    />
                  </div>
                </div>

                <div className="mt-2 flex items-center justify-between font-mono text-[11px] text-[#94A3B8]">
                  <span>
                    {resolved.startTime}–{resolved.endTime}
                  </span>
                  <span>{resolved.availableMinutes}m</span>
                </div>

                {rowError && (
                  <p className="mt-1.5 text-[11px] text-red-300">{rowError}</p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
