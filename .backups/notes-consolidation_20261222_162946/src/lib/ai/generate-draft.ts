import {
  AIDraftItinerarySchema,
  type AIDraftItinerary,
  type TripRequest,
} from "@/lib/schemas/itinerary";
import { resolveDayTimeWindowSafe, syncDayWindows, type DayTimeWindow } from "@/lib/day-windows";

const COUNTRY_TO_PRIMARY_CITY: Record<string, string> = {
  france: "Paris",
  italy: "Rome",
  spain: "Madrid",
  japan: "Tokyo",
  "united kingdom": "London",
  uk: "London",
  germany: "Berlin",
  portugal: "Lisbon",
  greece: "Athens",
  netherlands: "Amsterdam",
  romania: "Bucharest",
  "united states": "New York",
  usa: "New York",
};

const GENERIC_VENUE_PATTERNS = [
  /^local\s+(cafe|restaurant|museum|park|market|bar|shop|gallery|bakery|bistro)$/i,
  /^(a|the)\s+(nice|cozy|great|famous|popular|historic|traditional)\s+/i,
  /^(morning|afternoon|evening)\s+(walk|stroll|coffee|lunch|dinner|stop|visit)/i,
  /\b(stop\s*\d+|tbd|to be decided|various|multiple|exploring|free time)\b/i,
  /^(lunch|dinner|breakfast|brunch|coffee|dessert|sightseeing|shopping|nightlife)$/i,
];

const FALLBACK_CURATED_STOPS: Record<
  string,
  Array<{ title: string; query: string; neighborhood: string; category: "landmark" | "museum" | "food" | "cafe" | "park" | "neighborhood" }>
> = {
  Paris: [
    { title: "Jardin du Luxembourg", query: "Jardin du Luxembourg Paris", neighborhood: "Latin Quarter", category: "park" },
    { title: "Musée d'Orsay", query: "Musee d Orsay Paris", neighborhood: "Saint-Germain-des-Prés", category: "museum" },
    { title: "Café de Flore", query: "Cafe de Flore Paris", neighborhood: "Saint-Germain-des-Prés", category: "cafe" },
    { title: "Le Marais", query: "Le Marais Paris", neighborhood: "Le Marais", category: "neighborhood" },
  ],
  Rome: [
    { title: "Villa Borghese", query: "Villa Borghese Rome", neighborhood: "Centro Storico", category: "park" },
    { title: "Pantheon", query: "Pantheon Rome", neighborhood: "Centro Storico", category: "landmark" },
    { title: "Trastevere", query: "Trastevere Rome", neighborhood: "Trastevere", category: "neighborhood" },
  ],
  Tokyo: [
    { title: "Meiji Jingu Shrine", query: "Meiji Jingu Shrine Tokyo", neighborhood: "Shibuya", category: "landmark" },
    { title: "Shinjuku Gyoen", query: "Shinjuku Gyoen Tokyo", neighborhood: "Shinjuku", category: "park" },
    { title: "Yanaka Ginza", query: "Yanaka Ginza Tokyo", neighborhood: "Yanaka", category: "neighborhood" },
  ],
};

export function isGenericVenueName(name: string): boolean {
  const cleaned = name.trim();
  if (!cleaned || cleaned.length < 3) return true;
  return GENERIC_VENUE_PATTERNS.some((pattern) => pattern.test(cleaned));
}

export function resolvePrimaryCity(destination: string): string {
  const cleaned = destination.trim();
  if (!cleaned) return "Paris";
  const firstSegment = cleaned.split(",")[0]?.trim() ?? cleaned;
  const mapped = COUNTRY_TO_PRIMARY_CITY[firstSegment.toLowerCase()];
  return mapped ?? firstSegment;
}

function getTargetStopRange(
  windowMinutes: number,
  pace: TripRequest["pace"]
): { minStops: number; maxStops: number } {
  if (windowMinutes <= 150) return { minStops: 1, maxStops: 2 };
  if (windowMinutes <= 270) return { minStops: 2, maxStops: 3 };
  if (windowMinutes <= 420) {
    return pace === "packed"
      ? { minStops: 3, maxStops: 4 }
      : { minStops: 2, maxStops: 3 };
  }
  if (pace === "relaxed") return { minStops: 3, maxStops: 4 };
  if (pace === "packed") return { minStops: 4, maxStops: 6 };
  return { minStops: 3, maxStops: 5 };
}

function normalizeRequestWindows(windows: TripRequest["dayWindows"]): DayTimeWindow[] { return (windows ?? []).map((w, idx) => ({ dayNumber: typeof w.dayNumber === "number" ? w.dayNumber : idx + 1, startTime: w.startTime, endTime: w.endTime })); }

