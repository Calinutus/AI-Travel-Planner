import type {
  BudgetTier,
  Pace,
  TravelMode,
  TripRequest,
} from "@/lib/schemas/itinerary";
import type { DayTimeWindow } from "@/lib/day-windows";

export interface DraftStop {
  title: string;
  searchQuery: string;
  category: string;
  interestTag?: string;
  requiredNoteTag?: string;
  timeSlot: "morning" | "afternoon" | "evening";
  suggestedStartTime: string;
  durationMinutes: number;
  rationale: string;
}

export interface DraftDay {
  dayNumber: number;
  theme: string;
  neighborhoodFocus: string;
  stops: DraftStop[];
}

export interface DraftItinerary {
  tripTitle: string;
  summary: string;
  days: DraftDay[];
}

export interface ParsedNoteConstraints {
  raw: string;
  dietaryTags: string[];
  cuisineTags: string[];
  venueRequests: string[];
  excludedCategories: string[];
  allowsLodging: boolean;
  requiresFoodSpot: boolean;
  searchQueries: Array<{ tag: string; query: string; category: string }>;
}

export interface InterestTypePolicy {
  allowedTypes: string[];
  blockedTypes: string[];
  keywords: string[];
}

const LODGING_TYPES = new Set([
  "lodging",
  "hotel",
  "motel",
  "hostel",
  "guest_house",
  "bed_and_breakfast",
  "apartment_building",
  "apartment_complex",
  "condominium_complex",
  "real_estate_agency",
  "extended_stay_hotel",
  "resort_hotel",
]);

const JUNK_RETAIL_TYPES = new Set([
  "supermarket",
  "grocery_store",
  "hypermarket",
  "convenience_store",
]);

const LODGING_NAME_PATTERN =
  /\b(apartament|apartment|apt\.?|hotel|hostel|motel|airbnb|residences?|suites?|condo|real\s*estate|pension|guesthouse|bnb)\b/i;

const SUPERMARKET_NAME_PATTERN =
  /\b(carrefour|kaufland|lidl|auchan|penny|profi|mega\s*image|supermarket|hypermarket)\b/i;

const PARK_NAME_PATTERN =
  /\b(park|parcul|square|piata|piața|playground|monument|cemetery)\b/i;

const NIGHTLIFE_TYPES = new Set([
  "bar",
  "night_club",
  "pub",
  "wine_bar",
  "cocktail_bar",
  "brewery",
  "lounge",
]);

const MUSEUM_TYPES = new Set([
  "museum",
  "art_gallery",
  "cultural_center",
  "history_museum",
]);

const FOOD_TYPES = new Set([
  "restaurant",
  "cafe",
  "bakery",
  "bistro",
  "meal_takeaway",
  "meal_delivery",
  "vegan_restaurant",
  "vegetarian_restaurant",
]);

export const INTEREST_TYPE_POLICIES: Record<string, InterestTypePolicy> = {
  food: {
    allowedTypes: [...FOOD_TYPES],
    blockedTypes: [...LODGING_TYPES, ...JUNK_RETAIL_TYPES],
    keywords: ["restaurant", "bistro", "cafe"],
  },
  culture: {
    allowedTypes: [
      "tourist_attraction",
      "cultural_center",
      "performing_arts_theater",
      "church",
      "cathedral",
      "museum",
      "historic_site",
    ],
    blockedTypes: [...LODGING_TYPES, ...JUNK_RETAIL_TYPES],
    keywords: ["landmark", "cultural center", "historic"],
  },
  architecture: {
    allowedTypes: [
      "tourist_attraction",
      "church",
      "cathedral",
      "monument",
      "historical_landmark",
      "castle",
      "city_hall",
    ],
    blockedTypes: [...LODGING_TYPES, ...JUNK_RETAIL_TYPES],
    keywords: ["architecture", "historic building", "cathedral"],
  },
  museums: {
    allowedTypes: [...MUSEUM_TYPES],
    blockedTypes: [...LODGING_TYPES, ...JUNK_RETAIL_TYPES],
    keywords: ["museum", "gallery"],
  },
  nightlife: {
    allowedTypes: [...NIGHTLIFE_TYPES],
    blockedTypes: [
      ...LODGING_TYPES,
      ...JUNK_RETAIL_TYPES,
      "park",
      "cemetery",
      "museum",
      "church",
    ],
    keywords: ["cocktail bar", "pub", "wine bar", "lounge"],
  },
  "hidden gems": {
    allowedTypes: [
      "cafe",
      "book_store",
      "art_gallery",
      "wine_bar",
      "courtyard",
      "specialty_store",
      "tourist_attraction",
    ],
    blockedTypes: [...LODGING_TYPES, ...JUNK_RETAIL_TYPES],
    keywords: ["local spot", "courtyard", "independent"],
  },
};

