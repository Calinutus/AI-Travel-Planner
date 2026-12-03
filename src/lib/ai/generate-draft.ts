import { getEnv } from "@/lib/env";
import {
  AIDraftItinerarySchema,
  type AIDraftItinerary,
  type TripRequest,
} from "@/lib/schemas/itinerary";

export interface EnrichedDraftStop {
  title: string;
  venueName: string;
  streetOrArea: string;
  searchQuery: string;
  fallbackSearchQuery: string;
  neighborhood: string;
  category:
    | "landmark"
    | "museum"
    | "food"
    | "cafe"
    | "park"
    | "neighborhood"
    | "nightlife"
    | "shopping";
  timeSlot: "morning" | "lunch" | "afternoon" | "dinner" | "evening";
  suggestedStartTime: string;
  durationMinutes: number;
  rationale: string;
}

export interface EnrichedDraftDay {
  dayNumber: number;
  theme: string;
  neighborhoodFocus: string;
  stops: EnrichedDraftStop[];
}

export interface EnrichedDraftItinerary extends AIDraftItinerary {
  days: EnrichedDraftDay[];
}

const ALLOWED_CATEGORIES = new Set([
  "landmark",
  "museum",
  "food",
  "cafe",
  "park",
  "neighborhood",
  "nightlife",
  "shopping",
]);

const ALLOWED_TIME_SLOTS = new Set([
  "morning",
  "lunch",
  "afternoon",
  "dinner",
  "evening",
]);

const GENERIC_PATTERNS = [
  /^(local|traditional|historic|charming|cozy|popular|famous)\s+(restaurant|cafe|café|bar|pub|club|bistro|market|park|museum|hotel|shop|old town|city center)$/i,
  /^(jazz\s*&\s*blues\s*club|local\s*restaurant|historic\s*old\s*town|street\s*food\s*stall|artisan\s*coffee\s*shop)$/i,
];

export function isGenericVenueName(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length < 3) return true;
  return GENERIC_PATTERNS.some((rx) => rx.test(trimmed));
}

export function resolvePrimaryCity(destination: string): string {
  const normalized = destination.trim();
  if (/^mure[șşs](\s+county)?$/i.test(normalized)) {
    return "Târgu Mureș";
  }
  return normalized.split(",")[0]?.trim() || normalized;
}

function normalizeCategory(
  rawCategory: unknown
): EnrichedDraftStop["category"] {
  const cat =
    typeof rawCategory === "string" ? rawCategory.trim().toLowerCase() : "";
  if (ALLOWED_CATEGORIES.has(cat)) {
    return cat as EnrichedDraftStop["category"];
  }
  if (
    cat.includes("restaur") ||
    cat.includes("eat") ||
    cat.includes("dining") ||
    cat.includes("bistro")
  ) {
    return "food";
  }
  if (cat.includes("coffee") || cat.includes("bakery") || cat.includes("tea")) {
    return "cafe";
  }
  if (cat.includes("gallery") || cat.includes("exhibit")) {
    return "museum";
  }
  if (cat.includes("garden") || cat.includes("trail") || cat.includes("nature")) {
    return "park";
  }
  if (
    cat.includes("district") ||
    cat.includes("quarter") ||
    cat.includes("area") ||
    cat.includes("square")
  ) {
    return "neighborhood";
  }
  if (
    cat.includes("bar") ||
    cat.includes("pub") ||
    cat.includes("club") ||
    cat.includes("lounge")
  ) {
    return "nightlife";
  }
  if (cat.includes("market") || cat.includes("store") || cat.includes("boutique")) {
    return "shopping";
  }
  return "landmark";
}

function normalizeTimeSlot(rawSlot: unknown): EnrichedDraftStop["timeSlot"] {
  const slot = typeof rawSlot === "string" ? rawSlot.trim().toLowerCase() : "";
  if (ALLOWED_TIME_SLOTS.has(slot)) {
    return slot as EnrichedDraftStop["timeSlot"];
  }
  if (
    slot.includes("morn") ||
    slot.includes("breakfast") ||
    slot.includes("brunch")
  ) {
    return "morning";
  }
  if (slot.includes("lunch") || slot.includes("midday")) {
    return "lunch";
  }
  if (slot.includes("dinner")) {
    return "dinner";
  }
  if (slot.includes("even") || slot.includes("night")) {
    return "evening";
  }
  return "afternoon";
}

