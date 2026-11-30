import fs from "fs";
import os from "os";
import path from "path";
import { EventEmitter } from "events";
import { afterEach, describe, expect, it, vi } from "vitest";

import { ApiKey } from "../../src/domain/entities/api-key.entity";
import { IMetricsRegistry, Logger } from "../../src/domain/interfaces";
import { HealthController } from "../../src/presentation/controllers/health.controller";
import { config } from "../../src/infrastructure/config";
import { TileController } from "../../src/presentation/controllers/tile.controller";
import {
  AuthenticatedRequest,
  redactApiKeyId,
} from "../../src/presentation/middleware/api-key-auth";
import { createErrorHandler } from "../../src/presentation/middleware/error-handler";
import {
  createRequestLogger,
  requestRouteClass,
} from "../../src/presentation/middleware/request-logger";
import {
  detectTileContentType,
  DiskTileCache,
} from "../../src/infrastructure/cache/disk-tile-cache";

interface LogEntry {
  level: string;
  message: string;
  meta: Record<string, unknown>;
}

function makeLogger(): { logger: Logger; entries: LogEntry[] } {
  const entries: LogEntry[] = [];
  const record = (level: string) => (message: string, meta?: Record<string, unknown>) => {
    entries.push({ level, message, meta: meta || {} });
  };
  return {
    logger: {
      info: record("info"),
      warn: record("warn"),
      error: record("error"),
      debug: record("debug"),
    },
    entries,
  };
}

class FakeMetrics implements IMetricsRegistry {
  readonly counters: Array<{ name: string; labels?: Record<string, string> }> = [];
  readonly histograms: Array<{ name: string; labels?: Record<string, string> }> = [];

  incrementCounter(name: string, labels?: Record<string, string>): void {
    this.counters.push({ name, labels });
  }

  observeHistogram(name: string, _value: number, labels?: Record<string, string>): void {
    this.histograms.push({ name, labels });
  }

  setGauge(): void {}

  async timing<T>(_name: string, fn: () => Promise<T>): Promise<T> {
    return fn();
  }
}

function makeJsonResponse(): any {
  return {
    statusCode: 200,
    headers: {} as Record<string, string>,
    body: null as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
    setHeader(name: string, value: string) {
      this.headers[name.toLowerCase()] = value;
      return this;
    },
    send(body: unknown) {
      this.body = body;
      return this;
    },
  };
}

function validKey(): ApiKey {
  return new ApiKey({
    id: "key_1234567890",
    tenantId: "tenant-a",
    name: "Test key",
    keyPrefix: "pk_live_test1234",
    keyHash: "salt:hash",
    role: "public",
    permissions: ["tiles:read"],
    rateLimit: 1200,
    allowedOrigins: ["*"],
    isActive: true,
    expiresAt: null,
    revokedAt: null,
    createdAt: new Date().toISOString(),
    lastUsedAt: null,
  });
}

function pngBytes(): Buffer {
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.from([0x00, 0x00, 0x00, 0x0d]),
    Buffer.from("IHDR"),
    Buffer.alloc(13),
    Buffer.alloc(12),
  ]);
}