export function resolvePrimaryCity(destination: string): string {
  const first = destination.split(",")[0]?.trim();
  return first && first.length > 0 ? first : destination.trim();
}

export function parseSpecialNotes(
  notes: string | undefined,
  destination: string
): ParsedNoteConstraints {
  const raw = (notes ?? "").trim();
  const lower = raw.toLowerCase();
  const city = resolvePrimaryCity(destination);

  const dietaryTags: string[] = [];
  if (/\bvegetarian\b/.test(lower)) dietaryTags.push("vegetarian");
  if (/\bvegan\b/.test(lower)) dietaryTags.push("vegan");
  if (/\bgluten[- ]?free\b/.test(lower)) dietaryTags.push("gluten-free");
  if (/\bhalal\b/.test(lower)) dietaryTags.push("halal");

  const cuisineMap: Array<[RegExp, string]> = [
    [/\basian\b/, "asian"],
    [/\bramen\b/, "ramen"],
    [/\bsushi\b/, "sushi"],
    [/\bthai\b/, "thai"],
    [/\bvietnamese\b/, "vietnamese"],
    [/\bindian\b/, "indian"],
    [/\bchinese\b/, "chinese"],
    [/\bjapanese\b/, "japanese"],
    [/\bkorean\b/, "korean"],
    [/\bmediterranean\b/, "mediterranean"],
    [/\bitalian\b/, "italian"],
  ];
  const cuisineTags = cuisineMap
    .filter(([rx]) => rx.test(lower))
    .map(([, tag]) => tag);

  const venueMap: Array<[RegExp, { tag: string; query: string; category: string }]> = [
    [
      /\bcoffee\b|\bespresso\b|\bcafe\b/,
      { tag: "coffee", query: `specialty coffee ${city}`, category: "cafe" },
    ],
    [
      /\brooftop\b/,
      { tag: "rooftop", query: `rooftop bar ${city}`, category: "nightlife" },
    ],
    [
      /\bcocktail\b/,
      { tag: "cocktail bar", query: `cocktail bar ${city}`, category: "nightlife" },
    ],
    [
      /\bbakery\b|\bpastry\b/,
      { tag: "bakery", query: `bakery ${city}`, category: "food" },
    ],
  ];
  const venueMatches = venueMap.filter(([rx]) => rx.test(lower));
  const venueRequests = venueMatches.map(([, m]) => m.tag);

  const excludedCategories: string[] = [];
  if (/\bno\s+museums?\b/.test(lower)) excludedCategories.push("museum");
  if (/\bno\s+nightlife\b|\bno\s+bars?\b/.test(lower)) {
    excludedCategories.push("nightlife");
  }

  const allowsLodging =
    /\b(hotel|hostel|apartment|apartament|accommodation|stay|lodging)\b/.test(
      lower
    );

  const queries: Array<{ tag: string; query: string; category: string }> = [];
  for (const diet of dietaryTags) {
    queries.push({
      tag: diet,
      query: `${diet} restaurant ${city}`,
      category: "food",
    });
  }
  for (const cuisine of cuisineTags) {
    queries.push({
      tag: cuisine,
      query: `${cuisine} restaurant ${city}`,
      category: "food",
    });
  }
  for (const [, m] of venueMatches) {
    queries.push({
      tag: m.tag,
      query: m.query,
      category: m.category,
    });
  }

  const deduped = Array.from(
    new Map(queries.map((q) => [q.tag, q])).values()
  );

  return {
    raw,
    dietaryTags,
    cuisineTags,
    venueRequests,
    excludedCategories,
    allowsLodging,
    requiresFoodSpot: dietaryTags.length > 0 || cuisineTags.length > 0,
    searchQueries: deduped,
  };
}

