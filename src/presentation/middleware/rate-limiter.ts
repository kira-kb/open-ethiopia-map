import { Response, NextFunction } from "express";
import { ICache, IMetricsRegistry, Logger } from "../../domain/interfaces";
import { incrementMetric } from "../../infrastructure/metrics/safe-metrics";
import { AuthenticatedRequest } from "./api-key-auth";

interface RateLimiterOptions {
  windowMs?: number;
  max: number | ((req: AuthenticatedRequest) => number);
  message?: string;
  keyFn?: (req: AuthenticatedRequest) => string;
  logger?: Logger;
  metrics?: IMetricsRegistry;
  /** Bound for the in-process fallback map; primarily useful in isolated tests. */
  maxFallbackKeys?: number;
}

const DEFAULT_FALLBACK_MAX_KEYS = 10000;

interface FallbackRecord {
  count: number;
  resetTime: number;
}

function defaultIdentity(req: AuthenticatedRequest): string {
  const tenant = req.tenantId || "anonymous";
  const keyId = req.apiKey?.id || "no-key";
  const ip = String(req.ip || req.headers["x-forwarded-for"] || req.socket?.remoteAddress || "unknown")
    .split(",")[0]
    .trim();
  return `${tenant}:${keyId}:${ip}`;
}

export function createRateLimiter(cache?: ICache, options?: RateLimiterOptions) {
  const windowMs = options?.windowMs || 60000;
  const message = options?.message || "Too many requests, please try again later.";
  const resolveMax = options?.max ?? 100;
  const identity = options?.keyFn || defaultIdentity;
  const logger = options?.logger;
  const metrics = options?.metrics;
  const fallbackMaxKeys = Math.max(
    1,
    Math.floor(options?.maxFallbackKeys ?? DEFAULT_FALLBACK_MAX_KEYS),
  );

  const memoryHits = new Map<string, FallbackRecord>();

  function allow(res: Response, max: number, remaining: number): void {
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, remaining)));
  }

  function reject(res: Response, max: number, retryAfterSeconds: number): void {
    res.setHeader("Retry-After", String(Math.max(1, Math.ceil(retryAfterSeconds))));
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", "0");
    res.status(429).json({ success: false, error: message, limit: max, windowMs });
  }

  function sweepExpired(now: number): void {
    for (const [key, record] of memoryHits) {
      if (now > record.resetTime) memoryHits.delete(key);
    }
  }

  function applyFallback(
    res: Response,
    next: NextFunction,
    now: number,
    max: number,
    clientKey: string,
    reason?: string,
  ): void {
    if (reason !== undefined) {
      logger?.warn("Rate-limit cache unavailable; using in-process limiter", { reason });
      incrementMetric(metrics, "map_rate_limit_cache_fallbacks", {});
    }

    sweepExpired(now);
    const record = memoryHits.get(clientKey);
    if (!record || now > record.resetTime) {
      if (!record && memoryHits.size >= fallbackMaxKeys) {
        const oldest = memoryHits.keys().next().value;
        if (oldest !== undefined) memoryHits.delete(oldest);
      }
      memoryHits.set(clientKey, { count: 1, resetTime: now + windowMs });
      res.setHeader("X-RateLimit-Limit", String(max));
      res.setHeader("X-RateLimit-Remaining", String(max - 1));
      next();
      return;
    }

    if (record.count >= max) {
      reject(res, max, (record.resetTime - now) / 1000);
      return;
    }

    record.count++;
    res.setHeader("X-RateLimit-Limit", String(max));
    res.setHeader("X-RateLimit-Remaining", String(Math.max(0, max - record.count)));
    next();
  }

  return async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    const max = typeof resolveMax === "function" ? resolveMax(req) : resolveMax;
    if (max <= 0) {
      reject(res, max, windowMs / 1000);
      return;
    }

    const clientKey = `ratelimit:${identity(req)}`;
    const now = Date.now();

    // A cache that cannot report availability is treated as unavailable. This
    // prevents silent no-op caches from turning into unlimited request paths.
    if (!cache || typeof cache.isAvailable !== "function" || !cache.isAvailable()) {
      applyFallback(
        res,
        next,
        now,
        max,
        clientKey,
        cache ? "cache does not report availability or is unavailable" : undefined,
      );
      return;
    }

    const ttlSeconds = Math.max(1, Math.ceil(windowMs / 1000));

    try {
      if (typeof cache.incrementWithTtl === "function") {
        const count = await cache.incrementWithTtl(clientKey, ttlSeconds);
        if (count > 0) {
          if (count > max) {
            reject(res, max, ttlSeconds);
            return;
          }
          allow(res, max, max - count);
          next();
          return;
        }
      } else if (typeof cache.increment === "function") {
        const count = await cache.increment(clientKey);
        if (count > 0) {
          if (count === 1) await cache.set(clientKey, count, ttlSeconds);
          if (count > max) {
            reject(res, max, ttlSeconds);
            return;
          }
          allow(res, max, max - count);
          next();
          return;
        }
      } else {
        const currentCount = (await cache.get<number>(clientKey)) || 0;
        if (currentCount >= max) {
          reject(res, max, ttlSeconds);
          return;
        }
        await cache.set(clientKey, currentCount + 1, ttlSeconds);
        allow(res, max, max - currentCount - 1);
        next();
        return;
      }

      applyFallback(
        res,
        next,
        now,
        max,
        clientKey,
        "cache returned no usable counter value",
      );
    } catch (err) {
      applyFallback(
        res,
        next,
        now,
        max,
        clientKey,
        (err as Error).message || "cache operation failed",
      );
    }
  };
}
