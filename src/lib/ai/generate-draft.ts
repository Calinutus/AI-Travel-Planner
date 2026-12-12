import { getEnv } from "@/lib/env";
import {
  AIDraftItinerarySchema,
  normalizeWhitespace,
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

const STRICT_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["tripTitle", "summary", "days"],
  properties: {
    tripTitle: { type: "string" },
    summary: { type: "string" },
    days: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["dayNumber", "theme", "neighborhoodFocus", "stops"],
        properties: {
          dayNumber: { type: "integer" },
          theme: { type: "string" },
          neighborhoodFocus: { type: "string" },
          stops: {
            type: "array",
            items: {
              type: "object",
              additionalProperties: false,
              required: [
                "venueName",
                "streetOrArea",
                "searchQuery",
                "fallbackSearchQuery",
                "neighborhood",
                "category",
                "timeSlot",
                "suggestedStartTime",
                "durationMinutes",
                "rationale",
              ],
              properties: {
                venueName: { type: "string" },
                streetOrArea: { type: "string" },
                searchQuery: { type: "string" },
                fallbackSearchQuery: { type: "string" },
                neighborhood: { type: "string" },
                category: {
                  type: "string",
                  enum: [
                    "landmark",
                    "museum",
                    "food",
                    "cafe",
                    "park",
                    "neighborhood",
                    "nightlife",
                    "shopping",
                  ],
                },
                timeSlot: {
                  type: "string",
                  enum: ["morning", "lunch", "afternoon", "dinner", "evening"],
                },
                suggestedStartTime: { type: "string" },
                durationMinutes: { type: "integer" },
                rationale: { type: "string" },
              },
            },
          },
        },
      },
    },
  },
} as const;

export function isGenericVenueName(name: string): boolean {
  const trimmed = name.trim();
  if (trimmed.length < 3) return true;
  return GENERIC_PATTERNS.some((rx) => rx.test(trimmed));
}

