import { IMetricsRegistry, Logger } from "../../domain/interfaces";
import { incrementMetric, observeMetric } from "../../infrastructure/metrics/safe-metrics";
import { config } from "../../infrastructure/config";
import { getActiveTrafficMultiplier } from "../../domain/services/traffic/rush-hour-matrix";
import { ObservedTrafficService } from "../../domain/services/traffic/observed-traffic.service";
import { MatrixRequestDto } from "../../presentation/dto/matrix.dto";
import {
  RouteProfile,
  VEHICLE_CALIBRATION,
  VehicleProfile,
  normalizeProfile,
  normalizeVehicleProfile,
} from "../../domain/value-objects/profile.vo";

export type MatrixState = "real" | "estimated" | "partial" | "unavailable";

export interface MatrixResult {
  durations: (number | null)[][]; // seconds
  distances: (number | null)[][]; // meters
  sources: Array<{ latitude: number; longitude: number }>;
  destinations: Array<{ latitude: number; longitude: number }>;
  profile: string;
  provider: string;
  /** Truthful evidence state; never derived from the existence of a numeric cell. */
  state: MatrixState;
  estimatedCells: boolean[][];
  unavailableCells: boolean[][];
  reason?: string;
  /** True when the answer came from the optional public OSRM graph, not the local graph. */
  publicFallback: boolean;
}

interface ProfileAdjustment {
  reason: string;
  multiply?: number;
  distanceSpeedMs?: number;
}

interface GridAnalysis {
  estimatedCells: boolean[][];
  unavailableCells: boolean[][];
  state: MatrixState;
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return R * c;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function resolveAdjustment(profile: string): ProfileAdjustment | undefined {
  const route = normalizeProfile(profile);
  const vehicle = normalizeVehicleProfile(profile);

  if (route === RouteProfile.BAJAJ || (!route && vehicle === VehicleProfile.BAJAJ)) {
    return { reason: "BAJAJ_DURATION_ADJUSTED_FROM_DRIVING", multiply: 1.35 };
  }
  if (route === RouteProfile.CYCLING || (!route && vehicle === VehicleProfile.BIKE)) {
    return { reason: "BIKE_DURATION_ESTIMATED_FROM_OSRM_DISTANCE", distanceSpeedMs: 4.17 };
  }
  if (route === RouteProfile.WALKING) {
    return { reason: "WALKING_DURATION_ESTIMATED_FROM_OSRM_DISTANCE", distanceSpeedMs: 1.25 };
  }
  if (route === RouteProfile.MOTORCYCLE) {
    return { reason: "MOTORCYCLE_DURATION_ADJUSTED_FROM_DRIVING", multiply: 0.95 };
  }
  if (!route && vehicle === VehicleProfile.TRUCK) {
    return { reason: "TRUCK_DURATION_ADJUSTED_FROM_DRIVING", multiply: 1.15 };
  }
  return undefined;
}

function fallbackCalibration(profile: string): { speedMs: number; tortuosity: number } {
  const route = normalizeProfile(profile);
  if (route === RouteProfile.WALKING) return { speedMs: 1.25, tortuosity: 1.2 };
  if (route === RouteProfile.CYCLING) return { speedMs: 4.17, tortuosity: 1.25 };
  if (route === RouteProfile.MOTORCYCLE) return { speedMs: 11.11, tortuosity: 1.28 };

  const vehicle = normalizeVehicleProfile(profile) ?? VehicleProfile.CAR;
  return VEHICLE_CALIBRATION[vehicle];
}

function analyzeGrid(
  dto: MatrixRequestDto,
  durations: (number | null)[][],
  distances: (number | null)[][],
  estimatedAll: boolean,
): GridAnalysis {
  const rows = dto.origins.length;
  const cols = dto.destinations.length;
  const requiresDistance = dto.annotations.includes("distance");
  const estimatedCells = Array.from({ length: rows }, () => Array.from({ length: cols }, () => estimatedAll));
  const unavailableCells = Array.from({ length: rows }, () => Array.from({ length: cols }, () => false));

  let estimatedCount = 0;
  let unavailableCount = 0;

  for (let i = 0; i < rows; i += 1) {
    for (let j = 0; j < cols; j += 1) {
      const hasDuration = isFiniteNumber(durations[i]?.[j]);
      const hasDistance = !requiresDistance || isFiniteNumber(distances[i]?.[j]);
      if (!hasDuration || !hasDistance) {
        unavailableCells[i][j] = true;
        estimatedCells[i][j] = false;
        unavailableCount += 1;
      } else if (estimatedCells[i][j]) {
        estimatedCount += 1;
      }
    }
  }

  const total = rows * cols;
  let state: MatrixState = "real";
  if (total === 0 || unavailableCount === total) {
    state = "unavailable";
  } else if (unavailableCount > 0) {
    state = "partial";
  } else if (estimatedCount > 0) {
    state = "estimated";
  }

  return { estimatedCells, unavailableCells, state };
}

function reasonForState(state: MatrixState, reasons: string[]): string | undefined {
  const unique = Array.from(new Set(reasons.filter(Boolean)));
  if (state === "partial") unique.push("SOME_MATRIX_CELLS_UNAVAILABLE");
  if (state === "unavailable" && unique.length === 0) unique.push("MATRIX_UNAVAILABLE");
  return unique.length ? unique.join("; ") : undefined;
}

export class ComputeMatrixUseCase {
  constructor(
    private readonly logger: Logger,
    private readonly observedTraffic?: ObservedTrafficService,
    private readonly metrics?: IMetricsRegistry,
  ) {}

