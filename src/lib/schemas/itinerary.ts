import { z } from "zod";

export const TravelModeSchema = z.enum(["WALKING", "DRIVING", "TRANSIT"]);
export type TravelMode = z.infer<typeof TravelModeSchema>;

export const BudgetTierSchema = z.enum(["budget", "moderate", "luxury"]);
export type BudgetTier = z.infer<typeof BudgetTierSchema>;

export const PaceSchema = z.enum(["relaxed", "balanced", "packed"]);
export type Pace = z.infer<typeof PaceSchema>;



export const TripRequestSchema = z.object({
    destination: z.string().trim().min(2 , "Destination is required").max(100),
    days: z.number().int().min(1).max(7),
    travelMode: TravelModeSchema,
    budget: BudgetTierSchema,
    pace: PaceSchema,
    interests: z.array(z.string().trim().min(1).max(40)).max(8).default([]),
    notes: z.string().trim().max(400).optional(),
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
    suggestedStartTime: z.string().regex(/^\d{2}:\d{2}$/, "Time must be in HH:MM format"),
    durationMinutes: z.number().int().min(20).max(360),
    rationale: z.string().min(10).max(280),
});
export type AIPlannedStop = z.infer<typeof AIPlannedStopSchema>;


export const AIPlannedDaySchema = z.object({
    dayNumber: z.number().int().min(1).max(7),
    theme: z.string().min(3).max(80),
    neighborhoodFocus: z.string().min(2).max(80),
    stops: z.array(AIPlannedStopSchema).min(2).max(6),
});
export type AIPlannedDay = z.infer<typeof AIPlannedDaySchema>;


export const AIDraftItinerarySchema = z.object({
    tripTitle: z.string().min(3).max(100),
    summary: z.string().min(15).max(400),
    days: z.array(AIPlannedDaySchema).min(1).max(7),
});
export type AIDraftItinerary = z.infer<typeof AIDraftItinerarySchema>;