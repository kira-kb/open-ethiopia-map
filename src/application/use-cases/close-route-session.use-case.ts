import { IRouteSessionRepository } from "../../domain/interfaces/route-session-repository.interface";
import { SessionCache } from "../../infrastructure/cache/session.cache";
import { IEventBus, Logger } from "../../domain/interfaces";
import { RouteCompleted } from "../../domain/events/route-session.events";

export interface CloseRouteSessionCommand {
  tenantId?: string;
  sessionId: string;
  reason: "completed" | "cancelled";
}

const noopLogger: Logger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
};

export class CloseRouteSessionUseCase {
  constructor(
    private readonly repo: IRouteSessionRepository,
    private readonly cache: SessionCache,
    private readonly eventBus: IEventBus,
    private readonly logger: Logger = noopLogger,
  ) {}

  async execute(command: CloseRouteSessionCommand): Promise<void> {
    const tenantId = command.tenantId || "default";
    const session = await this.repo.findSessionById(command.sessionId, tenantId);
    if (!session) return;

    if (session.status !== "active") {
      // Idempotent close: clean any stale cache entry but do not republish.
      await this.invalidateSafely(command.sessionId, tenantId, session.deliveryId);
      return;
    }

    const status = command.reason === "completed" ? "completed" : "cancelled";
    const updatedCount = await this.repo.updateSessionStatus(command.sessionId, status, tenantId);
    await this.invalidateSafely(command.sessionId, tenantId, session.deliveryId);

    // A concurrent close may have won the conditional update. Never publish a
    // completion event for a transition this call did not commit.
    if (!updatedCount) return;

    const updated = await this.repo.findSessionById(command.sessionId, tenantId);
    if (!updated) {
      this.logger.error("Route session disappeared immediately after close", {
        sessionId: command.sessionId,
        tenantId,
      });
      return;
    }

    await this.eventBus.publish(
      new RouteCompleted(
        updated.id,
        updated.deliveryId,
        updated.currentRevision,
        updated.provider,
      ),
    );
  }

  private async invalidateSafely(
    sessionId: string,
    tenantId: string,
    deliveryId: string,
  ): Promise<void> {
    try {
      await this.cache.invalidate(sessionId, tenantId, deliveryId);
    } catch (err) {
      this.logger.warn("Failed to invalidate route session cache after close", {
        sessionId,
        tenantId,
        error: (err as Error).message,
      });
    }
  }
}
