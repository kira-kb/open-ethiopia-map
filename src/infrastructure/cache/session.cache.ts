import { ICache, Logger } from "../../domain/interfaces";
import { RouteGeometry, RouteInstruction } from "../../domain/entities/route-session.entity";

export interface CachedSession {
  id: string;
  deliveryId: string;
  provider: string;
  profile: string;
  distanceMeters: number;
  durationSeconds: number;
  geometry: RouteGeometry;
  instructions: RouteInstruction[] | null;
  currentRevision: number;
  status: string;
}

const SESSION_TTL = 86400; // 24 hours
const DEFAULT_TENANT_ID = "default";

const noopLogger: Logger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
};

export class SessionCache {
  private readonly prefix = "session:";

  constructor(
    private readonly cache: ICache,
    private readonly logger: Logger = noopLogger,
  ) {}

  private key(sessionId: string, tenantId: string): string {
    return `${this.prefix}${tenantId}:${sessionId}`;
  }

  private deliveryKey(deliveryId: string, tenantId: string): string {
    return `${this.prefix}${tenantId}:delivery:${deliveryId}`;
  }

  private async read<T>(key: string): Promise<T | null> {
    try {
      return await this.cache.get<T>(key);
    } catch (err) {
      this.logger.warn("Session cache read failed", {
        key,
        error: (err as Error).message,
      });
      return null;
    }
  }

  private async write<T>(key: string, value: T): Promise<void> {
    try {
      await this.cache.set(key, value, SESSION_TTL);
    } catch (err) {
      this.logger.warn("Session cache write failed", {
        key,
        error: (err as Error).message,
      });
    }
  }

  private async remove(key: string): Promise<void> {
    try {
      await this.cache.del(key);
    } catch (err) {
      this.logger.warn("Session cache invalidation failed", {
        key,
        error: (err as Error).message,
      });
    }
  }

  /** Only active sessions are served; stale completed entries are ignored. */
  async get(sessionId: string, tenantId: string = DEFAULT_TENANT_ID): Promise<CachedSession | null> {
    const data = await this.read<CachedSession>(this.key(sessionId, tenantId));
    if (!data || data.status !== "active") return null;

    // Sliding TTL: refresh expiration on active sessions so long routes do not evict.
    await this.write(this.key(sessionId, tenantId), data);
    if (data.deliveryId) {
      await this.write(this.deliveryKey(data.deliveryId, tenantId), sessionId);
    }
    return data;
  }

  async getSessionIdByDeliveryId(
    deliveryId: string,
    tenantId: string = DEFAULT_TENANT_ID,
  ): Promise<string | null> {
    const sessionId = await this.read<string>(this.deliveryKey(deliveryId, tenantId));
    return typeof sessionId === "string" && sessionId.length > 0 ? sessionId : null;
  }

  async set(session: CachedSession, tenantId: string = DEFAULT_TENANT_ID): Promise<void> {
    if (session.status !== "active") {
      await this.invalidate(session.id, tenantId, session.deliveryId);
      return;
    }

    await this.write(this.key(session.id, tenantId), session);
    if (session.deliveryId) {
      await this.write(this.deliveryKey(session.deliveryId, tenantId), session.id);
    }
  }

  async invalidate(
    sessionId: string,
    tenantId: string = DEFAULT_TENANT_ID,
    deliveryId?: string,
  ): Promise<void> {
    await this.remove(this.key(sessionId, tenantId));
    if (deliveryId) {
      await this.remove(this.deliveryKey(deliveryId, tenantId));
    }
  }
}
