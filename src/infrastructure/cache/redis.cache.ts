import { ICache } from "../../domain/interfaces";
import { IMetricsRegistry, Logger } from "../../domain/interfaces";
import { incrementMetric } from "../metrics/safe-metrics";
import { config } from "../config";
import {
  RedisConnectionState,
  redisClientOptions,
  redisReconnectDelayMs,
} from "./redis-client-options";

type RedisClient = import("ioredis").Redis;

export class RedisCache implements ICache {
  private client: RedisClient | null = null;
  private state: RedisConnectionState = "disconnected";
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private connectPromise: Promise<void> | null = null;

  constructor(
    private readonly logger: Logger,
    private readonly prefix: string = "map:",
    private readonly clientFactory?: () => RedisClient,
    private readonly metrics?: IMetricsRegistry,
  ) {
    try {
      const client = this.clientFactory
        ? this.clientFactory()
        : (new (require("ioredis").default)(config.redis.url, redisClientOptions()) as RedisClient);
      client.on("ready", () => this.onReady());
      client.on("error", (err: Error) => this.onError(err));
      client.on("end", () => this.onEnd());
      this.client = client;
    } catch (err) {
      this.logger.warn("Redis client could not be initialized; cache is unavailable", {
        error: (err as Error).message,
      });
      this.client = null;
      this.state = "unavailable";
    }
  }

  async connect(): Promise<void> {
    if (!this.client) return;
    await this.attemptConnect();
  }

  getState(): RedisConnectionState {
    return this.state;
  }

  /** Distinguishes a real cache miss from a cache that cannot serve requests. */
  isAvailable(): boolean {
    return this.isUsable();
  }

  /** Real liveness probe for readiness checks; never assumes an unusable cache is healthy. */
  async ping(): Promise<boolean> {
    if (!this.isUsable()) return false;
    try {
      return (await this.client!.ping()) === "PONG";
    } catch (err) {
      this.fail("ping", err);
      return false;
    }
  }

  private attemptConnect(): Promise<void> {
    if (this.connectPromise) return this.connectPromise;
    const client = this.client;
    if (!client) return Promise.resolve();

    this.clearReconnectTimer();
    this.state = this.reconnectAttempts > 0 ? "reconnecting" : "connecting";

    this.connectPromise = client
      .connect()
      .then(() => {
        this.onReady();
      })
      .catch((err) => {
        this.logger.warn("Redis connection attempt failed", {
          error: (err as Error).message,
          attempt: this.reconnectAttempts + 1,
        });
        this.scheduleReconnect();
        throw err;
      })
      .finally(() => {
        this.connectPromise = null;
      });

    return this.connectPromise;
  }

  private onReady(): void {
    const wasReady = this.state === "connected";
    this.state = "connected";
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    if (!wasReady) {
      this.logger.info("Redis connection ready", { state: this.state });
    }
  }

  private onError(err: Error): void {
    this.logger.warn("Redis client error", { error: err.message, state: this.state });
    // The in-flight connect() promise reports its own failure and schedules recovery.
    if (this.connectPromise || this.state !== "connected") return;
    this.state = "reconnecting";
    this.scheduleReconnect();
  }

  private onEnd(): void {
    if (this.connectPromise) return;
    if (this.state !== "connected" && this.state !== "connecting") return;
    this.state = "reconnecting";
    this.scheduleReconnect();
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.state === "unavailable") return;

    if (this.reconnectAttempts >= config.redis.maxReconnectAttempts) {
      this.state = "unavailable";
      this.logger.error("Redis reconnect attempts exhausted; cache remains unavailable", {
        attempts: this.reconnectAttempts,
        state: this.state,
      });
      return;
    }