function normalizeDraft(
  raw: unknown,
  destination: string
): { schemaInput: unknown; enriched: EnrichedDraftItinerary | null } {
  if (!raw || typeof raw !== "object") {
    return { schemaInput: raw, enriched: null };
  }

  const city = resolvePrimaryCity(destination);
  const obj = raw as {
    tripTitle?: unknown;
    summary?: unknown;
    days?: Array<{
      dayNumber?: unknown;
      theme?: unknown;
      neighborhoodFocus?: unknown;
      stops?: Array<Record<string, unknown>>;
    }>;
  };

  if (!Array.isArray(obj.days)) {
    return { schemaInput: raw, enriched: null };
  }

  const enrichedDays: EnrichedDraftDay[] = obj.days.map((day, dIdx) => {
    const dayNumber =
      typeof day.dayNumber === "number" ? day.dayNumber : dIdx + 1;
    const neighborhoodFocus =
      typeof day.neighborhoodFocus === "string" && day.neighborhoodFocus.trim()
        ? day.neighborhoodFocus.trim()
        : city;

    const stops: EnrichedDraftStop[] = Array.isArray(day.stops)
      ? day.stops.map((stop) => {
          const rawVenue =
            typeof stop.venueName === "string" && stop.venueName.trim()
              ? stop.venueName.trim()
              : typeof stop.title === "string" && stop.title.trim()
                ? stop.title.trim()
                : "";
          const venueName = rawVenue;
          const streetOrArea =
            typeof stop.streetOrArea === "string" && stop.streetOrArea.trim()
              ? stop.streetOrArea.trim()
              : typeof stop.neighborhood === "string" &&
                  stop.neighborhood.trim()
                ? stop.neighborhood.trim()
                : neighborhoodFocus;
          const category = normalizeCategory(stop.category);
          const timeSlot = normalizeTimeSlot(stop.timeSlot);
          const neighborhood =
            typeof stop.neighborhood === "string" && stop.neighborhood.trim()
              ? stop.neighborhood.trim()
              : streetOrArea;

          const searchQuery = `${venueName}, ${streetOrArea}, ${city}`;
          const fallbackSearchQuery =
            typeof stop.fallbackSearchQuery === "string" &&
            stop.fallbackSearchQuery.trim() &&
            !isGenericVenueName(stop.fallbackSearchQuery)
              ? stop.fallbackSearchQuery.trim()
              : `${category} in ${city}`;

          return {
            title: venueName || "Unverified Venue",
            venueName,
            streetOrArea,
            searchQuery,
            fallbackSearchQuery,
            neighborhood,
            category,
            timeSlot,
            suggestedStartTime:
              typeof stop.suggestedStartTime === "string" &&
              stop.suggestedStartTime.trim()
                ? stop.suggestedStartTime.trim()
                : "09:00",
            durationMinutes:
              typeof stop.durationMinutes === "number" &&
              stop.durationMinutes > 0
                ? stop.durationMinutes
                : 90,
            rationale:
              typeof stop.rationale === "string" && stop.rationale.trim()
                ? stop.rationale.trim()
                : `Specific ${category} destination in ${streetOrArea}, ${city}.`,
          };
        })
      : [];

    return {
      dayNumber,
      theme:
        typeof day.theme === "string" && day.theme.trim()
          ? day.theme.trim()
          : `Exploring ${neighborhoodFocus}`,
      neighborhoodFocus,
      stops,
    };
  });

  const schemaInput = {
    ...obj,
    days: enrichedDays.map((d) => ({
      dayNumber: d.dayNumber,
      theme: d.theme,
      neighborhoodFocus: d.neighborhoodFocus,
      stops: d.stops
        .filter((s) => s.venueName.length > 0)
        .map(
          ({
            venueName,
            searchQuery,
            category,
            timeSlot,
            suggestedStartTime,
            durationMinutes,
            rationale,
          }) => ({
            title: venueName,
            searchQuery,
            category,
            timeSlot,
            suggestedStartTime,
            durationMinutes,
            rationale,
          })
        ),
    })),
  };

  const parsedBase = AIDraftItinerarySchema.safeParse(schemaInput);
  if (!parsedBase.success) {
    return { schemaInput, enriched: null };
  }

  return {
    schemaInput,
    enriched: {
      ...parsedBase.data,
      days: enrichedDays,
    },
  };
}

