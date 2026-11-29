import { Logger } from "../../domain/interfaces";
import { config } from "../../infrastructure/config";
import { MapMatchRequestDto } from "../../presentation/dto/map-match.dto";
import {
  RouteProfile,
  VehicleProfile,
  normalizeProfile,
  normalizeVehicleProfile,
} from "../../domain/value-objects/profile.vo";

export type MapMatchStatus = "matched" | "partial" | "unmatched" | "unavailable";

export interface MapMatchResult {
  success: boolean;
  status: MapMatchStatus;
  confidence: number;
  matchedCoordinates: [number, number][];
  inputCoordinates: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
  matchCount: number;
  profile: RouteProfile;
  /** True when the routing service does not support the requested profile natively. */
  profileAdjusted: boolean;
  reason?: string;
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function isCoordinatePair(value: unknown): value is [number, number] {
  return (
    Array.isArray(value) &&
    value.length >= 2 &&
    isFiniteNumber(value[0]) &&
    isFiniteNumber(value[1])
  );
}

export class MapMatchUseCase {
  constructor(private readonly logger?: Logger) {}

  async execute(dto: MapMatchRequestDto): Promise<MapMatchResult> {
    const vehicle = normalizeVehicleProfile(dto.profile);
    const requestedProfile = vehicle
      ? vehicle === VehicleProfile.BIKE
        ? RouteProfile.CYCLING
        : vehicle === VehicleProfile.BAJAJ
          ? RouteProfile.BAJAJ
          : RouteProfile.DRIVING
      : normalizeProfile(dto.profile) ?? RouteProfile.DRIVING;
    let osrmProfile = "driving";
    let profileAdjusted = vehicle
      ? vehicle !== VehicleProfile.BIKE
      : requestedProfile === RouteProfile.BAJAJ || requestedProfile === RouteProfile.MOTORCYCLE;

    // The bundled OSRM graph is motorized-only. Do not send non-motorized
    // traces to it under a cycling/walking label; fail explicitly instead.
    if (requestedProfile === RouteProfile.CYCLING || requestedProfile === RouteProfile.WALKING) {
      this.logger?.warn("Map matching profile is not supported", { profile: requestedProfile });
      return this.unavailable(dto, requestedProfile, false, "PROFILE_NOT_SUPPORTED");
    }

    const coordsStr = dto.coordinates.map(([lng, lat]) => `${lng},${lat}`).join(";");
    const baseUrl = config.routeProvider.osrm.baseUrl || "http://127.0.0.1:5000";
    const url = new URL(`${baseUrl}/match/v1/${osrmProfile}/${coordsStr}`);
    url.searchParams.set("overview", "full");
    url.searchParams.set("geometries", "geojson");

    if (dto.timestamps && dto.timestamps.length === dto.coordinates.length) {
      url.searchParams.set("timestamps", dto.timestamps.join(";"));
    }

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      config.routeProvider.osrm.timeoutMs || 3500,
    );

