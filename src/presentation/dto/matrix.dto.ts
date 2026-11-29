import { z } from "zod";
import {
  normalizeProfile,
  normalizeVehicleProfile,
  RouteProfile,
  VehicleProfile,
} from "../../domain/value-objects/profile.vo";
import { config } from "../../infrastructure/config";

const CoordinateSchema = z.object({
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180),
});

/**
 * Accepts both routing profiles and canonical vehicle classes. The latter are
 * needed by dispatch-style matrix consumers (car/bajaj/bike/truck/any).
 */
export const MatrixProfileSchema = z
  .string()
  .transform((val, ctx) => {
    const route = normalizeProfile(val);
    if (route) return route;
    const vehicle = normalizeVehicleProfile(val);
    if (vehicle) return vehicle;
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Invalid matrix profile: "${val}"`,
    });
    return z.NEVER;
  })
  .default(RouteProfile.DRIVING);

export type MatrixProfileDto = RouteProfile | VehicleProfile;

export const MatrixRequestSchema = z
  .object({
    origins: z.array(CoordinateSchema).min(1, "At least 1 origin is required").max(50, "Max 50 origins allowed"),
    destinations: z.array(CoordinateSchema).min(1, "At least 1 destination is required").max(50, "Max 50 destinations allowed"),
    profile: MatrixProfileSchema,
    annotations: z.array(z.enum(["duration", "distance"])).default(["duration", "distance"]),
  })
  .superRefine((data, ctx) => {
    const cells = data.origins.length * data.destinations.length;
    if (cells > config.matrix.maxCells) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Matrix exceeds ${config.matrix.maxCells} cells (${data.origins.length}x${data.destinations.length})`,
      });
    }
  });

export type MatrixRequestDto = z.infer<typeof MatrixRequestSchema> & { tenantId?: string };