    const attempt = this.reconnectAttempts + 1;
    this.reconnectAttempts = attempt;
    this.state = "reconnecting";
    const delayMs = redisReconnectDelayMs(attempt);
    this.logger.warn("Scheduling Redis reconnect", { attempt, delayMs, state: this.state });
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.attemptConnect().catch(() => undefined);
    }, delayMs);
    this.reconnectTimer.unref?.();
  }

  private clearReconnectTimer(): void {
    if (!this.reconnectTimer) return;
    clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private isUsable(): boolean {
    return this.state === "connected" && this.client != null;
  }

  private key(k: string): string {
    return `${this.prefix}${k}`;
  }

  private record(operation: string, result: "hit" | "miss" | "ok" | "error" | "unavailable"): void {
    incrementMetric(this.metrics, "map_cache_operations", { operation, result });
  }

  private fail(operation: string, err: unknown): void {
    this.logger.warn("Redis cache operation failed", {
      operation,
      error: (err as Error).message,
      state: this.state,
    });
    this.record(operation, "error");
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.isUsable()) {
      this.record("get", "unavailable");
      return null;
    }
    const client = this.client!;
    try {
      const raw = await client.get(this.key(key));
      if (!raw) {
        this.record("get", "miss");
        return null;
      }
      this.record("get", "hit");
      return JSON.parse(raw) as T;
    } catch (err) {
      this.fail("get", err);
      return null;
    }
  }

  async mget<T>(keys: string[]): Promise<Array<T | null>> {
    if (keys.length === 0) return [];
    if (!this.isUsable()) {
      this.record("mget", "unavailable");
      return keys.map(() => null);
    }
    try {
      const raw = await this.client!.mget(...keys.map((key) => this.key(key)));
      const values = raw.map((value) => (value ? JSON.parse(value) as T : null));
      this.record("mget", values.some((value) => value !== null) ? "hit" : "miss");
      return values;
    } catch (err) {
      this.fail("mget", err);
      return keys.map(() => null);
    }
  }

  async set<T>(key: string, value: T, ttlSeconds?: number): Promise<void> {
    if (!this.isUsable()) {
      this.record("set", "unavailable");
      return;
    }
    const client = this.client!;
    try {
      const k = this.key(key);
      const serialized = JSON.stringify(value);
      if (ttlSeconds) {
        await client.setex(k, ttlSeconds, serialized);
      } else {
        await client.set(k, serialized);
      }
      this.record("set", "ok");
    } catch (err) {
      this.fail("set", err);
    }
  }

  async del(key: string): Promise<void> {
    if (!this.isUsable()) {
      this.record("del", "unavailable");
      return;
    }
    try {
      await this.client!.del(this.key(key));
      this.record("del", "ok");
    } catch (err) {
      this.fail("del", err);
    }
  }

  async delPattern(pattern: string): Promise<number> {
    if (!this.isUsable()) {
      this.record("del_pattern", "unavailable");
      return 0;
    }
    try {
      const client = this.client!;
      const fullPattern = this.key(pattern);
      let cursor = "0";
      let deleted = 0;
      do {
        const [nextCursor, keys] = await client.scan(
          cursor, "MATCH", fullPattern, "COUNT", 100,
        );
        cursor = nextCursor;
        if (keys.length > 0) {
          await client.del(...keys);
          deleted += keys.length;
        }
      } while (cursor !== "0");
      this.record("del_pattern", deleted > 0 ? "hit" : "miss");
      return deleted;
    } catch (err) {
      this.fail("del_pattern", err);
      return 0;
    }
  }

  async exists(key: string): Promise<boolean> {
    if (!this.isUsable()) {
      this.record("exists", "unavailable");
      return false;
    }
    try {
      const result = await this.client!.exists(this.key(key));
      this.record("exists", result === 1 ? "hit" : "miss");
      return result === 1;
    } catch (err) {
      this.fail("exists", err);
      return false;
    }
  }

  async increment(key: string): Promise<number> {
    if (!this.isUsable()) {
      this.record("increment", "unavailable");
      return 0;
    }
    try {
      const value = await this.client!.incr(this.key(key));
      this.record("increment", "ok");
      return value;
    } catch (err) {
      this.fail("increment", err);
      return 0;
    }
  }

  async incrementWithTtl(key: string, ttlSeconds: number): Promise<number> {
    if (!this.isUsable()) {
      this.record("increment_with_ttl", "unavailable");
      throw new Error("Redis cache is unavailable");
    }
    const k = this.key(key);
    const client = this.client!;
    try {
      const value = await client.incr(k);
      if (value === 1 && ttlSeconds > 0) {
        try {
          await client.expire(k, ttlSeconds);
        } catch (err) {
          // The count is still enforced; log the missing expiry instead of
          // silently opening the limiter when only TTL setup failed.
          this.fail("increment_with_ttl_expire", err);
        }
      }
      this.record("increment_with_ttl", "ok");
      return value;
    } catch (err) {
      this.fail("increment_with_ttl", err);
      throw err;
    }
  }

  async getAndSet<T>(
    key: string,
    factory: () => Promise<T>,
    ttlSeconds?: number,
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached != null) return cached;

    const value = await factory();
    await this.set(key, value, ttlSeconds);
    return value;
  }

  public getRawClient(): RedisClient | null {
    return this.isUsable() ? this.client : null;
  }
}
