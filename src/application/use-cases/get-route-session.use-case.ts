import {
  IRouteSessionRepository,
} from "../../domain/interfaces/route-session-repository.interface";
import { Logger } from "../../domain/interfaces";
import { RouteSession } from "../../domain/entities/route-session.entity";
import { SessionCache } from "../../infrastructure/cache/session.cache";

export class GetRouteSessionUseCase {
  constructor(
    private readonly sessionRepo: IRouteSessionRepository,
    private readonly sessionCache: SessionCache,
    private readonly logger: Logger,
  ) {}

  async execute(sessionId: string, tenantId: string = "default"): Promise<RouteSession | null> {
    const session = await this.sessionRepo.findSessionById(sessionId, tenantId);
    if (!session) return null;

    await this.refreshCache(session, tenantId);
    return session;
  }

  async executeByDeliveryId(
    deliveryId: string,
    tenantId: string = "default",
  ): Promise<RouteSession | null> {
    // The cache is only a deliveryId -> sessionId hint; DB state is authoritative.
    const cachedSessionId = await this.sessionCache.getSessionIdByDeliveryId(deliveryId, tenantId);
    if (cachedSessionId) {
      const cachedSession = await this.sessionCache.get(cachedSessionId, tenantId);
      const session = await this.sessionRepo.findSessionById(cachedSessionId, tenantId);

      if (
        session &&
        session.deliveryId === deliveryId &&
        session.isActive &&
        (!cachedSession || cachedSession.deliveryId === deliveryId)
      ) {
        return session;
      }

      if (cachedSession && cachedSession.deliveryId !== deliveryId) {
        this.logger.warn("Discarding stale session cache entry", {
          tenantId,
          deliveryId,
          cachedSessionId,
        });
        await this.sessionCache.invalidate(cachedSessionId, tenantId, cachedSession.deliveryId);
      }
    }

    const session = await this.sessionRepo.findSessionByDeliveryId(deliveryId, tenantId);
    if (!session) return null;

    await this.refreshCache(session, tenantId);
    return session;
  }

  private async refreshCache(session: RouteSession, tenantId: string): Promise<void> {
    if (!session.isActive) {
      await this.sessionCache.invalidate(session.id, tenantId, session.deliveryId);
      return;
    }

    await this.sessionCache.set({
      id: session.id,
      deliveryId: session.deliveryId,
      provider: session.provider,
      profile: session.profile,
      distanceMeters: session.distanceMeters,
      durationSeconds: session.durationSeconds,
      geometry: session.geometry,
      instructions: session.instructions,
      currentRevision: session.currentRevision,
      status: session.status,
    }, tenantId);
  }
}
