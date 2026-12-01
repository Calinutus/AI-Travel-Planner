import { z } from "zod";
import {
  AIPlannedStopSchema,
  BudgetTierSchema,
  PaceSchema,
  TravelModeSchema,
} from "@/lib/schemas/itinerary";


export const GeoPointSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type GeoPoint = z.infer<typeof GeoPointSchema>;


export const PlaceDetailsSchema = z.object({
  placeId: z.string().min(1),
  formattedAddress: z.string().min(1),
  location: GeoPointSchema,
  rating: z.number().min(1).max(5).optional(),
  userRatingCount: z.number().int().nonnegative().optional(),
  googleMapsUri: z.string().url().optional(),
});
export type PlaceDetails = z.infer<typeof PlaceDetailsSchema>;


export const LegMetricsSchema = z.object({
  travelMode: TravelModeSchema,
  durationSeconds: z.number().int().nonnegative(),
  distanceMeters: z.number().int().nonnegative(),
  durationText: z.string().min(1),
  distanceText: z.string().min(1),
});
export type LegMetrics = z.infer<typeof LegMetricsSchema>;


export const HydratedStopSchema = AIPlannedStopSchema.extend({
  id: z.string().min(1),
  place: PlaceDetailsSchema.nullable(),
  legFromPreviousStop: LegMetricsSchema.nullable(),
  isVerifiedPlace: z.boolean(),
});
export type HydratedStop = z.infer<typeof HydratedStopSchema>;


export const HydratedDaySchema = z.object({
  dayNumber: z.number().int().min(1).max(7),
  theme: z.string().min(3).max(80),
  neighborhoodFocus: z.string().min(2).max(80),
  stops: z.array(HydratedStopSchema).min(1).max(6),
  totalDurationMinutes: z.number().int().nonnegative(),
  totalDistanceMeters: z.number().int().nonnegative(),
});
export type HydratedDay = z.infer<typeof HydratedDaySchema>;


export const HydratedItinerarySchema = z.object({
  id: z.string().min(1),
  destination: z.string().min(2).max(100),
  tripTitle: z.string().min(3).max(100),
  summary: z.string().min(15).max(400),
  travelMode: TravelModeSchema,
  budget: BudgetTierSchema,
  pace: PaceSchema,
  days: z.array(HydratedDaySchema).min(1).max(7),
});
export type HydratedItinerary = z.infer<typeof HydratedItinerarySchema>;