import { createHash } from "crypto";
import { IRouteProvider } from "../../domain/interfaces";
import { ICache } from "../../domain/interfaces";
import { Logger } from "../../domain/interfaces";
import { IMetricsRegistry } from "../../domain/interfaces";
import { IEventBus } from "../../domain/interfaces";
import { incrementMetric, observeMetric } from "../../infrastructure/metrics/safe-metrics";
import { Coordinates, Distance, Duration, parseProfile } from "../../domain/value-objects";
import { PackManRoute } from "../../domain/entities";
import { RouteCalculated } from "../../domain/events";
import { RoutingError } from "../../domain/errors/routing.errors";
import {
  buildObservedEtaCacheKey,
  buildRouteCacheKey,
} from "../../infrastructure/utils/route-cache-namespace";
import { config } from "../../infrastructure/config";
import { EtaEnhancer } from "../../domain/services/routing/eta-enhancer";
import { CityGuard } from "../../domain/services/routing/city-guard";
import { RoadRestrictionService } from "../../domain/services/routing/road-restriction.service";
import {
  ObservedTrafficMultiplier,
  ObservedTrafficService,
} from "../../domain/services/traffic/observed-traffic.service";
import { telemetryBucketStart } from "../../domain/services/traffic/telemetry-cell";
import {
  assertFiniteNonNegative,
  assertLineStringCoordinates,
  isFiniteNonNegative,
  isValidLineStringCoordinates,
} from "../../domain/services/routing/route-response-validation";

/** Warn when an endpoint lands this far from the requested coordinate. */
const MAX_ENDPOINT_SNAP_METERS = 150;

function routeFingerprint(route: PackManRoute): string {
  return createHash("md5")
    .update(JSON.stringify({
      id: route.id,
      provider: route.provider,
      distance: route.distance.inMeters(),
      duration: route.duration.inSeconds(),
      geometry: route.geometry.coordinates,
    }))
    .digest("hex");
}

function isUsableObservedEta(
  value: unknown,
  nowMs?: number,
): value is ObservedTrafficMultiplier {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<ObservedTrafficMultiplier>;
  if (
    (candidate.source !== "observed" && candidate.source !== "unavailable") ||
    !Number.isFinite(candidate.multiplier) ||
    (candidate.multiplier as number) <= 0
  ) {
    return false;
  }
  if (candidate.source === "observed") {
    if (!Number.isFinite(candidate.observedAtMs)) return false;
    if (nowMs !== undefined) {
      const evidenceAgeMs = nowMs - (candidate.observedAtMs as number);
      if (evidenceAgeMs > config.telemetry.maxSampleAgeSeconds * 1000) return false;
    }
  }
  return true;
}

function observedEtaTtlSeconds(
  observed: ObservedTrafficMultiplier,
  fallbackSeconds: number,
  requestTime: Date,
  bucketStartMs: number,
): number {
  // A negative overlay suppresses fresh evidence in this bucket. Its lifetime
  // must never outlive the bucket key it is cached under.
  const bucketRemainingMs = Math.max(
    0,
    bucketStartMs + config.telemetry.bucketSeconds * 1000 - requestTime.getTime(),
  );
  const freshnessRemainingMs = observed.source === "observed" &&
    Number.isFinite(observed.observedAtMs)
    ? config.telemetry.maxSampleAgeSeconds * 1000 -
      (requestTime.getTime() - (observed.observedAtMs as number))
    : Number.POSITIVE_INFINITY;
  const remainingMs = Math.min(bucketRemainingMs, freshnessRemainingMs);
  if (!Number.isFinite(remainingMs)) return fallbackSeconds;
  return Math.max(1, Math.min(fallbackSeconds, Math.floor(remainingMs / 1000)));
}

export interface PlanRouteCommand {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  stops?: { lat: number; lng: number }[];
  profile: string;
  alternatives?: number;
  steps?: boolean;
  lang?: "en" | "am";
  tenantId?: string;
  sessionId?: string;
  deliveryId?: string;
}