describe("Phase 7 — health endpoints", () => {
  it("keeps liveness process-only even when dependencies are unavailable", async () => {
    const ping = vi.fn(async () => {
      throw new Error("database unavailable");
    });
    const controller = new HealthController(undefined, { database: { ping } });
    const res = makeJsonResponse();

    await controller.live({} as any, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe("live");
    expect(ping).not.toHaveBeenCalled();
  });

  it("reports readiness from real database and Redis probes", async () => {
    const controller = new HealthController(
      {
        checkHealthDetails: async () => new Map([
          ["osrm", {
            healthy: true,
            latencyMs: 4,
            consecutiveFailures: 0,
            lastCheckedAt: new Date(),
          }],
        ]),
      } as any,
      {
        database: { ping: async () => ({ healthy: true, latencyMs: 2 }) },
        cache: { getState: () => "connected", ping: async () => true },
        eventBridge: { getState: () => "connected" },
      },
    );
    const res = makeJsonResponse();

    await controller.ready({} as any, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe("ready");
    expect(res.body.checks.postgres).toEqual({ status: "healthy", latencyMs: 2 });
    expect(res.body.checks.redis).toEqual({ status: "healthy" });
  });

  it("ignores unhealthy providers that are not configured as primary or fallback", async () => {
    const configured = config.routeProvider.primary;
    const controller = new HealthController(
      {
        checkHealthDetails: async () => new Map([
          [configured, {
            healthy: true,
            latencyMs: 4,
            consecutiveFailures: 0,
            lastCheckedAt: new Date(),
          }],
          ["unconfigured-unhealthy", {
            healthy: false,
            consecutiveFailures: 3,
            lastCheckedAt: new Date(),
          }],
        ]),
      } as any,
      {
        database: { ping: async () => ({ healthy: true, latencyMs: 2 }) },
        cache: { getState: () => "connected", ping: async () => true },
      },
    );
    const res = makeJsonResponse();

    await controller.ready({} as any, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.checks.routeProviders.status).toBe("healthy");
    expect(res.body.checks.routeProviders.providers["unconfigured-unhealthy"].status).toBe("unhealthy");
    expect(res.body.checks.routeProviders.providers["unconfigured-unhealthy"].required).toBe(false);
  });

  it("reports 200 degraded when optional dependencies are unavailable", async () => {
    const configured = config.routeProvider.primary;
    const controller = new HealthController(
      {
        checkHealthDetails: async () => new Map([
          [configured, {
            healthy: false,
            consecutiveFailures: 3,
            lastCheckedAt: new Date(),
          }],
        ]),
      } as any,
      {
        database: { ping: async () => ({ healthy: true, latencyMs: 2 }) },
        cache: { getState: () => "unavailable" },
        eventBridge: { getState: () => "unavailable" },
      },
    );
    const res = makeJsonResponse();

    await controller.ready({} as any, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe("degraded");
    expect(res.body.checks.postgres.status).toBe("healthy");
    expect(res.body.checks.redis.status).toBe("unhealthy");
    expect(res.body.checks.eventBridge.status).toBe("unhealthy");
    expect(res.body.checks.routeProviders.status).toBe("degraded");
  });

  it("returns 503 when the database probe fails", async () => {
    const controller = new HealthController(undefined, {
      database: { ping: async () => { throw new Error("connection refused"); } },
      cache: { getState: () => "connected", ping: async () => true },
    });
    const res = makeJsonResponse();

    await controller.ready({} as any, res);

    expect(res.statusCode).toBe(503);
    expect(res.body.status).toBe("not_ready");
    expect(res.body.checks.postgres).toEqual({ status: "unhealthy" });
  });
});

describe("Phase 7 — correlation logging", () => {
  it("propagates correlation, tenant, and redacted key context without polluting metrics", () => {
    const { logger, entries } = makeLogger();
    const metrics = new FakeMetrics();
    const middleware = createRequestLogger(logger, metrics);
    const req: AuthenticatedRequest = {
      headers: { "x-correlation-id": "corr_123" },
      method: "GET",
      path: "/api/v1/map/tiles/dark/1/0/0.png",
      originalUrl: "/api/v1/map/tiles/dark/1/0/0.png?key=secret",
    } as AuthenticatedRequest;
    const res = new EventEmitter() as EventEmitter & {
      statusCode: number;
      setHeader(name: string, value: string): void;
      headers: Record<string, string>;
    };
    res.statusCode = 200;
    res.headers = {};
    res.setHeader = (name, value) => {
      res.headers[name.toLowerCase()] = value;
    };

    middleware(req as any, res as any, () => {
      req.tenantId = "tenant-a";
      req.redactedKeyId = "abc123def456";
    });
    res.emit("finish");

    expect(res.headers["x-correlation-id"]).toBe("corr_123");
    expect(entries).toHaveLength(1);
    expect(entries[0].meta).toMatchObject({
      correlationId: "corr_123",
      tenantId: "tenant-a",
      keyId: "abc123def456",
    });
    for (const series of [...metrics.counters, ...metrics.histograms]) {
      expect(Object.keys(series.labels || {}).sort()).toEqual(["method", "route", "status"]);
      expect(JSON.stringify(series.labels)).not.toContain("tenant-a");
      expect(JSON.stringify(series.labels)).not.toContain("corr_123");
    }
    expect(requestRouteClass("/health/live")).toBe("ops");
    expect(requestRouteClass("/health/ready")).toBe("ops");
  });

  it("includes request context in error logs without changing the error response shape", () => {
    const { logger, entries } = makeLogger();
    const req = {
      correlationId: "corr_456",
      tenantId: "tenant-b",
      redactedKeyId: "feedbeefcafe",
    } as AuthenticatedRequest;
    const res = makeJsonResponse();

    createErrorHandler(logger)(new Error("boom"), req as any, res, () => {});

    expect(entries[0].meta).toMatchObject({
      correlationId: "corr_456",
      tenantId: "tenant-b",
      keyId: "feedbeefcafe",
    });
    expect(Object.keys(res.body).sort()).toEqual(["error", "success"]);
    expect(res.body.error).toEqual({ code: "INTERNAL_ERROR", message: "An unexpected error occurred" });
  });

  it("redacts the API key identifier used in logs", () => {
    const redacted = redactApiKeyId(validKey());

    expect(redacted).toMatch(/^[a-f0-9]{12}$/);
    expect(redacted).not.toContain("pk_live_test1234");
    expect(redacted).not.toContain("key_1234567890");
  });
});

describe("Phase 7 — bounded raster tile cache", () => {
  const tempDirs: string[] = [];

  afterEach(() => {
    vi.unstubAllGlobals();
    for (const dir of tempDirs.splice(0)) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  function makeCache(): DiskTileCache {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "phase7-tiles-"));
    tempDirs.push(dir);
    return new DiskTileCache(
      {
        directory: dir,
        maxBytes: 4096,
        maxFiles: 2,
        ttlMs: 60_000,
        maxObjectBytes: 2048,
      },
    );
  }

  it("validates image bytes and rejects path traversal keys", async () => {
    const cache = makeCache();
    const png = pngBytes();

    expect(detectTileContentType(png)).toBe("image/png");
    expect(detectTileContentType(Buffer.from("not an image"))).toBeNull();
    await expect(cache.set("dark:1:0:0", Buffer.from("not an image"))).rejects.toThrow("Invalid tile payload");
    await expect(cache.get("../dark:1:0:0")).rejects.toThrow("Invalid tile cache key");
  });

  it("enforces file-count and byte bounds", async () => {
    const cache = makeCache();
    const png = pngBytes();

    await cache.set("dark:1:0:0", png);
    await cache.set("dark:1:1:0", png);
    await cache.set("dark:1:0:1", png);

    const stats = await cache.stats();
    expect(stats.files).toBeLessThanOrEqual(2);
    expect(stats.bytes).toBeLessThanOrEqual(4096);
  });

  it("expires stale tiles", async () => {
    const cache = makeCache();
    await cache.set("dark:1:0:0", pngBytes());
    const stats = await cache.stats();
    const tileFile = path.join(stats.directory, "dark", "1", "0", "0.tile");
    const staleTime = new Date(Date.now() - 120_000);
    await fs.promises.utimes(tileFile, staleTime, staleTime);

    expect(await cache.get("dark:1:0:0")).toBeNull();
  });

  it("rejects invalid upstream tile payloads without caching or returning fake success", async () => {
    const set = vi.fn(async () => {});
    const controller = new TileController(undefined, undefined, undefined, {
      get: async () => null,
      set: set as any,
    });
    vi.stubGlobal("fetch", vi.fn(async () => new globalThis.Response("not a tile", {
      status: 200,
      headers: { "content-type": "image/png" },
    })));
    const req: any = { params: { style: "osm", z: "1", x: "0", y: "0.png" }, query: {} };
    const invalidRes = makeJsonResponse();

    await controller.serve(req, invalidRes, () => {});

    expect(invalidRes.statusCode).toBe(502);
    expect(invalidRes.body).toContain("Invalid tile response");
    expect(set).not.toHaveBeenCalled();

    vi.stubGlobal("fetch", vi.fn(async () => new globalThis.Response(pngBytes(), {
      status: 200,
      headers: { "content-type": "image/png" },
    })));
    const validRes = makeJsonResponse();

    await controller.serve(req, validRes, () => {});

    expect(validRes.statusCode).toBe(200);
    expect(Buffer.from(validRes.body)).toEqual(pngBytes());
    expect(validRes.headers["x-tile-cache-status"]).toBe("miss");
    expect(set).toHaveBeenCalledTimes(1);
  });

  it("rejects unknown styles and out-of-range tile coordinates", async () => {
    const controller = new TileController();
    const unknownStyle = makeJsonResponse();
    await controller.serve(
      { params: { style: "../evil", z: "1", x: "0", y: "0.png" }, query: {} } as any,
      unknownStyle,
      () => {},
    );

    const outOfRange = makeJsonResponse();
    await controller.serve(
      { params: { style: "osm", z: "1", x: "2", y: "0.png" }, query: {} } as any,
      outOfRange,
      () => {},
    );

    expect(unknownStyle.statusCode).toBe(400);
    expect(unknownStyle.body).toContain("Unknown tile style");
    expect(outOfRange.statusCode).toBe(400);
    expect(outOfRange.body).toContain("Tile coordinates out of range");
  });
});