export function resolvePrimaryCity(destination: string): string {
  const cleaned = normalizeWhitespace(destination);
  if (/^mure[șşs](\s+county)?$/i.test(cleaned)) {
    return "Târgu Mureș";
  }
  return cleaned.split(",")[0]?.trim() || cleaned;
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

function normalizeStartTime(rawTime: unknown, stopIndex: number): string {
  if (typeof rawTime === "string") {
    const trimmed = rawTime.trim();
    const match = /^(\d{1,2}):(\d{2})$/.exec(trimmed);
    if (match?.[1] && match?.[2]) {
      const h = Math.min(23, Math.max(0, Number(match[1])));
      const m = Math.min(59, Math.max(0, Number(match[2])));
      return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
    }
  }
  const defaults = ["09:30", "11:30", "14:00", "16:30", "19:00", "21:00"];
  return defaults[stopIndex] ?? "09:30";
}

function unwrapCandidatePayload(
  raw: unknown,
  destination: string
): Record<string, unknown> | null {
  const city = resolvePrimaryCity(destination);

  if (Array.isArray(raw)) {
    return {
      tripTitle: `${city} Travel Itinerary`,
      summary: `Day-by-day itinerary exploring ${city}.`,
      days: raw,
    };
  }

  if (!raw || typeof raw !== "object") {
    return null;
  }

  const obj = raw as Record<string, unknown>;
  const wrapped = obj.itinerary ?? obj.plan ?? obj.data;

  if (Array.isArray(wrapped)) {
    return {
      tripTitle:
        typeof obj.tripTitle === "string" && obj.tripTitle.trim()
          ? obj.tripTitle.trim()
          : `${city} Travel Itinerary`,
      summary:
        typeof obj.summary === "string" && obj.summary.trim()
          ? obj.summary.trim()
          : `Day-by-day itinerary exploring ${city}.`,
      days: wrapped,
    };
  }

  if (wrapped && typeof wrapped === "object") {
    return wrapped as Record<string, unknown>;
  }

  return obj;
}

function normalizeDraft(
  raw: unknown,
  destination: string
): { schemaInput: unknown; enriched: EnrichedDraftItinerary | null } {
  const unwrapped = unwrapCandidatePayload(raw, destination);
  if (!unwrapped) {
    return { schemaInput: raw, enriched: null };
  }

  const city = resolvePrimaryCity(destination);
  const rawDays = Array.isArray(unwrapped.days)
    ? unwrapped.days
    : Array.isArray(unwrapped.itinerary)
      ? unwrapped.itinerary
      : null;

  if (!rawDays) {
    return { schemaInput: unwrapped, enriched: null };
  }

  const enrichedDays: EnrichedDraftDay[] = rawDays.map((dayItem, dIdx) => {
    const day =
      dayItem && typeof dayItem === "object"
        ? (dayItem as Record<string, unknown>)
        : {};
    const dayNumber =
      typeof day.dayNumber === "number" && Number.isFinite(day.dayNumber)
        ? Math.max(1, Math.min(7, Math.round(day.dayNumber)))
        : dIdx + 1;
    const neighborhoodFocus =
      typeof day.neighborhoodFocus === "string" && day.neighborhoodFocus.trim()
        ? normalizeWhitespace(day.neighborhoodFocus)
        : city;

    const rawStops = Array.isArray(day.stops) ? day.stops : [];
    const stops: EnrichedDraftStop[] = rawStops.map((stopItem, sIdx) => {
      const stop =
        stopItem && typeof stopItem === "object"
          ? (stopItem as Record<string, unknown>)
          : {};
      const venueName =
        typeof stop.venueName === "string" && stop.venueName.trim()
          ? normalizeWhitespace(stop.venueName)
          : typeof stop.title === "string" && stop.title.trim()
            ? normalizeWhitespace(stop.title)
            : "";
      const streetOrArea =
        typeof stop.streetOrArea === "string" && stop.streetOrArea.trim()
          ? normalizeWhitespace(stop.streetOrArea)
          : typeof stop.neighborhood === "string" && stop.neighborhood.trim()
            ? normalizeWhitespace(stop.neighborhood)
            : neighborhoodFocus;
      const category = normalizeCategory(stop.category);
      const timeSlot = normalizeTimeSlot(stop.timeSlot);
      const neighborhood =
        typeof stop.neighborhood === "string" && stop.neighborhood.trim()
          ? normalizeWhitespace(stop.neighborhood)
          : streetOrArea;

      const searchQuery =
        typeof stop.searchQuery === "string" && stop.searchQuery.trim().length >= 3
          ? normalizeWhitespace(stop.searchQuery)
          : `${venueName}, ${streetOrArea}, ${city}`;
      const fallbackSearchQuery =
        typeof stop.fallbackSearchQuery === "string" &&
        stop.fallbackSearchQuery.trim() &&
        !isGenericVenueName(stop.fallbackSearchQuery)
          ? normalizeWhitespace(stop.fallbackSearchQuery)
          : `${category} in ${city}`;

      const durationMinutes =
        typeof stop.durationMinutes === "number" &&
        Number.isFinite(stop.durationMinutes)
          ? Math.max(20, Math.min(360, Math.round(stop.durationMinutes)))
          : 90;

      const rawRationale =
        typeof stop.rationale === "string" && stop.rationale.trim()
          ? normalizeWhitespace(stop.rationale)
          : `Specific ${category} stop in ${streetOrArea}, ${city}.`;
      const rationale =
        rawRationale.length >= 10
          ? rawRationale.slice(0, 280)
          : `${rawRationale} (${category} in ${city}).`.slice(0, 280);

      return {
        title: venueName || "Unverified Venue",
        venueName,
        streetOrArea,
        searchQuery,
        fallbackSearchQuery,
        neighborhood,
        category,
        timeSlot,
        suggestedStartTime: normalizeStartTime(stop.suggestedStartTime, sIdx),
        durationMinutes,
        rationale,
      };
    });

    const themeRaw =
      typeof day.theme === "string" && day.theme.trim()
        ? normalizeWhitespace(day.theme)
        : `Exploring ${neighborhoodFocus}`;
    const theme =
      themeRaw.length >= 3 ? themeRaw.slice(0, 80) : `Day ${dayNumber} in ${city}`;

    return {
      dayNumber,
      theme,
      neighborhoodFocus: neighborhoodFocus.slice(0, 80),
      stops,
    };
  });

  const tripTitleRaw =
    typeof unwrapped.tripTitle === "string" && unwrapped.tripTitle.trim()
      ? normalizeWhitespace(unwrapped.tripTitle)
      : typeof unwrapped.title === "string" && unwrapped.title.trim()
        ? normalizeWhitespace(unwrapped.title)
        : `${city} Itinerary`;
  const tripTitle =
    tripTitleRaw.length >= 3
      ? tripTitleRaw.slice(0, 100)
      : `${city} Itinerary`;

  const summaryRaw =
    typeof unwrapped.summary === "string" && unwrapped.summary.trim()
      ? normalizeWhitespace(unwrapped.summary)
      : `Planned ${enrichedDays.length}-day itinerary around ${city}.`;
  const summary =
    summaryRaw.length >= 15
      ? summaryRaw.slice(0, 400)
      : `${summaryRaw} Tailored for ${city}.`.slice(0, 400);

  const schemaInput = {
    tripTitle,
    summary,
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

function buildSystemPrompt(notes?: string): string {
  const notesRules = notes?.trim()
    ? [
        `SPECIAL OPERATIONAL & PERSONAL CONSTRAINTS: "${notes.trim()}".`,
        "Treat these notes as strict, non-negotiable rules (such as dietary requirements, accessibility/step-free needs, crowd avoidance, or excluded venue categories).",
        "Operational constraints override default meal slots, standard pacing templates, and famous landmarks—never include venues that violate them.",
      ].join(" ")
    : "No special operational constraints provided.";

  return [
    "You are a precise travel planner. Always return a single top-level JSON object matching the required schema (never a top-level array).",
    "Use the user's selected interests as the thematic topics to curate venues around, while strictly obeying any operational or personal constraints in their notes.",
    "Never output generic category names or placeholders like 'Jazz & Blues Club', 'Local Restaurant', or 'Historic Old Town'; always output real, named establishments and landmarks with exact street/area details.",
    notesRules,
  ].join(" ");
}

function buildPrompt(request: TripRequest, retryReminder?: string): string {
  const interestsText =
    request.interests.length > 0
      ? request.interests.join(", ")
      : "general highlights";
  const notesText = request.notes?.trim() ? request.notes.trim() : "none";
  const resolvedCity = resolvePrimaryCity(request.destination);

  const lines = [
    `Create a ${request.days}-day travel itinerary for ${request.destination} (primary city center: ${resolvedCity}).`,
    `Travel mode: ${request.travelMode}. Budget: ${request.budget}. Pace: ${request.pace}.`,
    `Thematic Interests (topics to explore): ${interestsText}.`,
    `Special Notes & Constraints (HARD OPERATIONAL RULES): ${notesText}.`,
    "STRICT RULE: You are FORBIDDEN from outputting generic category names or placeholders such as 'Jazz & Blues Club', 'Local Restaurant', 'Historic Old Town', 'Artisan Cafe', or 'City Park'.",
    `Every stop MUST be a named, real-world venue, restaurant, bar, landmark, museum, or park in ${resolvedCity} (or within the requested destination).`,
    "Provide:",
    '- "venueName": exact real-world name of the specific establishment or landmark',
    `- "streetOrArea": specific street address/avenue or central district in ${resolvedCity}`,
    `- "searchQuery": exact string formatted as "<venueName>, <streetOrArea>, ${resolvedCity}"`,
    `- "fallbackSearchQuery": a second distinct real-world venue in the same category and city ("<Backup Venue>, <Street/Area>, ${resolvedCity}")`,
    'Allowed category values: "landmark" | "museum" | "food" | "cafe" | "park" | "neighborhood" | "nightlife" | "shopping".',
    'Allowed timeSlot values: "morning" | "lunch" | "afternoon" | "dinner" | "evening".',
    "Return strictly valid JSON as a single root object with keys tripTitle, summary, and days.",
  ];

  if (retryReminder) {
    lines.push("", `RETRY FORMAT REMINDER: ${retryReminder}`);
  }

  return lines.join("\n");
}

async function callDraftModel(
  endpoint: string,
  apiKey: string,
  model: string,
  request: TripRequest,
  retryReminder?: string
): Promise<unknown> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      response_format: {
        type: "json_schema",
        json_schema: {
          name: "draft_itinerary",
          strict: true,
          schema: STRICT_JSON_SCHEMA,
        },
      },
      messages: [
        {
          role: "system",
          content: buildSystemPrompt(request.notes),
        },
        {
          role: "user",
          content: buildPrompt(request, retryReminder),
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

  return JSON.parse(rawContent) as unknown;
}

export async function generateDraftItinerary(
  request: TripRequest
): Promise<EnrichedDraftItinerary> {
  const env = getEnv();
  const apiKey = env.OPENAI_API_KEY ?? env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error(
      "Missing OPENAI_API_KEY or GEMINI_API_KEY in environment configuration"
    );
  }

  const useOpenAiEndpoint = Boolean(env.OPENAI_API_KEY);
  const endpoint = useOpenAiEndpoint
    ? "https://api.openai.com/v1/chat/completions"
    : "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions";
  const model = useOpenAiEndpoint ? "gpt-4o-mini" : "gemini-3.5-flash-lite";

  const firstRaw = await callDraftModel(endpoint, apiKey, model, request);
  const firstNormalized = normalizeDraft(firstRaw, request.destination);
  const firstValidated = AIDraftItinerarySchema.safeParse(
    firstNormalized.schemaInput
  );

  if (firstValidated.success && firstNormalized.enriched) {
    return firstNormalized.enriched;
  }

  console.warn(
    "[GenerateDraft] First draft attempt failed validation, retrying once:",
    JSON.stringify(firstValidated.error?.flatten())
  );

  const retryRaw = await callDraftModel(
    endpoint,
    apiKey,
    model,
    request,
    "Your previous output failed validation. Return a single JSON object with { tripTitle, summary, days }, never a top-level array, and honor all operational rules in notes."
  );
  const retryNormalized = normalizeDraft(retryRaw, request.destination);
  const retryValidated = AIDraftItinerarySchema.safeParse(
    retryNormalized.schemaInput
  );

  if (!retryValidated.success || !retryNormalized.enriched) {
    const err = new Error(
      `AI draft failed schema validation: ${JSON.stringify(retryValidated.error?.flatten())}`
    );
    (err as Error & { statusCode?: number }).statusCode = 422;
    throw err;
  }

  return retryNormalized.enriched;
}