export function isDisallowedVenue(
  place: {
    displayName: string;
    types?: string[];
    primaryType?: string;
  },
  expectedCategory: string,
  allowsLodging: boolean
): { rejected: boolean; reason?: string } {
  const types = new Set<string>([
    ...(place.types ?? []),
    ...(place.primaryType ? [place.primaryType] : []),
  ]);

  if (!allowsLodging) {
    for (const t of types) {
      if (LODGING_TYPES.has(t)) {
        return { rejected: true, reason: `lodging type "${t}"` };
      }
    }
    if (LODGING_NAME_PATTERN.test(place.displayName)) {
      return { rejected: true, reason: "lodging name pattern" };
    }
  }

  for (const t of types) {
    if (JUNK_RETAIL_TYPES.has(t)) {
      return { rejected: true, reason: `supermarket/retail type "${t}"` };
    }
  }
  if (SUPERMARKET_NAME_PATTERN.test(place.displayName)) {
    return { rejected: true, reason: "supermarket name pattern" };
  }

  const catLower = expectedCategory.toLowerCase();
  if (catLower.includes("nightlife") || catLower.includes("bar")) {
    if (
      types.has("park") ||
      types.has("cemetery") ||
      PARK_NAME_PATTERN.test(place.displayName)
    ) {
      return { rejected: true, reason: "park/monument cannot satisfy nightlife" };
    }
  }

  return { rejected: false };
}

export function matchesPolicyForInterest(
  place: {
    displayName: string;
    types?: string[];
    primaryType?: string;
  },
  interest: string
): boolean {
  const key = interest.toLowerCase().trim();
  const policy = INTEREST_TYPE_POLICIES[key];
  if (!policy) return true;

  const types = new Set<string>([
    ...(place.types ?? []),
    ...(place.primaryType ? [place.primaryType] : []),
  ]);

  for (const blocked of policy.blockedTypes) {
    if (types.has(blocked)) return false;
  }

  if (key === "nightlife" && PARK_NAME_PATTERN.test(place.displayName)) {
    return false;
  }

  if (types.size === 0) return true;
  return policy.allowedTypes.some((allowed) => types.has(allowed));
}

export function buildVenueSpecificRationale(params: {
  venueName: string;
  neighborhood: string;
  city: string;
  category: string;
  pace?: Pace;
  matchedNoteTag?: string;
  interestTag?: string;
  formattedAddress?: string;
}): string {
  const {
    venueName,
    neighborhood,
    city,
    category,
    pace,
    matchedNoteTag,
    interestTag,
  } = params;

  if (matchedNoteTag) {
    return `${venueName} directly matches your special note for ${matchedNoteTag} dining in ${neighborhood}, ${city}.`;
  }

  const paceSuffix =
    pace === "relaxed"
      ? " with unhurried pacing"
      : pace === "packed"
        ? " in a tight, high-coverage slot"
        : "";

  const tag = (interestTag ?? category).toLowerCase();
  if (tag.includes("nightlife")) {
    return `${venueName} is an evening bar or lounge in ${neighborhood}, ${city} suited for after-hours drinks${paceSuffix}.`;
  }
  if (tag.includes("museum")) {
    return `${venueName} anchors your museum stop in ${neighborhood}, ${city} with curated exhibitions${paceSuffix}.`;
  }
  if (tag.includes("architecture")) {
    return `${venueName} highlights notable local architecture and built heritage in ${neighborhood}, ${city}${paceSuffix}.`;
  }
  if (tag.includes("food")) {
    return `${venueName} offers sit-down dining in ${neighborhood}, ${city} aligned with your food preferences${paceSuffix}.`;
  }
  if (tag.includes("hidden")) {
    return `${venueName} is a smaller, characterful stop in ${neighborhood}, ${city} beyond standard checklists${paceSuffix}.`;
  }
  return `${venueName} supports your ${tag} focus in ${neighborhood}, ${city}${paceSuffix}.`;
}

function defaultDurationForPace(pace: Pace, isFood: boolean): number {
  if (isFood) return pace === "packed" ? 50 : pace === "relaxed" ? 95 : 70;
  if (pace === "relaxed") return 110;
  if (pace === "packed") return 55;
  return 80;
}

function targetStopsPerDayForPace(pace: Pace): number {
  if (pace === "relaxed") return 3;
  if (pace === "packed") return 6;
  return 4;
}

