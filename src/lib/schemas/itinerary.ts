import { z } from "zod";

export const TravelModeSchema = z.enum(["WALKING", "DRIVING", "TRANSIT"]);
export type TravelMode = z.infer<typeof TravelModeSchema>;

export const BudgetTierSchema = z.enum(["budget", "moderate", "luxury"]);
export type BudgetTier = z.infer<typeof BudgetTierSchema>;

export const PaceSchema = z.enum(["relaxed", "balanced", "packed"]);
export type Pace = z.infer<typeof PaceSchema>;

export const MAX_INTERESTS = 12;
export const MAX_NOTES_LENGTH = 200;

export const TIME_HHMM_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

const URL_OR_DOMAIN_REGEX =
  /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|ro|eu|co|ai|gov|edu)\b)/i;

const INTEREST_TAG_REGEX = /^[\p{L}\s&-]+$/u;
const DESTINATION_REGEX = /^[\p{L}\s'.,-]+$/u;
const CONTROL_CHARS_REGEX = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/;
const INJECTION_PATTERN_REGEX =
  /(<\s*\/?\s*(system|assistant|user|instruction)\s*>|```|\bignore\s+(all\s+)?(previous|prior|above)\s+instructions?\b)/i;

export function normalizeWhitespace(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function validateDestinationInput(raw: string): string | null {
  const cleaned = normalizeWhitespace(raw);
  if (cleaned.length < 2) {
    return "Destination must be at least 2 characters.";
  }
  if (cleaned.length > 60) {
    return "Destination must be 60 characters or fewer.";
  }
  const words = cleaned.split(" ").filter(Boolean);
  if (words.length > 5) {
    return "Destination must be 5 words or fewer.";
  }
  if (/^\d+$/.test(cleaned) || URL_OR_DOMAIN_REGEX.test(cleaned)) {
    return "Enter a valid city or region name (no URLs or pure numbers).";
  }
  if (!DESTINATION_REGEX.test(cleaned)) {
    return "Destination can only contain letters, spaces, hyphens, apostrophes, periods, or commas.";
  }
  return null;
}

export function validateInterestTag(
  raw: string,
  existingInterests: string[] = []
): string | null {
  const cleaned = normalizeWhitespace(raw);
  if (cleaned.length < 2 || cleaned.length > 25) {
    return "Interest tags must be 2 to 25 characters.";
  }
  const words = cleaned.split(" ").filter(Boolean);
  if (words.length < 1 || words.length > 3) {
    return "Interest tags must be 1 to 3 words.";
  }
  if (URL_OR_DOMAIN_REGEX.test(cleaned) || !INTEREST_TAG_REGEX.test(cleaned)) {
    return "Use letters, spaces, hyphens, or & only (no URLs or symbols).";
  }
  const isDuplicate = existingInterests.some(
    (item) => normalizeWhitespace(item).toLowerCase() === cleaned.toLowerCase()
  );
  if (isDuplicate) {
    return `"${cleaned}" is already selected.`;
  }
  return null;
}

export function sanitizeNotesInput(raw: string): string {
  return raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function validateNotesInput(raw: string | undefined): string | null {
  if (!raw || raw.trim().length === 0) return null;
  if (CONTROL_CHARS_REGEX.test(raw)) {
    return "Notes contain invalid control characters.";
  }
  const cleaned = sanitizeNotesInput(raw);
  if (cleaned.length > MAX_NOTES_LENGTH) {
    return `Special notes must be ${MAX_NOTES_LENGTH} characters or fewer.`;
  }
  if (URL_OR_DOMAIN_REGEX.test(cleaned)) {
    return "Links/URLs are not allowed in special notes.";
  }
  if (INJECTION_PATTERN_REGEX.test(cleaned)) {
    return "Special notes must be plain-text travel constraints only.";
  }
  return null;
}

const OptionalTimeHHMMSchema = z
  .string()
  .trim()
  .transform((val) => (val === "" ? undefined : val))
  .optional()
  .refine(
    (val) => val === undefined || TIME_HHMM_REGEX.test(val),
    "Time must be in 24-hour HH:MM format."
  );

export const DayTimeWindowSchema = z
  .object({
    dayNumber: z.number().int().min(1).max(7).optional(),
    startTime: OptionalTimeHHMMSchema,
    endTime: OptionalTimeHHMMSchema,
  })
  .refine(
    (entry) => {
      if (!entry.startTime || !entry.endTime) return true;
      return entry.endTime > entry.startTime;
    },
    { message: "End must be later than Start." }
  );
export type DayTimeWindowInput = z.infer<typeof DayTimeWindowSchema>;

export const InterestTagSchema = z
  .string()
  .transform(normalizeWhitespace)
  .superRefine((val, ctx) => {
    const err = validateInterestTag(val);
    if (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
    }
  });

export const TripRequestSchema = z.object({
  destination: z
    .string()
    .transform(normalizeWhitespace)
    .superRefine((val, ctx) => {
      const err = validateDestinationInput(val);
      if (err) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }
    }),
  days: z.number().int().min(1).max(7),
  travelMode: TravelModeSchema.default("TRANSIT"),
  budget: BudgetTierSchema,
  pace: PaceSchema,
  interests: z
    .array(InterestTagSchema)
    .max(MAX_INTERESTS, `Select up to ${MAX_INTERESTS} interests`)
    .superRefine((items, ctx) => {
      const seen = new Set<string>();
      for (const item of items) {
        const key = item.toLowerCase();
        if (seen.has(key)) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Duplicate interest: ${item}`,
          });
          return;
        }
        seen.add(key);
      }
    })
    .default([]),
  notes: z
    .string()
    .optional()
    .transform((val) => (val === undefined ? undefined : sanitizeNotesInput(val)))
    .superRefine((val, ctx) => {
      const err = validateNotesInput(val);
      if (err) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: err });
      }
    }),
  dayWindows: z.array(DayTimeWindowSchema).max(7).optional(),
});
export type TripRequest = z.infer<typeof TripRequestSchema>;

export const AIPlannedStopSchema = z.object({
  title: z.string().min(1),
  searchQuery: z.string().min(3),
  category: z.enum([
    "landmark",
    "museum",
    "food",
    "cafe",
    "park",
    "neighborhood",
    "nightlife",
    "shopping",
  ]),
  timeSlot: z.enum(["morning", "lunch", "afternoon", "dinner", "evening"]),
  suggestedStartTime: z
    .string()
    .regex(/^\d{2}:\d{2}$/, "Time must be in HH:MM format"),
  durationMinutes: z.number().int().min(20).max(360),
  rationale: z.string().min(10).max(280),
});
export type AIPlannedStop = z.infer<typeof AIPlannedStopSchema>;

export const AIPlannedDaySchema = z.object({
  dayNumber: z.number().int().min(1).max(7),
  theme: z.string().min(3).max(80),
  neighborhoodFocus: z.string().min(2).max(80),
  stops: z.array(AIPlannedStopSchema).min(1).max(6),
});
export type AIPlannedDay = z.infer<typeof AIPlannedDaySchema>;

export const AIDraftItinerarySchema = z.object({
  tripTitle: z.string().min(3).max(100),
  summary: z.string().min(15).max(400),
  days: z.array(AIPlannedDaySchema).min(1).max(7),
});
export type AIDraftItinerary = z.infer<typeof AIDraftItinerarySchema>;
