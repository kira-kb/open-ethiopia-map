import {
  IRouteSessionRepository,
} from "../../domain/interfaces/route-session-repository.interface";
import { IEventBus, Logger } from "../../domain/interfaces";
import { RouteReplanned } from "../../domain/events";
import { RouteSession, RouteRevision, ReplanReason } from "../../domain/entities/route-session.entity";
import { RoutingError } from "../../domain/errors/routing.errors";
import { SessionCache } from "../../infrastructure/cache/session.cache";
import { PlanRouteUseCase } from "./plan-route.use-case";

export interface ReplanRouteSessionCommand {
  tenantId?: string;
  sessionId: string;
  origin?: { lat: number; lng: number };
  destination?: { lat: number; lng: number };
  stops?: { lat: number; lng: number }[];
  profile?: string;
  reason: ReplanReason;
}

export class ReplanRouteSessionUseCase {
  constructor(
    private readonly sessionRepo: IRouteSessionRepository,
    private readonly planRoute: PlanRouteUseCase,
    private readonly sessionCache: SessionCache,
    private readonly logger: Logger,
    private readonly eventBus: IEventBus,
  ) {}

  async execute(command: ReplanRouteSessionCommand): Promise<{
    session: RouteSession;
    revision: RouteRevision;
  }> {
    const tenantId = command.tenantId || "default";
    const session = await this.sessionRepo.findSessionById(command.sessionId, tenantId);
    if (!session) {
      throw new RoutingError("NOT_FOUND", "Route session not found", 404);
    }
    if (!session.isActive) {
      throw new RoutingError(
        "CONFLICT",
        `Cannot replan a ${session.status} route session`,
        409,
        { sessionId: session.id, status: session.status },
      );
    }

    const origin = command.origin || { lat: session.origin.latitude, lng: session.origin.longitude };
    const destination = command.destination || { lat: session.destination.latitude, lng: session.destination.longitude };
    const profile = command.profile || session.profile;
    const expectedVersion = session.currentRevision;

    const start = Date.now();
    const result = await this.planRoute.execute({
      origin,
      destination,
      stops: command.stops,
      profile,
      alternatives: 0,
      steps: true,
      tenantId,
      sessionId: command.sessionId,
      deliveryId: session.deliveryId,
    });
    const processingTimeMs = Date.now() - start;

    if (!result.routes.length) {
      throw new RoutingError("NO_ROUTE", "No route found for replan", 404);
    }

    const route = result.routes[0];
    const instructions = (route.steps || []).map((s: any) => ({
      instruction: s.instruction,
      distance: s.distance?.value ?? s.distance,
      duration: s.duration?.value ?? s.duration,
      type: s.type,
      modifier: s.modifier,
    }));

    // The repository claims the expected version and status atomically. A
    // concurrent replan or close makes this return null instead of silently
    // appending a duplicate revision or moving currentRevision backwards.
    const revision = await this.sessionRepo.appendRevisionChecked({
      tenantId,
      sessionId: command.sessionId,
      version: expectedVersion + 1,
      previousRevisionId: session.latestRevision?.id ?? null,
      provider: route.provider,
      profile,
      geometry: route.geometry,
      distanceMeters: route.distance?.value ?? route.distance,
      durationSeconds: route.duration?.value ?? route.duration,
      instructions: instructions.length ? instructions : null,
      reason: command.reason,
      processingTimeMs,
      cacheHit: result.cached,
    }, expectedVersion, session.status);

    if (!revision) {
      throw new RoutingError(
        "CONFLICT",
        "Cannot replan: route session changed while planning",
        409,
        { sessionId: command.sessionId, expectedVersion },
      );
    }

    try {
      await this.sessionCache.invalidate(command.sessionId, tenantId, session.deliveryId);
    } catch (err) {
      this.logger.warn("Failed to invalidate route session cache after replan", {
        sessionId: command.sessionId,
        error: (err as Error).message,
      });
    }

    await this.eventBus.publish(new RouteReplanned(
      command.sessionId, session.deliveryId, revision.version, command.reason, route.provider, processingTimeMs,
    ));

    const updated = await this.sessionRepo.findSessionById(command.sessionId, tenantId);
    if (!updated) {
      throw new RoutingError("NOT_FOUND", "Failed to load updated route session", 404);
    }

    return { session: updated, revision };
  }
}