function buildFallbackDraft(request: TripRequest): DraftItinerary {
  const city = resolvePrimaryCity(request.destination);
  const parsed = parseSpecialNotes(request.notes, city);
  const interests =
    request.interests.length > 0
      ? request.interests
      : ["Culture", "Architecture", "Food"];
  const stopsPerDay = targetStopsPerDayForPace(request.pace);
  const neighborhoods = [
    "Historic Center",
    "Old Town",
    "Schei & Citadel Quarter",
  ];

  const days: DraftDay[] = Array.from({ length: request.days }, (_, idx) => {
    const dayNumber = idx + 1;
    const neighborhoodFocus =
      neighborhoods[(dayNumber - 1) % neighborhoods.length]!;
    const stops: DraftStop[] = [];

    for (let s = 0; s < stopsPerDay; s++) {
      const interestTag = interests[(dayNumber + s - 1) % interests.length]!;
      const noteItem =
        s === 1 && parsed.searchQueries.length > 0
          ? parsed.searchQueries[(dayNumber - 1) % parsed.searchQueries.length]!
          : undefined;

      const isFood = Boolean(noteItem) || interestTag.toLowerCase() === "food";
      const searchQuery = noteItem
        ? noteItem.query
        : interestTag.toLowerCase() === "nightlife"
          ? `cocktail bar pub ${city}`
          : `${interestTag} ${city}`;

      const title = noteItem
        ? `${noteItem.tag[0]!.toUpperCase() + noteItem.tag.slice(1)} Spot in ${city}`
        : `${interestTag} Stop in ${neighborhoodFocus}`;

      stops.push({
        title,
        searchQuery,
        category: noteItem ? noteItem.category : interestTag.toLowerCase(),
        interestTag: noteItem ? "Food" : interestTag,
        requiredNoteTag: noteItem?.tag,
        timeSlot:
          s === 0 ? "morning" : s === stopsPerDay - 1 ? "evening" : "afternoon",
        suggestedStartTime: "09:30",
        durationMinutes: defaultDurationForPace(request.pace, isFood),
        rationale: buildVenueSpecificRationale({
          venueName: title,
          neighborhood: neighborhoodFocus,
          city,
          category: interestTag,
          pace: request.pace,
          matchedNoteTag: noteItem?.tag,
          interestTag,
        }),
      });
    }

    return {
      dayNumber,
      theme: `${neighborhoodFocus} — ${request.pace[0]!.toUpperCase() + request.pace.slice(1)} Route`,
      neighborhoodFocus,
      stops,
    };
  });

  return {
    tripTitle: `${city} ${request.days}-Day Itinerary`,
    summary: `${request.pace[0]!.toUpperCase() + request.pace.slice(1)} ${request.days}-day plan for ${city} covering ${interests.join(", ")}${parsed.raw ? ` with special notes: "${parsed.raw}"` : ""}.`,
    days,
  };
}

export async function generateDraftItinerary(
  request: TripRequest & { dayWindows?: DayTimeWindow[] }
): Promise<DraftItinerary> {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const city = resolvePrimaryCity(request.destination);
  const parsed = parseSpecialNotes(request.notes, city);

  if (!apiKey || !apiKey.startsWith("AIza")) {
    return buildFallbackDraft(request);
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-2.5-flash";
  const stopsTarget = targetStopsPerDayForPace(request.pace);

  const prompt = [
    `Create a ${request.days}-day travel itinerary draft for ${city}.`,
    `Travel mode: ${request.travelMode}, Budget: ${request.budget}, Pace: ${request.pace} (aim for ~${stopsTarget} stops/day, shorter durations if packed, longer if relaxed).`,
    `Selected interests: ${request.interests.join(", ") || "Culture, Food, Architecture"}.`,
    parsed.raw
      ? `HARD SPECIAL NOTES (MUST OBEY 100%): "${parsed.raw}". Include matching venues (e.g. ${parsed.searchQueries.map((q) => q.query).join("; ") || parsed.raw}) in the itinerary.`
      : "No special notes.",
    "STRICT EXCLUSIONS: Never recommend hotels, apartments, hostels, Airbnb, supermarkets/hypermarkets, or daytime parks as nightlife. Nightlife must be bars, pubs, wine bars, or lounges.",
    "Return strict JSON matching { tripTitle, summary, days: [{ dayNumber, theme, neighborhoodFocus, stops: [{ title, searchQuery, category, interestTag, requiredNoteTag, timeSlot, suggestedStartTime, durationMinutes, rationale }] }] }.",
  ].join("\n");

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
        cache: "no-store",
      }
    );

    if (!res.ok) return buildFallbackDraft(request);

    const data = (await res.json()) as {
      candidates?: Array<{
        content?: { parts?: Array<{ text?: string }> };
      }>;
    };
    const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!rawText) return buildFallbackDraft(request);

    const parsedJson = JSON.parse(rawText) as DraftItinerary;
    if (!Array.isArray(parsedJson.days) || parsedJson.days.length === 0) {
      return buildFallbackDraft(request);
    }

    return parsedJson;
  } catch {
    return buildFallbackDraft(request);
  }
}