export class PlanRouteUseCase {
  constructor(
    private readonly routeProvider: IRouteProvider,
    private readonly cache: ICache,
    private readonly logger: Logger,
    private readonly metrics: IMetricsRegistry,
    private readonly eventBus: IEventBus,
    private readonly etaEnhancer: EtaEnhancer = new EtaEnhancer(),
    private readonly cityGuard: CityGuard = new CityGuard(),
    private readonly roadRestrictionService: RoadRestrictionService = new RoadRestrictionService(),
    private readonly cacheNamespace: string = "v1",
    private readonly maxRoutePoints: number = config.routeProvider.osrm.maxRoutePoints,
    private readonly observedTraffic?: ObservedTrafficService,
  ) {}

  async execute(command: PlanRouteCommand): Promise<{
    routes: PackManRoute[];
    cached: boolean;
  }> {
    const startedAt = Date.now();
    try {
      return await this.executeInternal(command);
    } catch (err) {
      incrementMetric(this.metrics, "map_route_errors", {});
      throw err;
    } finally {
      observeMetric(this.metrics, "map_route_plan_duration_ms", Date.now() - startedAt);
    }
  }

  private async executeInternal(command: PlanRouteCommand): Promise<{
    routes: PackManRoute[];
    cached: boolean;
  }> {
    const pointCount = (command.stops?.length || 0) + 2;
    if (pointCount > this.maxRoutePoints) {
      throw new RoutingError(
        "VALIDATION_ERROR",
        `Route request has ${pointCount} points; maximum is ${this.maxRoutePoints}`,
        400,
        { maxRoutePoints: this.maxRoutePoints },
      );
    }

    const origin = new Coordinates(command.origin.lat, command.origin.lng);
    const destination = new Coordinates(command.destination.lat, command.destination.lng);
    const stops = (command.stops || []).map((s) => new Coordinates(s.lat, s.lng));
    const profile = parseProfile(command.profile);

    // City & vehicle profile geofence check is enforced, not just logged.
    const cityCheck = this.cityGuard.validateProfileForRegion(origin, destination, profile);
    if (!cityCheck.isLegalProfile) {
      const message = cityCheck.warning || `Profile ${profile} is not permitted in ${cityCheck.city}`;
      this.logger.warn("Vehicle profile rejected for region", {
        city: cityCheck.city,
        profile,
        warning: message,
      });
      throw new RoutingError("PROFILE_NOT_ALLOWED", message, 400, {
        city: cityCheck.city,
        profile,
        suggestedProfile: cityCheck.suggestedProfile,
      });
    }

    const requestTime = new Date();
    const cacheKey = buildRouteCacheKey({
      namespace: this.cacheNamespace,
      origin,
      destination,
      stops,
      profile,
      alternatives: command.alternatives,
      lang: command.lang,
    });
    const cached = await this.cache.get<any[]>(cacheKey);
    if (cached && Array.isArray(cached) && cached.length > 0) {
      if (!this.isRehydratableCache(cached)) {
        incrementMetric(this.metrics, "map_route_cache", { result: "invalid" });
        this.logger.warn("Discarding invalid or synthetic cached route", { cacheKey });
        await this.cache.del(cacheKey);
      } else {
        incrementMetric(this.metrics, "map_route_cache", { result: "hit" });
        this.logger.info("Route cache hit", { cacheKey });
        await this.eventBus.publish(new RouteCalculated(
          origin.toKey(), destination.toKey(), profile, cached[0].provider || "osrm", 0, true,
        ));
        const staticRoutes = cached.map((r: any) => this.rehydrateCachedRoute(r));
        return {
          routes: await this.applyObservedEta(
            staticRoutes, command, profile, cacheKey, requestTime,
          ),
          cached: true,
        };
      }
    }

    incrementMetric(this.metrics, "map_route_cache", { result: "miss" });
    const start = Date.now();
    const result = await this.routeProvider.route({
      origin,
      destination,
      stops,
      profile,
      alternatives: command.alternatives || 0,
      steps: command.steps ?? true,
      lang: command.lang || "en",
      tenantId: command.tenantId,
      sessionId: command.sessionId,
      deliveryId: command.deliveryId,
    });
    const durationMs = Date.now() - start;

    if (!result || !Array.isArray(result.routes) || result.routes.length === 0) {
      throw new RoutingError("NO_ROUTE", "No road route was found for this request", 404);
    }
    if (result.provider === "emergency-fallback") {
      throw new RoutingError(
        "ROUTING_UNAVAILABLE",
        "Synthetic fallback routes are not valid road navigation",
        503,
      );
    }

    for (const r of result.routes) {
      this.validateProviderRoute(r);

      const farSnaps = (r.waypoints || []).filter(
        (wp) => (wp.snapDistance ?? 0) > MAX_ENDPOINT_SNAP_METERS,
      );
      if (farSnaps.length) {
        this.logger.warn("Route endpoint snapped far from requested point", {
          routeId: r.id,
          waypoints: farSnaps.map((wp) => ({
            index: wp.index,
            snapDistance: wp.snapDistance,
            lat: wp.coordinates.latitude,
            lng: wp.coordinates.longitude,
          })),
        });
      }

      // Check for active corridor construction or median barriers.
      const restrictionCheck = this.roadRestrictionService.checkRouteRestrictions(
        r.geometry.coordinates,
      );

      if (restrictionCheck.isBlocked) {
        throw new RoutingError(
          "ROAD_BLOCKED",
          "Route traverses a blocked or restricted road",
          409,
          { zones: restrictionCheck.violatingZones.map((z) => ({ id: z.id, name: z.name, reason: z.reason })) },
        );
      }

      if (restrictionCheck.hasRestrictions) {
        this.logger.warn("Route traverses a heavy-delay zone", {
          routeId: r.id,
          zones: restrictionCheck.violatingZones.map((z) => z.name),
        });
      }
    }

    // The shared cache holds tenant-independent provider/static data only.
    // Tenant-specific observed ETA is applied through a separate overlay below.
    await this.cache.set(cacheKey, result.routes, config.cache.ttl.route);
    const enhancedRoutes = await this.applyObservedEta(
      result.routes, command, profile, cacheKey, requestTime,
    );

    await this.eventBus.publish(new RouteCalculated(
      origin.toKey(), destination.toKey(), profile, result.provider, durationMs, false,
    ));

    return { routes: enhancedRoutes, cached: false };
  }

