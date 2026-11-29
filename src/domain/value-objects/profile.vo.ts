import { RoutingError } from "../errors/routing.errors";

export enum RouteProfile {
  DRIVING = "driving",
  BAJAJ = "bajaj",
  CYCLING = "cycling",
  WALKING = "walking",
  MOTORCYCLE = "motorcycle",
}

/**
 * Canonical dispatch/matrix vehicle profiles. These are operational vehicle
 * classes (not routing services), so they are kept separate from RouteProfile
 * while living in the same value-object module.
 */
export enum VehicleProfile {
  ANY = "any",
  CAR = "car",
  BAJAJ = "bajaj",
  BIKE = "bike",
  TRUCK = "truck",
}

const PROFILE_ALIASES: Record<string, RouteProfile> = {
  driving: RouteProfile.DRIVING,
  car: RouteProfile.DRIVING,
  automobile: RouteProfile.DRIVING,
  bajaj: RouteProfile.BAJAJ,
  auto: RouteProfile.BAJAJ,
  tuktuk: RouteProfile.BAJAJ,
  tuk_tuk: RouteProfile.BAJAJ,
  cycling: RouteProfile.CYCLING,
  bike: RouteProfile.CYCLING,
  bicycle: RouteProfile.CYCLING,
  walking: RouteProfile.WALKING,
  foot: RouteProfile.WALKING,
  pedestrian: RouteProfile.WALKING,
  motorcycle: RouteProfile.MOTORCYCLE,
  moto: RouteProfile.MOTORCYCLE,
  motorbike: RouteProfile.MOTORCYCLE,
};

const VEHICLE_ALIASES: Record<string, VehicleProfile> = {
  any: VehicleProfile.ANY,
  mixed: VehicleProfile.ANY,
  car: VehicleProfile.CAR,
  driving: VehicleProfile.CAR,
  automobile: VehicleProfile.CAR,
  sedan: VehicleProfile.CAR,
  bajaj: VehicleProfile.BAJAJ,
  auto: VehicleProfile.BAJAJ,
  tuktuk: VehicleProfile.BAJAJ,
  tuk_tuk: VehicleProfile.BAJAJ,
  bike: VehicleProfile.BIKE,
  bicycle: VehicleProfile.BIKE,
  cycling: VehicleProfile.BIKE,
  scooter: VehicleProfile.BIKE,
  motorcycle: VehicleProfile.BIKE,
  moto: VehicleProfile.BIKE,
  motorbike: VehicleProfile.BIKE,
  truck: VehicleProfile.TRUCK,
  van: VehicleProfile.TRUCK,
};

/**
 * Traffic telemetry uses routing-profile cell names because those are the keys
 * consumed by route and matrix ETA lookups. Dispatch-only vehicle classes are
 * folded into the closest routing profile so writers and readers agree.
 */
const TRAFFIC_PROFILE_ALIASES: Record<string, RouteProfile> = {
  ...PROFILE_ALIASES,
  any: RouteProfile.DRIVING,
  mixed: RouteProfile.DRIVING,
  sedan: RouteProfile.DRIVING,
  scooter: RouteProfile.CYCLING,
  truck: RouteProfile.DRIVING,
  van: RouteProfile.DRIVING,
};

export const SUPPORTED_PROFILES = Object.values(RouteProfile);
export const SUPPORTED_VEHICLE_PROFILES = Object.values(VehicleProfile);

/**
 * Practical fallback calibration for each canonical vehicle class.
 * Used only when a provider has no road-network answer; never presented as real.
 */
export const VEHICLE_CALIBRATION: Record<
  VehicleProfile,
  { speedMs: number; tortuosity: number }
> = {
  [VehicleProfile.ANY]: { speedMs: 10.5, tortuosity: 1.35 },
  [VehicleProfile.CAR]: { speedMs: 10.5, tortuosity: 1.35 },
  [VehicleProfile.BAJAJ]: { speedMs: 5.56, tortuosity: 1.32 },
  [VehicleProfile.BIKE]: { speedMs: 4.17, tortuosity: 1.25 },
  [VehicleProfile.TRUCK]: { speedMs: 8.33, tortuosity: 1.38 },
};

/**
 * Normalizes input profile strings (including aliases like 'car', 'bike', 'foot')
 * to canonical RouteProfile enum values.
 */
export function normalizeProfile(s: unknown): RouteProfile | undefined {
  if (typeof s !== "string" || !s.trim()) return undefined;
  const lower = s.trim().toLowerCase();
  return PROFILE_ALIASES[lower];
}

/** Normalizes vehicle strings used by matrix, dispatch, and map-matching. */
export function normalizeVehicleProfile(s: unknown): VehicleProfile | undefined {
  if (typeof s !== "string" || !s.trim()) return undefined;
  return VEHICLE_ALIASES[s.trim().toLowerCase()];
}

/** Normalizes any API profile into the canonical telemetry/routing cell profile. */
export function normalizeTrafficProfile(s: unknown): RouteProfile | undefined {
  if (typeof s !== "string" || !s.trim()) return undefined;
  return TRAFFIC_PROFILE_ALIASES[s.trim().toLowerCase()];
}

export function parseProfile(s: string): RouteProfile {
  const normalized = normalizeProfile(s);
  if (normalized) {
    return normalized;
  }
  throw new RoutingError(
    "PROFILE_NOT_SUPPORTED",
    `Invalid profile: "${s}". Supported: ${SUPPORTED_PROFILES.join(", ")} (aliases: car, bike, foot, moto, tuktuk)`,
    400,
  );
}
