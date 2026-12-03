import { getEnv } from "@/lib/env";
import {
  AIDraftItinerarySchema,
  type AIDraftItinerary,
  type TripRequest,
} from "@/lib/schemas/itinerary";

function buildPrompt(request: TripRequest): string {
  const interestsText =
    request.interests.length > 0 ? request.interests.join(", ") : "general highlights";
  const notesText = request.notes ? request.notes : "none";

  return [
    `Create a ${request.days}-day travel itinerary for ${request.destination}.`,
    `Travel mode: ${request.travelMode}. Budget: ${request.budget}. Pace: ${request.pace}.`,
    `Interests: ${interestsText}.`,
    `Additional notes: ${notesText}.`,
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
              title: "string",
              searchQuery: "string",
              category: "landmark",
              timeSlot: "morning",
              suggestedStartTime: "09:00",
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
): Promise<AIDraftItinerary> {
  const env = getEnv();
  if (!env.GEMINI_API_KEY) {
    throw new Error("Missing GEMINI_API_KEY in environment configuration");
  }

  const response = await fetch(
    "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions",
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${env.GEMINI_API_KEY}`,
      },
      body: JSON.stringify({
        model: "gemini-3.5-flash-lite",
        temperature: 0.4,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              "You are a precise travel planner assistant. Output only valid JSON that satisfies the requested schema.",
          },
          {
            role: "user",
            content: buildPrompt(request),
          },
        ],
      }),
    }
  );

  if (!response.ok) {
    const errorBody = await response.text();
    throw new Error(`Gemini API error (${response.status}): ${errorBody}`);
  }

  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const rawContent = data.choices?.[0]?.message?.content;

  if (!rawContent) {
    throw new Error("Gemini returned an empty response");
  }

  const parsedJson: unknown = JSON.parse(rawContent);
  const validated = AIDraftItinerarySchema.safeParse(parsedJson);

  if (!validated.success) {
    throw new Error(
      `AI draft failed schema validation: ${JSON.stringify(validated.error.flatten())}`
    );
  }

  return validated.data;
}