import { config } from "../config";

export type RedisConnectionState =
  | "disconnected"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "unavailable";

/**
 * Shared ioredis settings for the cache client and the event bridge client.
 * Retries are driven by each owner so failure state stays explicit and command
 * calls fail fast instead of accumulating in an unbounded offline queue.
 */
export function redisClientOptions() {
  return {
    lazyConnect: true,
    connectTimeout: config.redis.connectTimeoutMs,
    commandTimeout: config.redis.commandTimeoutMs,
    maxRetriesPerRequest: 0,
    enableOfflineQueue: false as const,
    retryStrategy: () => null,
  };
}

export function redisReconnectDelayMs(attempt: number): number {
  if (!Number.isFinite(attempt) || attempt < 1) return config.redis.reconnectBaseDelayMs;
  let delay = config.redis.reconnectBaseDelayMs;
  for (let i = 1; i < Math.min(attempt, 31); i += 1) {
    delay = Math.min(config.redis.reconnectMaxDelayMs, delay * 2);
  }
  return Math.min(config.redis.reconnectMaxDelayMs, delay);
}
