import { createHash, randomUUID } from "crypto";
import { RedisCache } from "../../infrastructure/cache/redis.cache";
import { ComputeMatrixUseCase, MatrixResult, MatrixState } from "./compute-matrix.use-case";
import {
  DispatchNearbyRequestDto,
  DispatchNearbyResponseDto,
  DispatchMode,
  DispatchState,
  RankedDispatchCandidate,
  RejectedDispatchCandidate,
} from "../../presentation/dto/dispatch.dto";
import { IMetricsRegistry, Logger } from "../../domain/interfaces";
import { incrementMetric, observeMetric } from "../../infrastructure/metrics/safe-metrics";
import { RoutingError } from "../../domain/errors/routing.errors";
import { config } from "../../infrastructure/config";
import {
  VEHICLE_CALIBRATION,
  VehicleProfile,
  normalizeVehicleProfile,
} from "../../domain/value-objects/profile.vo";

type MatrixProfile = VehicleProfile.CAR | VehicleProfile.BAJAJ | VehicleProfile.BIKE | VehicleProfile.TRUCK;

interface DispatchCandidate {
  driverId: string;
  latitude: number;
  longitude: number;
  vehicleType: VehicleProfile;
  straightDistanceMeters: number;
  source: "explicit" | "redis";
  lastSeenAt?: string;
  locationAgeSeconds?: number;
  locationFreshness: "fresh" | "unknown";
  metadata?: Record<string, unknown>;
}

interface CandidateQueryResult {
  candidates: DispatchCandidate[];
  rejected: RejectedDispatchCandidate[];
  reason?: string;
  sourceAvailable: boolean;
}

interface MatrixCacheEntry {
  durations: (number | null)[][];
  distances: (number | null)[][];
  provider: string;
  state?: MatrixState;
  estimatedCells?: boolean[][];
  unavailableCells?: boolean[][];
  reason?: string;
}

interface MatrixChunkResult extends MatrixCacheEntry {
  cacheHit: boolean;
  state: MatrixState;
  estimatedCells: boolean[][];
  unavailableCells: boolean[][];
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
  return Math.round(R * c);
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function requireTenantId(value: string | undefined): string {
  const tenantId = typeof value === "string" ? value.trim() : "";
  if (!tenantId || tenantId.length > 128) {
    throw new RoutingError(
      "VALIDATION_ERROR",
      "Authenticated tenantId is required for dispatch requests",
      400,
    );
  }
  return tenantId;
}

function roundCoord(value: number): number {
  return Math.round(value * 100000) / 100000;
}

/**
 * Redis keys are derived server-side from the authenticated tenant. Callers can no
 * longer supply raw key names, which previously allowed reading arbitrary keys.
 */
function redisNamespace(tenantId?: string): string {
  if (!tenantId || tenantId === "default") return "";
  const safe = tenantId.replace(/[^A-Za-z0-9_-]/g, "_").slice(0, 64);
  return `tenant:${safe}:`;
}

function chunk<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [items];
  const result: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    result.push(items.slice(i, i + size));
  }
  return result;
}

function matrixStateOf(result: Partial<MatrixResult>): MatrixState {
  if (result.state) return result.state;
  if (result.provider === "osrm") return "real";
  if (result.provider === "calibrated-fallback") return "estimated";
  return "unavailable";
}

function grid(rows: number, cols: number, value: boolean): boolean[][] {
  return Array.from({ length: rows }, () => Array.from({ length: cols }, () => value));
}

function matrixGrid(
  result: Partial<MatrixResult>,
  rows: number,
  cols: number,
  kind: "estimated" | "unavailable",
): boolean[][] {
  const provided = kind === "estimated" ? result.estimatedCells : result.unavailableCells;
  if (provided && Array.isArray(provided)) return provided;

  const state = matrixStateOf(result);
  if (kind === "estimated") {
    return grid(rows, cols, state === "estimated" || state === "unavailable");
  }
  return Array.from({ length: rows }, (_, i) =>
    Array.from({ length: cols }, (_, j) => result.durations?.[i]?.[j] == null || result.distances?.[i]?.[j] == null),
  );
}

export class DispatchNearbyUseCase {
  constructor(
    private readonly computeMatrixUseCase: ComputeMatrixUseCase,
    private readonly cache: RedisCache,
    private readonly logger?: Logger,
    private readonly metrics?: IMetricsRegistry
  ) {}