function buildPrompt(request: TripRequest): string {
  const interestsText =
    request.interests.length > 0
      ? request.interests.join(", ")
      : "general highlights";
  const notesText = request.notes ? request.notes : "none";
  const resolvedCity = resolvePrimaryCity(request.destination);

  return [
    `Create a ${request.days}-day travel itinerary for ${request.destination} (primary city center: ${resolvedCity}).`,
    `Travel mode: ${request.travelMode}. Budget: ${request.budget}. Pace: ${request.pace}.`,
    `Interests: ${interestsText}.`,
    `Additional notes: ${notesText}.`,
    "STRICT RULE: You are FORBIDDEN from outputting generic category names or placeholders such as 'Jazz & Blues Club', 'Local Restaurant', 'Historic Old Town', 'Artisan Cafe', or 'City Park'.",
    `Every stop MUST be a named, real-world venue, restaurant, bar, landmark, museum, or park in ${resolvedCity} (or within the requested destination).`,
    "Provide:",
    '- "venueName": exact real-world name of the specific establishment or landmark',
    `- "streetOrArea": specific street address/avenue or central district in ${resolvedCity}`,
    `- "searchQuery": exact string formatted as "<venueName>, <streetOrArea>, ${resolvedCity}"`,
    `- "fallbackSearchQuery": a second distinct real-world venue in the same category and city ("<Backup Venue>, <Street/Area>, ${resolvedCity}")`,
    'Allowed category values: "landmark" | "museum" | "food" | "cafe" | "park" | "neighborhood" | "nightlife" | "shopping".',
    'Allowed timeSlot values: "morning" | "lunch" | "afternoon" | "dinner" | "evening".',
    "Return strictly valid JSON matching this structure:",
    JSON.stringify({
      tripTitle: "string",
      summary: "string",
      days: [
        {
          dayNumber: 1,
          theme: "string",
          neighborhoodFocus: "string",
          stops: [
            {
              venueName: "Palatul Culturii Târgu Mureș",
              streetOrArea: "Piața Trandafirilor",
              searchQuery: `Palatul Culturii Târgu Mureș, Piața Trandafirilor, ${resolvedCity}`,
              fallbackSearchQuery: `Cetatea Medievală Târgu Mureș, Strada Cetății, ${resolvedCity}`,
              neighborhood: "Centru",
              category: "landmark",
              timeSlot: "morning",
              suggestedStartTime: "09:30",
              durationMinutes: 90,
              rationale: "string",
            },
          ],
        },
      ],
    }),
  ].join("\n");
}

export async function generateDraftItinerary(
  request: TripRequest
): Promise<EnrichedDraftItinerary> {
  const env = getEnv();
  const apiKey = env.GEMINI_API_KEY ?? env.OPENAI_API_KEY;
  if (!apiKey) {
    throw new Error("Missing GEMINI_API_KEY in environment configuration");
  }

  const useGeminiEndpoint = Boolean(env.GEMINI_API_KEY);
  const endpoint = useGeminiEndpoint
    ? "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions"
    : "https://api.openai.com/v1/chat/completions";
  const model = useGeminiEndpoint ? "gemini-3.5-flash-lite" : "gpt-4o-mini";

  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: { type: "json_object" },
      messages: [
        {
          role: "system",
          content:
            "You are a precise travel planner. Never output generic category names like 'Jazz & Blues Club' or 'Local Restaurant'; always output real, named establishments and landmarks with exact street/area details.",
        },
        {
          role: "user",
          content: buildPrompt(request),
        },
      ],
    }),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`LLM API error (${response.status}): ${errorBody}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content;

  if (!rawContent) {
    throw new Error("LLM returned an empty response");
  }

  const parsedJson: unknown = JSON.parse(rawContent);
  const { schemaInput, enriched } = normalizeDraft(parsedJson, request.destination);
  const validated = AIDraftItinerarySchema.safeParse(schemaInput);

  if (!validated.success || !enriched) {
    throw new Error(
      `AI draft failed schema validation: ${JSON.stringify(validated.error?.flatten())}`
    );
  }

  return enriched;
}