  private async applyObservedEta(
    routes: PackManRoute[],
    command: PlanRouteCommand,
    profile: ReturnType<typeof parseProfile>,
    cacheKey: string,
    requestTime: Date,
  ): Promise<PackManRoute[]> {
    const bucketStartMs = telemetryBucketStart(
      requestTime.getTime(),
      config.telemetry.bucketSeconds,
    );
    const overlayTtlSeconds = Math.max(
      1,
      Math.min(
        config.cache.ttl.route,
        config.telemetry.bucketSeconds + config.telemetry.maxSampleAgeSeconds,
      ),
    );

    const enhancedRoutes: PackManRoute[] = [];
    for (const route of routes) {
      const observed = await this.resolveObservedEta(
        route, command, profile, cacheKey, requestTime, bucketStartMs, overlayTtlSeconds,
      );
      const observedForEta = observed.source === "observed"
        ? { multiplier: observed.multiplier, zoneName: observed.zoneName }
        : undefined;
      enhancedRoutes.push(
        this.etaEnhancer.enhance(route, profile, requestTime, observedForEta).route,
      );
    }
    return enhancedRoutes;
  }

  private async resolveObservedEta(
    route: PackManRoute,
    command: PlanRouteCommand,
    profile: ReturnType<typeof parseProfile>,
    cacheKey: string,
    requestTime: Date,
    bucketStartMs: number,
    overlayTtlSeconds: number,
  ): Promise<ObservedTrafficMultiplier> {
    const tenantId = command.tenantId || "default";
    if (!this.observedTraffic) {
      incrementMetric(this.metrics, "map_route_overlay", {
        result: "disabled", profile,
      });
      return { source: "unavailable", multiplier: 1 };
    }

    const overlayKey = buildObservedEtaCacheKey({
      namespace: this.cacheNamespace,
      routeCacheKey: cacheKey,
      routeFingerprint: routeFingerprint(route),
      tenantId,
      profile,
      bucketStartMs,
    });

    const cached = await this.cache.get<ObservedTrafficMultiplier>(overlayKey);
    if (isUsableObservedEta(cached, requestTime.getTime())) {
      incrementMetric(this.metrics, "map_route_overlay", { result: "hit", profile });
      return cached;
    }

    if (cached) {
      incrementMetric(this.metrics, "map_route_overlay", { result: "stale", profile });
    }

    const observed = await this.observedTraffic.lookupMultiplier(
      route.geometry.coordinates,
      profile,
      tenantId,
      requestTime,
    );
    const overlay: ObservedTrafficMultiplier = isUsableObservedEta(
      observed, requestTime.getTime(),
    ) ? observed : { source: "unavailable", multiplier: 1 };

    await this.cache.set(
      overlayKey,
      overlay,
      observedEtaTtlSeconds(
        overlay, overlayTtlSeconds, requestTime, bucketStartMs,
      ),
    );
    incrementMetric(this.metrics, "map_route_overlay", {
      result: overlay.source, profile,
    });
    return overlay;
  }