  public async execute(dto: DispatchNearbyRequestDto): Promise<DispatchNearbyResponseDto> {
    const startedAt = Date.now();
    let outcome = "error";
    try {
      const result = await this.executeInternal(dto);
      outcome = result.state;
      incrementMetric(this.metrics, "map_dispatch_requests", {
        state: result.state,
        success: result.success ? "true" : "false",
        assignment_allowed: result.assignmentAllowed ? "true" : "false",
      });
      return result;
    } catch (err) {
      incrementMetric(this.metrics, "map_dispatch_errors", {});
      throw err;
    } finally {
      observeMetric(this.metrics, "map_dispatch_duration_ms", Date.now() - startedAt, {
        outcome,
      });
    }
  }

  private async executeInternal(dto: DispatchNearbyRequestDto): Promise<DispatchNearbyResponseDto> {
    const tenantId = requireTenantId(dto.tenantId);
    const scopedDto: DispatchNearbyRequestDto = { ...dto, tenantId };
    const traceId = scopedDto.traceId || randomUUID();
    const mode = this.resolveMode(scopedDto);
    const requestedVehicle = normalizeVehicleProfile(scopedDto.vehicleType);
    if (!requestedVehicle) {
      throw new RoutingError(
        "PROFILE_NOT_SUPPORTED",
        `Unsupported vehicle type: "${scopedDto.vehicleType}"`,
        400,
      );
    }
    const profile = this.resolveProfile(requestedVehicle);

    const maxCandidates = scopedDto.ranking?.maxCandidates ?? 30;
    const chunkSize = Math.min(scopedDto.ranking?.chunkSize ?? 15, maxCandidates);
    const maxLocationAgeSeconds = scopedDto.ranking?.maxLocationAgeSeconds ?? 300;
    const matrixTtlSeconds = Math.min(
      scopedDto.ranking?.ttlSeconds ?? config.matrix.ttlSeconds,
      config.matrix.ttlSeconds,
    );

    const query = await this.collectCandidates(scopedDto, mode, requestedVehicle, maxLocationAgeSeconds);
    const rejected: RejectedDispatchCandidate[] = [...query.rejected];

    if (!query.candidates.length) {
      return {
        success: false,
        state: "unavailable",
        partial: false,
        assignmentAllowed: false,
        pickup: scopedDto.pickup,
        requestedVehicleType: scopedDto.vehicleType,
        mode,
        count: 0,
        candidates: [],
        rankingSource: "none",
        confidence: "low",
        fallbackUsed: false,
        traceId,
        reason: query.reason || "NO_ELIGIBLE_CANDIDATES",
        rejectedCandidates: rejected.length ? rejected : undefined,
      };
    }

    const prefiltered = [...query.candidates].sort(
      (a, b) => a.straightDistanceMeters - b.straightDistanceMeters
    );

    if (prefiltered.length > maxCandidates) {
      for (const dropped of prefiltered.slice(maxCandidates)) {
        rejected.push({ driverId: dropped.driverId, reason: "CANDIDATE_LIMIT_EXCEEDED" });
      }
      prefiltered.length = maxCandidates;
    }

    const groups = chunk(prefiltered, chunkSize);
    const chunkResults: MatrixChunkResult[] = new Array(groups.length);
    const concurrency = Math.min(config.matrix.maxChunkConcurrency, groups.length);

    // Bounded concurrency: requests finish out of order but rows stay in input order.
    for (let start = 0; start < groups.length; start += concurrency) {
      const batch = groups.slice(start, start + concurrency);
      const batchResults = await Promise.all(
        batch.map((group) => this.getMatrixForChunk(group, scopedDto, profile, matrixTtlSeconds)),
      );
      batchResults.forEach((result, index) => {
        chunkResults[start + index] = result;
      });
    }

    const matrixRows: Array<{ matrix: MatrixChunkResult; row: number }> = [];
    let cacheHitCount = 0;
    let sawFreshOsrm = false;
    let sawFallbackMatrix = false;
    let sawEuclideanFailure = false;
    let sawPartialMatrix = false;
    let sawUnknownFreshness = false;

    groups.forEach((group, groupIndex) => {
      const matrix = chunkResults[groupIndex];
      if (matrix.cacheHit) cacheHitCount += 1;
      else if (matrix.provider === "osrm" && matrix.state === "real") sawFreshOsrm = true;

      if (matrix.provider === "calibrated-fallback" || matrix.state === "estimated") sawFallbackMatrix = true;
      if (matrix.provider === "euclidean" || matrix.state === "unavailable") sawEuclideanFailure = true;
      if (matrix.state === "partial" || matrix.unavailableCells.some((row) => row.some(Boolean))) {
        sawPartialMatrix = true;
      }

      group.forEach((_, row) => matrixRows.push({ matrix, row }));
    });

    sawUnknownFreshness = prefiltered.some((candidate) => candidate.locationFreshness === "unknown");

    const provisional = prefiltered.map((candidate, idx) => {
      const { matrix, row } = matrixRows[idx];
      const rawDuration = matrix.durations[row]?.[0];
      const rawDistance = matrix.distances[row]?.[0];
      const unavailableCell =
        !isFiniteNumber(rawDuration) ||
        !isFiniteNumber(rawDistance) ||
        matrix.unavailableCells[row]?.[0] === true;
      const estimatedCell = unavailableCell || matrix.estimatedCells[row]?.[0] === true;
      const estimated = unavailableCell || estimatedCell;
      const calibration = VEHICLE_CALIBRATION[profile];

      const roadDistanceMeters = unavailableCell
        ? Math.round(candidate.straightDistanceMeters * calibration.tortuosity)
        : Number(rawDistance);
      const roadDurationSeconds = unavailableCell
        ? Math.round(roadDistanceMeters / calibration.speedMs)
        : Number(rawDuration);

      return {
        driverId: candidate.driverId,
        vehicleType: candidate.vehicleType,
        source: candidate.source,
        coordinates: { latitude: candidate.latitude, longitude: candidate.longitude },
        straightDistanceMeters: candidate.straightDistanceMeters,
        roadDistanceMeters,
        roadDurationSeconds,
        etaMinutes: Math.round((roadDurationSeconds / 60) * 10) / 10,
        lastSeenAt: candidate.lastSeenAt,
        locationAgeSeconds: candidate.locationAgeSeconds,
        locationFreshness: candidate.locationFreshness,
        metadata: candidate.metadata,
        estimated,
      } satisfies Omit<RankedDispatchCandidate, "assignable">;
    });

    provisional.sort((a, b) => a.roadDurationSeconds - b.roadDurationSeconds);

    const bestDuration = provisional[0]?.roadDurationSeconds || 1;
    const rankedCandidates: RankedDispatchCandidate[] = provisional.map((candidate) => ({
      ...candidate,
      rankingScore:
        Math.round((bestDuration / Math.max(candidate.roadDurationSeconds, 1)) * 1000) / 1000,
      assignable: false,
    }));

    const anyEstimated = rankedCandidates.some((candidate) => candidate.estimated);
    let rankingSource: "osrm" | "cache" | "calibrated" | "euclidean";
    if (sawEuclideanFailure) {
      rankingSource = "euclidean";
    } else if (sawFallbackMatrix) {
      rankingSource = "calibrated";
    } else if (cacheHitCount > 0 && !sawFreshOsrm) {
      rankingSource = "cache";
    } else {
      rankingSource = "osrm";
    }

    const fallbackUsed = sawFallbackMatrix || sawEuclideanFailure || anyEstimated;
    const allCellsUnavailable =
      matrixRows.length > 0 &&
      matrixRows.every(({ matrix, row }) => {
        const duration = matrix.durations[row]?.[0];
        const distance = matrix.distances[row]?.[0];
        return matrix.state === "unavailable" || duration == null || distance == null;
      });

    let state: DispatchState;
    if (allCellsUnavailable) {
      state = "unavailable";
    } else if (!query.sourceAvailable || sawPartialMatrix || sawEuclideanFailure) {
      state = "partial";
    } else if (anyEstimated || sawFallbackMatrix) {
      state = "estimated";
    } else {
      state = "real";
    }

    const partial = state === "partial";
    const confidence: "high" | "medium" | "low" =
      state === "real" && !fallbackUsed ? "high" : state === "estimated" ? "medium" : "low";
    const success = state === "real" || state === "estimated";
    const assignmentAllowed =
      state === "real" && confidence === "high" && !fallbackUsed && !partial && !sawUnknownFreshness;

    const limited = rankedCandidates.slice(0, scopedDto.limit).map((candidate) => ({
      ...candidate,
      assignable:
        assignmentAllowed && !candidate.estimated && candidate.locationFreshness === "fresh",
    }));

    this.logger?.info("Dispatch ranking completed", {
      traceId,
      mode,
      requestedVehicle: scopedDto.vehicleType,
      profile,
      candidatesReceived: query.candidates.length,
      candidatesRanked: limited.length,
      rejectedCount: rejected.length,
      cacheHitCount,
      rankingSource,
      state,
      confidence,
      fallbackUsed,
      assignmentAllowed,
      unknownFreshness: sawUnknownFreshness,
    });

    const reason =
      query.reason ||
      (state === "unavailable"
        ? "MATRIX_UNAVAILABLE"
        : partial
          ? "PARTIAL_MATRIX_OR_SOURCE"
          : fallbackUsed
            ? "MATRIX_FALLBACK_USED"
            : sawUnknownFreshness
              ? "UNKNOWN_LOCATION_FRESHNESS"
              : undefined);

    return {
      success,
      state,
      partial,
      assignmentAllowed,
      pickup: scopedDto.pickup,
      requestedVehicleType: scopedDto.vehicleType,
      mode,
      count: limited.length,
      candidates: limited,
      rankingSource,
      confidence,
      fallbackUsed,
      traceId,
      reason,
      cacheHitCount,
      rejectedCandidates: rejected.length ? rejected : undefined,
    };
  }