  public async execute(dto: MatrixRequestDto): Promise<MatrixResult> {
    const startedAt = Date.now();
    let outcome = "error";
    try {
      const result = await this.executeInternal(dto);
      outcome = result.state;
      incrementMetric(this.metrics, "map_matrix_requests", {
        state: result.state,
        provider: result.provider,
        public_fallback: result.publicFallback ? "true" : "false",
      });
      return result;
    } catch (err) {
      incrementMetric(this.metrics, "map_matrix_errors", {});
      throw err;
    } finally {
      observeMetric(this.metrics, "map_matrix_duration_ms", Date.now() - startedAt, {
        outcome,
      });
    }
  }

  private async executeInternal(dto: MatrixRequestDto): Promise<MatrixResult> {
    try {
      return await this.callOsrmTable(dto);
    } catch (err) {
      const message = (err as Error).message || "unknown error";
      this.logger.warn("OSRM table endpoint failed or unreachable, switching to calibrated fallback matrix", {
        error: message,
        originsCount: dto.origins.length,
        destinationsCount: dto.destinations.length,
      });
      return await this.computeFallbackMatrix(dto, message);
    }
  }

  private async resolveObservedMultiplier(
    dto: MatrixRequestDto,
    now: Date,
  ): Promise<{ multiplier: number; reason: string } | null> {
    if (!this.observedTraffic) return null;
    const coordinates = [
      ...dto.origins.map((c) => [c.longitude, c.latitude] as [number, number]),
      ...dto.destinations.map((c) => [c.longitude, c.latitude] as [number, number]),
    ];
    const observed = await this.observedTraffic.lookupMultiplier(
      coordinates,
      dto.profile,
      dto.tenantId || "default",
      now,
    );
    if (observed.source !== "observed") return null;
    return {
      multiplier: observed.multiplier,
      reason: `OBSERVED_TELEMETRY_ADJUSTMENT:${observed.cellKey || "unknown"}`,
    };
  }