function buildFallbackDraft(request: TripRequest): AIDraftItinerary {
  const synced = syncDayWindows(normalizeRequestWindows(request.dayWindows), request.days);
  const interests =
    request.interests.length > 0 ? request.interests : ["Culture", "Food"];
  const primaryCity = resolvePrimaryCity(request.destination);
  const curated = FALLBACK_CURATED_STOPS[primaryCity] ?? [
    { title: `${primaryCity} Old Town`, query: `historic center ${primaryCity}`, neighborhood: "Historic Center", category: "neighborhood" as const },
    { title: `${primaryCity} Central Market`, query: `central market ${primaryCity}`, neighborhood: "City Center", category: "food" as const },
    { title: `${primaryCity} City Park`, query: `main park ${primaryCity}`, neighborhood: "City Center", category: "park" as const },
  ];

  return {
    tripTitle: `${primaryCity} ${request.days}-Day Itinerary`,
    summary: `Focused ${request.days}-day city guide for ${primaryCity} centered on ${interests.join(", ")}.`,
    days: synced.map((entry, idx) => {
      const dayNumber = idx + 1;
      const win = resolveDayTimeWindowSafe(entry, request.pace, dayNumber);
      const { maxStops } = getTargetStopRange(win.availableMinutes, request.pace);
      const count = Math.max(1, Math.min(maxStops, curated.length));
      const estimatedTransitPerLeg = request.travelMode === "DRIVING" ? 15 : 12;
      const totalTransit = Math.max(0, count - 1) * estimatedTransitPerLeg;
      const usableActivityMinutes = Math.max(45, win.availableMinutes - totalTransit);
      const perStopMinutes = Math.max(
        35,
        Math.min(120, Math.floor(usableActivityMinutes / count))
      );

      const primaryNeighborhood = curated[idx % curated.length]?.neighborhood ?? `${primaryCity} Center`;

      return {
        dayNumber,
        theme: `${primaryNeighborhood} Highlights`,
        neighborhoodFocus: primaryNeighborhood,
        stops: Array.from({ length: count }, (_, sIdx) => {
          const item = curated[(idx + sIdx) % curated.length]!;
          const interest = interests[(idx + sIdx) % interests.length] ?? "Culture";
          return {
            title: item.title,
            searchQuery: item.query,
            category: item.category,
            timeSlot:
              sIdx === 0 ? "morning" : sIdx === 1 ? "afternoon" : "evening",
            suggestedStartTime: win.startTime,
            durationMinutes: perStopMinutes,
            rationale: `Anchored in ${item.neighborhood}, ${primaryCity} for ${interest.toLowerCase()} discovery.`,
          };
        }),
      };
    }),
  };
}

export async function generateDraftItinerary(
  request: TripRequest
): Promise<AIDraftItinerary> {
  const apiKey = process.env.GEMINI_API_KEY;
  const primaryCity = resolvePrimaryCity(request.destination);
  const scopedRequest: TripRequest = {
    ...request,
    destination: primaryCity,
  };

  if (!apiKey) {
    return buildFallbackDraft(scopedRequest);
  }

  const synced = syncDayWindows(normalizeRequestWindows(scopedRequest.dayWindows), scopedRequest.days);
  const dayBudgets = synced.map((entry, idx) => {
    const dayNumber = idx + 1;
    const win = resolveDayTimeWindowSafe(entry, scopedRequest.pace, dayNumber);
    const range = getTargetStopRange(win.availableMinutes, scopedRequest.pace);
    return {
      dayNumber,
      startTime: win.startTime,
      endTime: win.endTime,
      windowMinutes: win.availableMinutes,
      targetStops: `${range.minStops}-${range.maxStops}`,
    };
  });

  const prompt = [
    `Create a JSON itinerary strictly inside ${primaryCity} (single city; NO cross-country or intercity hops) over ${scopedRequest.days} day(s).`,
    `Travel mode: ${scopedRequest.travelMode}. Budget: ${scopedRequest.budget}. Pace: ${scopedRequest.pace}.`,
    `Interests: ${scopedRequest.interests.join(", ") || "General sightseeing"}.`,
    scopedRequest.notes ? `Notes: ${scopedRequest.notes}` : "",
    "CLUSTERING & COPY RULES:",
    `- Keep every stop on a given day in ${primaryCity} and within the same neighborhood/district whenever possible.`,
    "- Use real venue/area names only; NEVER output placeholder titles like 'Stop 1' or budget/sizing boilerplate.",
    "- sum(durationMinutes) + sum(transitMinutes) for each day MUST stay within windowMinutes.",
    `Day budgets: ${JSON.stringify(dayBudgets)}`,
    'Return ONLY valid JSON matching {"tripTitle":string,"summary":string,"days":[{"dayNumber":number,"theme":string,"neighborhoodFocus":string,"stops":[{"title":string,"searchQuery":string,"category":"landmark"|"museum"|"food"|"cafe"|"park"|"neighborhood"|"nightlife"|"shopping","timeSlot":"morning"|"lunch"|"afternoon"|"dinner"|"evening","suggestedStartTime":string,"durationMinutes":number,"rationale":string}]}]}.',
  ]
    .filter(Boolean)
    .join("\n");

  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  try {
    const res = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contents: [{ parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: "application/json" },
      }),
    });

    if (!res.ok) {
      return buildFallbackDraft(scopedRequest);
    }

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };

    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
    const parsed = AIDraftItinerarySchema.safeParse(JSON.parse(rawText));
    if (!parsed.success) {
      return buildFallbackDraft(scopedRequest);
    }

    const normalizedDays = parsed.data.days.map((day, idx) => {
      const budget = dayBudgets[idx] ?? dayBudgets[dayBudgets.length - 1];
      const windowMinutes = budget?.windowMinutes ?? 480;
      const stopCount = Math.max(1, day.stops.length);
      const assumedTransit = Math.max(0, stopCount - 1) * 12;
      const rawSum = day.stops.reduce(
        (acc, s) => acc + Math.max(20, s.durationMinutes),
        0
      );
      const maxAllowedActivity = Math.max(30, windowMinutes - assumedTransit);
      const scale =
        rawSum > maxAllowedActivity ? maxAllowedActivity / rawSum : 1;

      return {
        ...day,
        stops: day.stops.map((stop) => ({
          ...stop,
          durationMinutes: Math.max(
            25,
            Math.round(Math.max(20, stop.durationMinutes) * scale)
          ),
        })),
      };
    });

    return {
      ...parsed.data,
      days: normalizedDays,
    };
  } catch {
    return buildFallbackDraft(scopedRequest);
  }
}