  private resolveMode(dto: DispatchNearbyRequestDto): DispatchMode {
    return dto.mode || "auto";
  }

  private resolveProfile(requestedVehicle: VehicleProfile): MatrixProfile {
    if (requestedVehicle === VehicleProfile.BAJAJ) return VehicleProfile.BAJAJ;
    if (requestedVehicle === VehicleProfile.BIKE) return VehicleProfile.BIKE;
    if (requestedVehicle === VehicleProfile.TRUCK) return VehicleProfile.TRUCK;
    return VehicleProfile.CAR;
  }

  private async collectCandidates(
    dto: DispatchNearbyRequestDto,
    mode: DispatchMode,
    requestedVehicle: VehicleProfile,
    maxLocationAgeSeconds: number
  ): Promise<CandidateQueryResult> {
    const hasExplicit = Array.isArray(dto.candidates) && dto.candidates.length > 0;
    const useExplicit = mode === "explicit" || mode === "hybrid" || (mode === "auto" && hasExplicit);
    const useRedis = mode === "redis" || mode === "hybrid" || (mode === "auto" && !hasExplicit);

    if (mode === "explicit" && !hasExplicit) {
      return {
        candidates: [],
        rejected: [],
        reason: "NO_CANDIDATES_PROVIDED",
        sourceAvailable: true,
      };
    }

    const candidates: DispatchCandidate[] = [];
    const rejected: RejectedDispatchCandidate[] = [];
    const seenDriverIds = new Set<string>();
    let sourceUnavailable = false;

    if (useExplicit) {
      for (const raw of dto.candidates || []) {
        const normalized = this.normalizeExplicitCandidate(
          raw,
          dto.pickup,
          requestedVehicle,
          maxLocationAgeSeconds
        );
        if (!normalized.candidate) {
          rejected.push({
            driverId: raw.driverId || "unknown",
            reason: normalized.reason || "INVALID_COORDINATES",
          });
          continue;
        }

        if (seenDriverIds.has(normalized.candidate.driverId)) {
          rejected.push({
            driverId: normalized.candidate.driverId,
            reason: "DUPLICATE_DRIVER_ID",
          });
          continue;
        }

        seenDriverIds.add(normalized.candidate.driverId);
        candidates.push(normalized.candidate);
      }
    }

    if (useRedis) {
      const redisResult = await this.queryRedisCandidates(
        dto,
        requestedVehicle,
        dto.ranking?.maxCandidates ?? 30,
        maxLocationAgeSeconds
      );
      sourceUnavailable = !redisResult.sourceAvailable;

      for (const candidate of redisResult.candidates) {
        if (seenDriverIds.has(candidate.driverId)) {
          rejected.push({ driverId: candidate.driverId, reason: "DUPLICATE_DRIVER_ID" });
          continue;
        }
        seenDriverIds.add(candidate.driverId);
        candidates.push(candidate);
      }
      rejected.push(...redisResult.rejected);
    }

    let reason: string | undefined;
    if (!candidates.length) {
      reason = sourceUnavailable ? "CANDIDATE_SOURCE_UNAVAILABLE" : "NO_ELIGIBLE_CANDIDATES";
    } else if (sourceUnavailable) {
      reason = "PARTIAL_CANDIDATE_SOURCE_UNAVAILABLE";
    }

    return { candidates, rejected, reason, sourceAvailable: !sourceUnavailable };
  }