  private async callOsrmTable(dto: MatrixRequestDto): Promise<MatrixResult> {
    const { origins, destinations, annotations, profile } = dto;
    const osrmProfile = "driving";
    const allPoints = [...origins, ...destinations];
    const coordsStr = allPoints.map((c) => `${c.longitude},${c.latitude}`).join(";");
    const sourceIndices = origins.map((_, i) => i).join(";");
    const destIndices = destinations.map((_, i) => origins.length + i).join(";");

    const candidates = [
      { baseUrl: config.routeProvider.osrm.baseUrl, publicFallback: false },
      ...(config.routeProvider.osrm.allowPublicFallback
        ? [{ baseUrl: "https://router.project-osrm.org", publicFallback: true }]
        : []),
    ];

    let lastError: Error | null = null;

    for (const candidate of candidates) {
      const url = new URL(`${candidate.baseUrl}/table/v1/${osrmProfile}/${coordsStr}`);
      url.searchParams.set("sources", sourceIndices);
      url.searchParams.set("destinations", destIndices);
      url.searchParams.set("annotations", annotations.join(","));

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.routeProvider.osrm.timeoutMs || 5000);

      try {
        const res = await fetch(url.toString(), { signal: controller.signal });
        if (res.ok) {
          const raw = (await res.json()) as any;
          if (raw.code === "Ok" && Array.isArray(raw.durations)) {
            const distances: (number | null)[][] = Array.isArray(raw.distances) ? raw.distances : [];
            const adjustment = resolveAdjustment(profile);
            const reasons: string[] = [];
            let adjustedDurations: (number | null)[][] = raw.durations;

            if (adjustment?.multiply) {
              const multiply = adjustment.multiply;
              adjustedDurations = raw.durations.map((row: (number | null)[]) =>
                row.map((val: number | null) => (isFiniteNumber(val) ? Math.round(val * multiply) : null)),
              );
              reasons.push(adjustment.reason);
            } else if (adjustment?.distanceSpeedMs) {
              const speedMs = adjustment.distanceSpeedMs;
              if (distances.length) {
                adjustedDurations = distances.map((row: (number | null)[]) =>
                  row.map((dist: number | null) =>
                    isFiniteNumber(dist) ? Math.round(dist / speedMs) : null,
                  ),
                );
                reasons.push(adjustment.reason);
              } else {
                adjustedDurations = origins.map(() => destinations.map(() => null));
                reasons.push("PROFILE_REQUIRES_DISTANCE_ANNOTATION");
              }
            }

            const observed = await this.resolveObservedMultiplier(dto, new Date());
            if (observed) {
              adjustedDurations = adjustedDurations.map((row: (number | null)[]) =>
                row.map((val: number | null) =>
                  isFiniteNumber(val) ? Math.round(val * observed.multiplier) : null,
                ),
              );
              reasons.push(observed.reason);
            }

            if (candidate.publicFallback) reasons.push("PUBLIC_OSRM_FALLBACK_GRAPH");
            const analysis = analyzeGrid(dto, adjustedDurations, distances, reasons.length > 0);

            return {
              durations: adjustedDurations,
              distances,
              sources: origins,
              destinations,
              profile,
              provider: "osrm",
              state: analysis.state,
              estimatedCells: analysis.estimatedCells,
              unavailableCells: analysis.unavailableCells,
              reason: reasonForState(analysis.state, reasons),
              publicFallback: candidate.publicFallback,
            };
          }
        }
        lastError = new Error(`OSRM table returned ${res.status}: ${res.statusText}`);
      } catch (err) {
        lastError = err as Error;
      } finally {
        clearTimeout(timeout);
      }
    }

    throw lastError || new Error("All OSRM table endpoints failed");
  }

  private async computeFallbackMatrix(dto: MatrixRequestDto, errorMessage: string): Promise<MatrixResult> {
    const { origins, destinations, profile } = dto;
    const calibration = fallbackCalibration(profile);
    const durations: (number | null)[][] = [];
    const distances: (number | null)[][] = [];
    const now = new Date();
    const observed = await this.resolveObservedMultiplier(dto, now);
    const staticMultiplier = getActiveTrafficMultiplier(
      dto.origins.map((c) => [c.longitude, c.latitude]),
      now,
    ).multiplier;
    const reasons = [`OSRM_UNAVAILABLE_CALIBRATED_FALLBACK: ${errorMessage}`];
    if (observed) reasons.push(observed.reason);

    for (let i = 0; i < origins.length; i += 1) {
      const rowDurations: (number | null)[] = [];
      const rowDistances: (number | null)[] = [];

      for (let j = 0; j < destinations.length; j += 1) {
        const straightMeters = haversineMeters(
          origins[i].latitude,
          origins[i].longitude,
          destinations[j].latitude,
          destinations[j].longitude,
        );
        const roadDistanceMeters = Math.round(straightMeters * calibration.tortuosity);
        const baseDurationSeconds = Math.round(roadDistanceMeters / calibration.speedMs);
        const multiplier = observed ? observed.multiplier : staticMultiplier;
        const finalDurationSeconds = Math.round(baseDurationSeconds * multiplier);

        rowDistances.push(roadDistanceMeters);
        rowDurations.push(finalDurationSeconds);
      }

      durations.push(rowDurations);
      distances.push(rowDistances);
    }

    const analysis = analyzeGrid(dto, durations, distances, true);
    return {
      durations,
      distances,
      sources: origins,
      destinations,
      profile,
      provider: "calibrated-fallback",
      state: analysis.state,
      estimatedCells: analysis.estimatedCells,
      unavailableCells: analysis.unavailableCells,
      reason: reasonForState(analysis.state, reasons),
      publicFallback: false,
    };
  }
}