  private validateProviderRoute(route: PackManRoute): void {
    assertFiniteNonNegative(route.distance?.value, "route distance");
    assertFiniteNonNegative(route.duration?.value, "route duration");
    if (route.geometry?.type !== "LineString") {
      throw new RoutingError(
        "PROVIDER_RESPONSE_INVALID",
        "Provider returned unsupported route geometry",
        502,
        { type: route.geometry?.type },
      );
    }
    assertLineStringCoordinates(route.geometry.coordinates, "route geometry");
  }

  private isRehydratableCache(routes: any[]): boolean {
    return routes.every((r) => {
      if (!r || typeof r.provider !== "string") return false;
      if (r.provider === "emergency-fallback" || r.provider === "cache") return false;
      if (!isFiniteNonNegative(r.distance?.value ?? r.distance)) return false;
      if (!isFiniteNonNegative(r.duration?.value ?? r.duration)) return false;
      return isValidLineStringCoordinates(r.geometry?.coordinates);
    });
  }

  private rehydrateCachedRoute(r: any): PackManRoute {
    const distanceVal = typeof r.distance?.value === "number" ? r.distance.value : r.distance;
    const durationVal = typeof r.duration?.value === "number" ? r.duration.value : r.duration;

    const waypoints = (r.waypoints || []).map((wp: any) => ({
      index: wp.index ?? 0,
      coordinates: new Coordinates(
        wp.coordinates?.latitude ?? wp.lat ?? 0,
        wp.coordinates?.longitude ?? wp.lng ?? 0,
      ),
      snapDistance: wp.snapDistance ?? wp.distance,
    }));

    const steps = (r.steps || []).map((s: any) => {
      const sDistVal = typeof s.distance?.value === "number" ? s.distance.value : (typeof s.distance === "number" ? s.distance : 0);
      const sDurVal = typeof s.duration?.value === "number" ? s.duration.value : (typeof s.duration === "number" ? s.duration : 0);
      return {
        instruction: s.instruction || "",
        distance: new Distance(sDistVal, s.distance?.unit || "m"),
        duration: new Duration(sDurVal, s.duration?.unit || "s"),
        type: s.type || "",
        modifier: s.modifier || "",
        geometry: s.geometry || { type: "LineString", coordinates: [] },
      };
    });

    return new PackManRoute(
      r.id,
      { type: "LineString", coordinates: r.geometry.coordinates },
      new Distance(distanceVal, r.distance?.unit || "m"),
      new Duration(durationVal, r.duration?.unit || "s"),
      waypoints,
      r.provider,
      steps,
    );
  }
}