  private normalizeExplicitCandidate(
    raw: {
      driverId: string;
      latitude: number;
      longitude: number;
      vehicleType?: VehicleProfile;
      lastSeenAt?: string;
      metadata?: Record<string, unknown>;
    },
    pickup: { latitude: number; longitude: number },
    requestedVehicle: VehicleProfile,
    maxLocationAgeSeconds: number
  ): { candidate?: DispatchCandidate; reason?: RejectedDispatchCandidate["reason"] } {
    const driverId = (raw.driverId || "").trim();
    if (!driverId) return { reason: "INVALID_DRIVER_ID" };

    if (
      !isFiniteNumber(raw.latitude) ||
      !isFiniteNumber(raw.longitude) ||
      Math.abs(raw.latitude) > 90 ||
      Math.abs(raw.longitude) > 180 ||
      (raw.latitude === 0 && raw.longitude === 0)
    ) {
      return { reason: "INVALID_COORDINATES" };
    }

    let locationAgeSeconds: number | undefined;
    if (raw.lastSeenAt) {
      const timestamp = Date.parse(raw.lastSeenAt);
      if (Number.isNaN(timestamp)) return { reason: "INVALID_LAST_SEEN" };
      locationAgeSeconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
      if (maxLocationAgeSeconds > 0 && locationAgeSeconds > maxLocationAgeSeconds) {
        return { reason: "STALE_LOCATION" };
      }
    }

    const providedVehicle = raw.vehicleType ? normalizeVehicleProfile(raw.vehicleType) : undefined;
    if (raw.vehicleType && !providedVehicle) {
      return { reason: "UNSUPPORTED_VEHICLE_TYPE" };
    }
    if (
      requestedVehicle !== VehicleProfile.ANY &&
      providedVehicle &&
      providedVehicle !== VehicleProfile.ANY &&
      providedVehicle !== requestedVehicle
    ) {
      return { reason: "VEHICLE_TYPE_MISMATCH" };
    }

    const vehicleType =
      providedVehicle && providedVehicle !== VehicleProfile.ANY
        ? providedVehicle
        : requestedVehicle !== VehicleProfile.ANY
          ? requestedVehicle
          : VehicleProfile.CAR;

    return {
      candidate: {
        driverId,
        latitude: raw.latitude,
        longitude: raw.longitude,
        vehicleType,
        straightDistanceMeters: haversineMeters(
          pickup.latitude,
          pickup.longitude,
          raw.latitude,
          raw.longitude
        ),
        source: "explicit",
        lastSeenAt: raw.lastSeenAt,
        locationAgeSeconds,
        locationFreshness: raw.lastSeenAt ? "fresh" : "unknown",
        metadata: raw.metadata,
      },
    };
  }