    try {
      const response = await fetch(url.toString(), { signal: controller.signal });
      if (!response.ok) {
        return this.unavailable(dto, requestedProfile, profileAdjusted, `OSRM_MATCH_HTTP_${response.status}`);
      }

      const raw: any = await response.json();
      if (raw.code === "NoMatch" || raw.code === "NoSegment") {
        return this.unmatched(dto, requestedProfile, profileAdjusted, `OSRM_${raw.code}`);
      }
      if (raw.code !== "Ok" || !Array.isArray(raw.matchings) || raw.matchings.length === 0) {
        return this.unavailable(dto, requestedProfile, profileAdjusted, `OSRM_MATCH_CODE_${raw.code || "UNKNOWN"}`);
      }

      const bestMatch = raw.matchings[0] || {};
      const reasons: string[] = [];
      if (profileAdjusted) {
        const requestedLabel = vehicle ?? requestedProfile;
        reasons.push(`PROFILE_${String(requestedLabel).toUpperCase()}_MAPPED_TO_${osrmProfile.toUpperCase()}`);
      }

      const rawConfidence = bestMatch.confidence;
      const confidence =
        isFiniteNumber(rawConfidence) && rawConfidence >= 0 && rawConfidence <= 1
          ? rawConfidence
          : 0;
      if (!isFiniteNumber(rawConfidence)) reasons.push("MATCH_CONFIDENCE_UNAVAILABLE");

      const rawCoordinates = bestMatch.geometry?.coordinates;
      const geometryValid =
        Array.isArray(rawCoordinates) &&
        rawCoordinates.length > 0 &&
        rawCoordinates.every(isCoordinatePair);
      const matchedCoordinates: [number, number][] = geometryValid ? rawCoordinates : [];

      const distanceMeters = isFiniteNumber(bestMatch.distance) ? Math.round(bestMatch.distance) : 0;
      const durationSeconds = isFiniteNumber(bestMatch.duration) ? Math.round(bestMatch.duration) : 0;
      if (!isFiniteNumber(bestMatch.distance) || !isFiniteNumber(bestMatch.duration)) {
        reasons.push("MATCH_METRICS_UNAVAILABLE");
      }

      const tracepoints = Array.isArray(raw.tracepoints) ? raw.tracepoints : [];
      const matchedPointCount = tracepoints.filter(
        (point: any) => point != null && point.matchings_index != null,
      ).length;

      let status: MapMatchStatus;
      if (tracepoints.length === 0) {
        status = "partial";
        reasons.push("MATCH_POINT_DETAILS_UNAVAILABLE");
      } else if (matchedPointCount === 0) {
        status = "unmatched";
        reasons.push("NO_INPUT_POINTS_MATCHED");
      } else if (matchedPointCount < dto.coordinates.length) {
        status = "partial";
        reasons.push("SOME_INPUT_POINTS_UNMATCHED");
      } else {
        status = "matched";
      }

      if (!geometryValid) {
        status = status === "unmatched" ? "unmatched" : "partial";
        reasons.push("MATCHED_GEOMETRY_UNAVAILABLE");
      }
      if (!isFiniteNumber(rawConfidence) && status === "matched") status = "partial";

      return {
        success: status === "matched" || status === "partial",
        status,
        confidence,
        matchedCoordinates,
        inputCoordinates: dto.coordinates,
        distanceMeters,
        durationSeconds,
        matchCount: raw.matchings.length,
        profile: requestedProfile,
        profileAdjusted,
        reason: reasons.length ? reasons.join("; ") : undefined,
      };
    } catch (err) {
      this.logger?.warn("OSRM map-matching unavailable", { error: (err as Error).message });
      return this.unavailable(
        dto,
        requestedProfile,
        profileAdjusted,
        `OSRM_MATCH_UNAVAILABLE: ${(err as Error).message}`,
      );
    } finally {
      clearTimeout(timeout);
    }
  }

  private unavailable(
    dto: MapMatchRequestDto,
    profile: RouteProfile,
    profileAdjusted: boolean,
    reason: string,
  ): MapMatchResult {
    return {
      success: false,
      status: "unavailable",
      confidence: 0,
      matchedCoordinates: [],
      inputCoordinates: dto.coordinates,
      distanceMeters: 0,
      durationSeconds: 0,
      matchCount: 0,
      profile,
      profileAdjusted,
      reason,
    };
  }

  private unmatched(
    dto: MapMatchRequestDto,
    profile: RouteProfile,
    profileAdjusted: boolean,
    reason: string,
  ): MapMatchResult {
    return {
      success: false,
      status: "unmatched",
      confidence: 0,
      matchedCoordinates: [],
      inputCoordinates: dto.coordinates,
      distanceMeters: 0,
      durationSeconds: 0,
      matchCount: 0,
      profile,
      profileAdjusted,
      reason,
    };
  }
}
