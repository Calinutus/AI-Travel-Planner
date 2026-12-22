import type { Pace } from "@/lib/schemas/itinerary";

export interface DayTimeWindow {
  dayNumber: number;
  startTime?: string;
  endTime?: string;
}

export type WindowSource =
  | "explicit"
  | "start-inferred"
  | "end-inferred"
  | "default";

export interface ResolvedDayTimeWindow {
  dayNumber: number;
  startTime: string;
  endTime: string;
  availableMinutes: number;
  source: WindowSource;
  isCustom: boolean;
}

const HHMM_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

export function parseHhMm(value: string | undefined): number | null {
  if (!value) return null;
  const trimmed = value.trim();
  const match = HHMM_REGEX.exec(trimmed);
  if (!match) return null;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(minutes)) return null;
  return hours * 60 + minutes;
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, Math.round(totalMinutes)));
  const h = Math.floor(clamped / 60);
  const m = clamped % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function sanitizeTimeInput(raw: string): string {
  const cleaned = raw.replace(/[^0-9:]/g, "");
  return cleaned.slice(0, 5);
}

export function normalizeTimeOnBlur(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (!trimmed) return "";

  if (HHMM_REGEX.test(trimmed)) {
    return trimmed;
  }

  const digits = trimmed.replace(/\D/g, "");
  if (digits.length === 3) {
    const h = Number(digits.slice(0, 1));
    const m = Number(digits.slice(1, 3));
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }
  if (digits.length === 4) {
    const h = Number(digits.slice(0, 2));
    const m = Number(digits.slice(2, 4));
    if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }

  return trimmed;
}

export function defaultWindowForPace(pace: Pace): {
  startTime: string;
  endTime: string;
} {
  if (pace === "relaxed") return { startTime: "10:00", endTime: "18:00" };
  if (pace === "packed") return { startTime: "08:30", endTime: "21:00" };
  return { startTime: "09:30", endTime: "19:30" };
}

function defaultSpanMinutesForPace(pace: Pace): number {
  if (pace === "relaxed") return 480; // 8h
  if (pace === "packed") return 750; // 12.5h
  return 600; // 10h balanced
}

export function syncDayWindows(
  existing: DayTimeWindow[] | undefined,
  daysCount: number
): DayTimeWindow[] {
  const safeCount = Math.max(1, Math.min(14, Math.round(daysCount || 1)));
  const list = existing ?? [];
  return Array.from({ length: safeCount }, (_, idx) => {
    const dayNumber = idx + 1;
    const match =
      list.find((item) => item.dayNumber === dayNumber) ?? list[idx];
    return {
      dayNumber,
      startTime: match?.startTime ?? "",
      endTime: match?.endTime ?? "",
    };
  });
}

export function resolveDayTimeWindowSafe(
  entry: DayTimeWindow | undefined,
  pace: Pace,
  dayNumber: number
): ResolvedDayTimeWindow {
  const fallback = defaultWindowForPace(pace);
  const span = defaultSpanMinutesForPace(pace);
  const startParsed = parseHhMm(entry?.startTime);
  const endParsed = parseHhMm(entry?.endTime);

  if (startParsed !== null && endParsed !== null && endParsed > startParsed) {
    return {
      dayNumber,
      startTime: formatMinutesToHHMM(startParsed),
      endTime: formatMinutesToHHMM(endParsed),
      availableMinutes: Math.max(30, endParsed - startParsed),
      source: "explicit",
      isCustom: true,
    };
  }

  if (startParsed !== null && endParsed === null) {
    const inferredEnd = Math.min(23 * 60 + 30, startParsed + span);
    return {
      dayNumber,
      startTime: formatMinutesToHHMM(startParsed),
      endTime: formatMinutesToHHMM(inferredEnd),
      availableMinutes: Math.max(30, inferredEnd - startParsed),
      source: "start-inferred",
      isCustom: true,
    };
  }

  if (startParsed === null && endParsed !== null) {
    const inferredStart = Math.max(6 * 60, endParsed - span);
    return {
      dayNumber,
      startTime: formatMinutesToHHMM(inferredStart),
      endTime: formatMinutesToHHMM(endParsed),
      availableMinutes: Math.max(30, endParsed - inferredStart),
      source: "end-inferred",
      isCustom: true,
    };
  }

  const startMin = parseHhMm(fallback.startTime) ?? 570;
  const endMin = parseHhMm(fallback.endTime) ?? 1170;
  return {
    dayNumber,
    startTime: formatMinutesToHHMM(startMin),
    endTime: formatMinutesToHHMM(endMin),
    availableMinutes: Math.max(30, endMin - startMin),
    source: "default",
    isCustom: false,
  };
}

export function validateDayWindowPair(
  entry: DayTimeWindow | undefined,
  dayNumber: number
): string | null {
  if (!entry) return null;
  const startRaw = entry.startTime?.trim() ?? "";
  const endRaw = entry.endTime?.trim() ?? "";

  if (!startRaw && !endRaw) return null;

  const startMin = startRaw ? parseHhMm(startRaw) : null;
  if (startRaw && startMin === null) {
    return `Day ${dayNumber}: Start time must be 24-hour HH:MM.`;
  }

  const endMin = endRaw ? parseHhMm(endRaw) : null;
  if (endRaw && endMin === null) {
    return `Day ${dayNumber}: End time must be 24-hour HH:MM.`;
  }

  if (startMin !== null && endMin !== null && endMin <= startMin) {
    return `Day ${dayNumber}: End time must be after Start time.`;
  }

  return null;
}