  private async queryRedisCandidates(
    dto: DispatchNearbyRequestDto,
    requestedVehicle: VehicleProfile,
    maxCandidates: number,
    maxLocationAgeSeconds: number
  ): Promise<CandidateQueryResult> {
    const client = this.cache.getRawClient();
    if (!client) {
      this.logger?.warn("Redis client not connected in Map Service; cannot query active_drivers directly");
      return {
        candidates: [],
        rejected: [],
        reason: "CANDIDATE_SOURCE_UNAVAILABLE",
        sourceAvailable: false,
      };
    }

    const { pickup, deliveryId, radiusKm } = dto;
    const namespace = redisNamespace(dto.tenantId);
    const geoKey = `${namespace}active_drivers`;
    const profilePrefix = `${namespace}driver:`;

    try {
      const geoResults: any = await client.geosearch(
        geoKey,
        "FROMLONLAT",
        pickup.longitude,
        pickup.latitude,
        "BYRADIUS",
        radiusKm,
        "km",
        "COUNT",
        Math.max(maxCandidates * 2, 50),
        "WITHCOORD",
        "WITHDIST",
        "ASC"
      );

      if (!Array.isArray(geoResults) || geoResults.length === 0) {
        return {
          candidates: [],
          rejected: [],
          reason: "NO_ELIGIBLE_CANDIDATES",
          sourceAvailable: true,
        };
      }

      let excludedSet = new Set<string>();
      if (deliveryId) {
        const safeDeliveryId = deliveryId.replace(/[^A-Za-z0-9_:-]/g, "_").slice(0, 128);
        const excluded = await client.smembers(`${namespace}filtered_drivers:${safeDeliveryId}`);
        if (Array.isArray(excluded)) {
          excludedSet = new Set(excluded);
        }
      }

      const eligibleResults = geoResults.filter((item: any) => {
        const id = Array.isArray(item) ? item[0] : item;
        return !excludedSet.has(id);
      });

      if (eligibleResults.length === 0) {
        return {
          candidates: [],
          rejected: [],
          reason: "NO_ELIGIBLE_CANDIDATES",
          sourceAvailable: true,
        };
      }

      const isAny = requestedVehicle === VehicleProfile.ANY;
      const driverVehicleMap = new Map<string, VehicleProfile>();
      const driverLastSeenMap = new Map<string, string>();

      const pipeline = client.pipeline();
      const hasHmget = typeof (pipeline as any).hmget === "function";
      for (const item of eligibleResults) {
        const id = Array.isArray(item) ? item[0] : item;
        if (hasHmget) {
          (pipeline as any).hmget(
            `${profilePrefix}${id}`,
            "vehicleType",
            "latitude",
            "longitude",
            "lastSeenAt"
          );
        } else if (typeof (pipeline as any).hget === "function") {
          (pipeline as any).hget(`${profilePrefix}${id}`, "vehicleType");
        }
      }
      const pipeResults = await pipeline.exec();

      eligibleResults.forEach((item: any, idx: number) => {
        const id = Array.isArray(item) ? item[0] : item;
        const err = pipeResults?.[idx]?.[0];
        const res = pipeResults?.[idx]?.[1];
        if (err || !res) return;

        if (Array.isArray(res)) {
          if (res[0]) {
            const normalized = normalizeVehicleProfile(String(res[0]));
            if (normalized) driverVehicleMap.set(id, normalized);
          }
          if (res[3]) driverLastSeenMap.set(id, String(res[3]));
        } else if (typeof res === "string") {
          const normalized = normalizeVehicleProfile(res);
          if (normalized) driverVehicleMap.set(id, normalized);
        }
      });

      const candidates: DispatchCandidate[] = [];
      const rejected: RejectedDispatchCandidate[] = [];

      for (const item of eligibleResults) {
        const id = Array.isArray(item) ? item[0] : item;
        const distKm = Array.isArray(item) ? parseFloat(item[1]) : NaN;
        const coords = Array.isArray(item) ? item[2] : null;
        const lng = coords ? parseFloat(coords[0]) : NaN;
        const lat = coords ? parseFloat(coords[1]) : NaN;

        if (!isFiniteNumber(lat) || !isFiniteNumber(lng) || (lat === 0 && lng === 0)) {
          rejected.push({ driverId: id, reason: "INVALID_COORDINATES" });
          continue;
        }

        const vType = driverVehicleMap.get(id);
        if (!vType) {
          rejected.push({ driverId: id, reason: "UNSUPPORTED_VEHICLE_TYPE" });
          continue;
        }
        if (!isAny && vType !== requestedVehicle) {
          rejected.push({ driverId: id, reason: "VEHICLE_TYPE_MISMATCH" });
          continue;
        }

        const lastSeenAt = driverLastSeenMap.get(id);
        let locationAgeSeconds: number | undefined;
        let locationFreshness: "fresh" | "unknown" = "unknown";
        if (lastSeenAt) {
          const timestamp = Date.parse(lastSeenAt);
          if (Number.isNaN(timestamp)) {
            rejected.push({ driverId: id, reason: "INVALID_LAST_SEEN" });
            continue;
          }
          locationAgeSeconds = Math.max(0, Math.round((Date.now() - timestamp) / 1000));
          if (maxLocationAgeSeconds > 0 && locationAgeSeconds > maxLocationAgeSeconds) {
            rejected.push({ driverId: id, reason: "STALE_LOCATION" });
            continue;
          }
          locationFreshness = "fresh";
        }

        candidates.push({
          driverId: id,
          latitude: lat,
          longitude: lng,
          vehicleType: vType,
          straightDistanceMeters: Number.isFinite(distKm)
            ? Math.round(distKm * 1000)
            : haversineMeters(pickup.latitude, pickup.longitude, lat, lng),
          source: "redis",
          lastSeenAt,
          locationAgeSeconds,
          locationFreshness,
        });

        if (candidates.length >= maxCandidates) break;
      }

      return {
        candidates,
        rejected,
        reason: candidates.length ? undefined : "NO_ELIGIBLE_CANDIDATES",
        sourceAvailable: true,
      };
    } catch (err) {
      this.logger?.error("Failed to query Redis active_drivers", { error: (err as Error).message });
      return {
        candidates: [],
        rejected: [],
        reason: "CANDIDATE_SOURCE_UNAVAILABLE",
        sourceAvailable: false,
      };
    }
  }

