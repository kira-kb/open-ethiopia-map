import {
  IRouteSessionRepository,
} from "../../domain/interfaces/route-session-repository.interface";
import { IEventBus, ICache, Logger, IMetricsRegistry } from "../../domain/interfaces";
import { RouteCreated, RouteCacheHit, RouteCacheMiss } from "../../domain/events";
import { RouteSession } from "../../domain/entities/route-session.entity";
import { Coordinates } from "../../domain/value-objects";
import { RoutingError } from "../../domain/errors/routing.errors";
import { buildRouteCacheKey } from "../../infrastructure/utils/route-cache-namespace";
import { SessionCache } from "../../infrastructure/cache/session.cache";
import { PlanRouteUseCase } from "./plan-route.use-case";

export interface CreateRouteSessionCommand {
  tenantId?: string;
  deliveryId: string;
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  stops?: { lat: number; lng: number }[];
  profile: string;
}

export class CreateRouteSessionUseCase {
  constructor(
    private readonly sessionRepo: IRouteSessionRepository,
    private readonly planRoute: PlanRouteUseCase,
    private readonly cache: ICache,
    private readonly sessionCache: SessionCache,
    private readonly logger: Logger,
    private readonly metrics: IMetricsRegistry,
    private readonly eventBus: IEventBus,
    private readonly cacheNamespace: string = "v1",
  ) {}

  async execute(command: CreateRouteSessionCommand): Promise<{
    session: RouteSession;
    cached: boolean;
  }> {
    const tenantId = command.tenantId || "default";

    // A delivery owns exactly one canonical session. Repeated or concurrent
    // creates must return that session instead of planning/persisting again.
    const existing = await this.sessionRepo.findSessionByDeliveryId(command.deliveryId, tenantId);
    if (existing) {
      this.logger.info("Route session already exists for delivery", {
        deliveryId: command.deliveryId,
        sessionId: existing.id,
        tenantId,
      });
      return { session: existing, cached: false };
    }

    const origin = new Coordinates(command.origin.lat, command.origin.lng);
    const destination = new Coordinates(command.destination.lat, command.destination.lng);
    const stops = (command.stops || []).map((s) => new Coordinates(s.lat, s.lng));
    const cacheKey = buildRouteCacheKey({
      namespace: this.cacheNamespace,
      origin,
      destination,
      stops,
      profile: command.profile,
      alternatives: 0,
      lang: "en",
    });

    const start = Date.now();
    const result = await this.planRoute.execute({
      origin: command.origin,
      destination: command.destination,
      stops: command.stops,
      profile: command.profile,
      alternatives: 0,
      steps: true,
      tenantId: command.tenantId,
      deliveryId: command.deliveryId,
    });
    const processingTimeMs = Date.now() - start;

    if (!result.routes.length) {
      throw new RoutingError("NO_ROUTE", "No route found for this delivery", 404);
    }

    const route = result.routes[0];
    const cached = result.cached;

    if (cached) {
      this.logger.info("Route session cache hit", { cacheKey, deliveryId: command.deliveryId });
      await this.eventBus.publish(new RouteCacheHit(cacheKey, null, route.provider, command.profile));
    } else {
      await this.eventBus.publish(new RouteCacheMiss(cacheKey, route.provider, command.profile));
    }

    const { session, created } = await this.persistResults(
      command, cacheKey, route, cached, tenantId,
    );

    if (created) {
      await this.eventBus.publish(new RouteCreated(
        session.id, command.deliveryId, route.provider, command.profile, cached, processingTimeMs,
      ));
    }

    return { session, cached };
  }

  private async persistResults(
    command: CreateRouteSessionCommand,
    cacheKey: string,
    route: any,
    cacheHit: boolean,
    tenantId: string,
  ): Promise<{ session: RouteSession; created: boolean }> {
    const instructions = (route.steps || []).map((s: any) => ({
      instruction: s.instruction,
      distance: s.distance?.value ?? s.distance,
      duration: s.duration?.value ?? s.duration,
      type: s.type,
      modifier: s.modifier,
    }));

    const result = await this.sessionRepo.createSession({
      tenantId,
      deliveryId: command.deliveryId,
      provider: route.provider,
      profile: command.profile,
      originLat: command.origin.lat,
      originLng: command.origin.lng,
      destLat: command.destination.lat,
      destLng: command.destination.lng,
      distanceMeters: route.distance?.value ?? route.distance,
      durationSeconds: route.duration?.value ?? route.duration,
      geometry: route.geometry,
      instructions: instructions.length ? instructions : null,
      routeHash: cacheKey,
      cacheHit,
    });

    await this.sessionCache.set({
      id: result.session.id,
      deliveryId: result.session.deliveryId,
      provider: result.session.provider,
      profile: result.session.profile,
      distanceMeters: result.session.distanceMeters,
      durationSeconds: result.session.durationSeconds,
      geometry: result.session.geometry,
      instructions: result.session.instructions,
      currentRevision: result.session.currentRevision,
      status: result.session.status,
    }, tenantId);

    return result;
  }
}
