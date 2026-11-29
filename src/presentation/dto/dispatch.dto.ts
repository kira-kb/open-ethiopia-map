import { z } from "zod";
import { normalizeVehicleProfile, VehicleProfile } from "../../domain/value-objects/profile.vo";

const CoordinateSchema = z.union([
  z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
  }).transform((val) => ({ latitude: val.lat, longitude: val.lng })),
  z.object({
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
]);

const VehicleProfileInputSchema = z.string().transform((val, ctx) => {
  const normalized = normalizeVehicleProfile(val);
  if (!normalized) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Unsupported vehicle type: "${val}". Supported: any, car, bajaj, bike, truck`,
    });
    return z.NEVER;
  }
  return normalized;
});

export const VehicleProfileSchema = VehicleProfileInputSchema.default(VehicleProfile.ANY);
export type DispatchVehicleProfile = z.infer<typeof VehicleProfileSchema>;

export const DispatchModeSchema = z.enum(["auto", "explicit", "redis", "hybrid"]);
export type DispatchMode = z.infer<typeof DispatchModeSchema>;

export const CandidateDriverSchema = z.object({
  driverId: z.string().min(1),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
  vehicleType: VehicleProfileInputSchema.optional(),
  lastSeenAt: z.string().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const DispatchRankingOptionsSchema = z.object({
  strategy: z.enum(["eta"]).optional(),
  maxCandidates: z.number().int().min(1).max(100).optional(),
  chunkSize: z.number().int().min(1).max(50).optional(),
  maxLocationAgeSeconds: z.number().int().min(0).max(86400).optional(),
  ttlSeconds: z.number().int().min(1).max(300).optional(),
});

export const DispatchNearbyRequestSchema = z.object({
  pickup: CoordinateSchema,
  vehicleType: VehicleProfileSchema,
  deliveryId: z.string().optional(),
  radiusKm: z.number().min(0.1).max(50).default(5),
  limit: z.number().int().min(1).max(50).default(10),
  // Set by the authenticated request context; never accepted from the client body.
  tenantId: z.string().min(1).max(128).optional(),
  candidates: z.array(CandidateDriverSchema).optional(),
  mode: DispatchModeSchema.optional(),
  ranking: DispatchRankingOptionsSchema.optional(),
  traceId: z.string().min(1).max(128).optional(),
});

export type DispatchNearbyRequestDto = z.infer<typeof DispatchNearbyRequestSchema>;

export interface RejectedDispatchCandidate {
  driverId: string;
  reason:
    | "INVALID_DRIVER_ID"
    | "INVALID_COORDINATES"
    | "INVALID_LAST_SEEN"
    | "STALE_LOCATION"
    | "UNSUPPORTED_VEHICLE_TYPE"
    | "VEHICLE_TYPE_MISMATCH"
    | "DUPLICATE_DRIVER_ID"
    | "CANDIDATE_LIMIT_EXCEEDED";
}

export type DispatchRankingSource = "none" | "osrm" | "cache" | "calibrated" | "euclidean";
export type DispatchConfidence = "high" | "medium" | "low";
export type DispatchState = "real" | "estimated" | "partial" | "unavailable";

export interface RankedDispatchCandidate {
  driverId: string;
  vehicleType: string;
  source: "explicit" | "redis";
  vehicleLabel?: string;
  coordinates: { latitude: number; longitude: number };
  straightDistanceMeters: number;
  roadDistanceMeters: number;
  roadDurationSeconds: number;
  etaMinutes: number;
  etaText?: string;
  roadDistanceText?: string;
  lastSeenAt?: string;
  locationAgeSeconds?: number;
  locationFreshness: "fresh" | "unknown";
  metadata?: Record<string, unknown>;
  estimated: boolean;
  assignable: boolean;
  rankingScore?: number;
}

export interface DispatchNearbyResponseDto {
  success: boolean;
  state: DispatchState;
  partial: boolean;
  assignmentAllowed: boolean;
  pickup: { latitude: number; longitude: number };
  requestedVehicleType: string;
  mode: DispatchMode;
  count: number;
  candidates: RankedDispatchCandidate[];
  rankingSource: DispatchRankingSource;
  confidence: DispatchConfidence;
  fallbackUsed: boolean;
  traceId: string;
  reason?: string;
  cacheHitCount?: number;
  rejectedCandidates?: RejectedDispatchCandidate[];
  lang?: string;
}