  private async getMatrixForChunk(
    candidates: DispatchCandidate[],
    dto: DispatchNearbyRequestDto,
    profile: MatrixProfile,
    ttlSeconds: number
  ): Promise<MatrixChunkResult> {
    const origins = candidates.map((candidate) => ({
      latitude: candidate.latitude,
      longitude: candidate.longitude,
    }));
    const destinations = [{ latitude: dto.pickup.latitude, longitude: dto.pickup.longitude }];
    const cacheKey = this.buildMatrixCacheKey(profile, origins, destinations, dto.tenantId);

    const cached = await this.readMatrixCache(cacheKey);
    if (cached) {
      const state = matrixStateOf(cached);
      return {
        ...cached,
        state,
        estimatedCells: cached.estimatedCells || grid(origins.length, 1, state === "estimated"),
        unavailableCells: cached.unavailableCells || grid(origins.length, 1, false),
        cacheHit: true,
      };
    }

    try {
      const result = await this.computeMatrixUseCase.execute({
        origins,
        destinations,
        profile,
        annotations: ["duration", "distance"],
        tenantId: dto.tenantId,
      });

      const state = matrixStateOf(result);
      const matrix: MatrixChunkResult = {
        durations: result.durations,
        distances: result.distances,
        provider: result.provider,
        state,
        estimatedCells: matrixGrid(result, origins.length, 1, "estimated"),
        unavailableCells: matrixGrid(result, origins.length, 1, "unavailable"),
        reason: result.reason,
        cacheHit: false,
      };

      // Never cache estimates, partial answers, or the public graph.
      if (result.provider === "osrm" && state === "real" && !result.publicFallback) {
        await this.writeMatrixCache(cacheKey, matrix, ttlSeconds);
      }

      return matrix;
    } catch (err) {
      this.logger?.warn("Matrix calculation failed during dispatch, using straight-line fallback", {
        error: (err as Error).message,
      });
      return {
        durations: candidates.map(() => [null]),
        distances: candidates.map(() => [null]),
        provider: "euclidean",
        state: "unavailable",
        estimatedCells: grid(candidates.length, 1, true),
        unavailableCells: grid(candidates.length, 1, true),
        reason: "MATRIX_PROVIDER_UNAVAILABLE",
        cacheHit: false,
      };
    }
  }

  private buildMatrixCacheKey(
    profile: MatrixProfile,
    origins: Array<{ latitude: number; longitude: number }>,
    destinations: Array<{ latitude: number; longitude: number }>,
    tenantId?: string
  ): string {
    const payload = {
      schema: 2,
      tenant: tenantId || "default",
      profile,
      origins: origins.map((c) => [roundCoord(c.longitude), roundCoord(c.latitude)]),
      destinations: destinations.map((c) => [roundCoord(c.longitude), roundCoord(c.latitude)]),
    };
    return `${redisNamespace(tenantId)}matrix:${createHash("md5").update(JSON.stringify(payload)).digest("hex")}`;
  }

  private async readMatrixCache(key: string): Promise<MatrixCacheEntry | null> {
    const get = (this.cache as any)?.get;
    if (typeof get !== "function") return null;
    try {
      const entry = (await get.call(this.cache, key)) as MatrixCacheEntry | null;
      if (entry && Array.isArray(entry.durations) && Array.isArray(entry.distances)) {
        return entry;
      }
    } catch {
      // Cache is optional.
    }
    return null;
  }

  private async writeMatrixCache(
    key: string,
    entry: MatrixCacheEntry,
    ttlSeconds: number
  ): Promise<void> {
    const set = (this.cache as any)?.set;
    if (typeof set !== "function") return;
    try {
      await set.call(this.cache, key, entry, ttlSeconds);
    } catch {
      // Cache is optional.
    }
  }
}
