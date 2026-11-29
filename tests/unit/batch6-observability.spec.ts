import { afterEach, describe, expect, it, vi } from "vitest";
import { InMemoryMetricsRegistry } from "../../src/infrastructure/metrics/in-memory.metrics";
import { MetricsController } from "../../src/presentation/controllers/metrics.controller";
import { RedisCache } from "../../src/infrastructure/cache/redis.cache";
import { RedisTelemetryAggregator } from "../../src/infrastructure/cache/redis-telemetry-aggregator";
import { IngestTelemetryUseCase } from "../../src/application/use-cases/ingest-telemetry.use-case";
import { ObservedTrafficService } from "../../src/domain/services/traffic/observed-traffic.service";
import {
  ITelemetryAggregator,
  TelemetryAggregate,
  TelemetryAggregationInput,
} from "../../src/domain/interfaces/telemetry.interface";
import {
  buildTelemetryBucketKey,
  buildTelemetryCellKey,
  telemetryBucketStart,
} from "../../src/domain/services/traffic/telemetry-cell";
import { RedisEventBridge } from "../../src/infrastructure/workers/redis-event-bridge";
import { InMemoryEventBus } from "../../src/infrastructure/queue/in-memory.event-bus";
import { HealthController } from "../../src/presentation/controllers/health.controller";
import { requestRouteClass } from "../../src/presentation/middleware/request-logger";

const NOW = Date.parse("2026-11-26T12:00:00.000Z");

interface FakeLogger {
  info: ReturnType<typeof vi.fn>;
  warn: ReturnType<typeof vi.fn>;
  error: ReturnType<typeof vi.fn>;
  debug: ReturnType<typeof vi.fn>;
}

function makeLogger(): FakeLogger {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  };
}

function metricValue(rendered: string, linePrefix: string): number | null {
  const line = rendered.split("\n").find((candidate) => candidate.startsWith(linePrefix));
  return line ? Number(line.split(" ").at(-1)) : null;
}

function makeAggregate(cellKey: string, speedKmh: number, observedAtMs: number): TelemetryAggregate {
  return {
    cellKey,
    bucketStartMs: 0,
    observationCount: 3,
    speedSumKmh: speedKmh * 3,
    minSpeedKmh: speedKmh - 1,
    maxSpeedKmh: speedKmh + 1,
    firstObservedAtMs: observedAtMs - 10,
    lastObservedAtMs: observedAtMs,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Batch 6 — bounded metrics registry", () => {
  it("records counters, gauges, histograms, and timing", async () => {
    const registry = new InMemoryMetricsRegistry();
    registry.incrementCounter("map_test_counter", { result: "ok" }, 2);
    registry.setGauge("map_test_gauge", 7, { state: "pending" });
    registry.observeHistogram("map_test_histogram", 12, { outcome: "applied" });
    const value = await registry.timing("map_test_timing", async () => 42);
    const rendered = registry.render();

    expect(value).toBe(42);
    expect(rendered).toContain('map_test_counter{result="ok"} 2');
    expect(rendered).toContain('map_test_gauge{state="pending"} 7');
    expect(rendered).toContain("# TYPE map_test_histogram histogram");
    expect(rendered).toContain('map_test_histogram_count{outcome="applied"} 1');
    expect(rendered).toContain('map_test_histogram_sum{outcome="applied"} 12');
    expect(rendered).not.toContain("map_test_histogram_sum 0.");
    expect(rendered).toContain('map_test_timing_count 1');
  });

  it("drops high-cardinality labels and bounds the number of series", () => {
    const registry = new InMemoryMetricsRegistry();
    registry.incrementCounter("map_labels_test", {
      tenantId: "tenant-secret",
      deliveryId: "delivery-secret",
      cellKey: "cell-secret",
      result: "ok",
    });
    for (let index = 0; index < 800; index += 1) {
      registry.setGauge("map_bounded_test", index, { series: `label-${index}` });
    }
    const rendered = registry.render();

    expect(rendered).toContain('map_labels_test{result="ok"} 1');
    expect(rendered).not.toContain("tenant-secret");
    expect(rendered).not.toContain("delivery-secret");
    expect(rendered).not.toContain("cell-secret");
    expect(rendered).not.toContain("tenantId");
    expect(rendered.match(/map_bounded_test\{series=/g)?.length).toBeLessThanOrEqual(500);
    expect(metricValue(rendered, "map_metrics_registry_dropped_series ")).toBeGreaterThan(0);
  });

  it("exposes a read-only text endpoint without changing JSON responses", () => {
    const registry = new InMemoryMetricsRegistry();
    registry.incrementCounter("map_http_requests", {
      route: "route", method: "POST", status: "2xx",
    });
    const controller = new MetricsController(registry);
    const headers = new Map<string, string>();
    const res = {
      statusCode: 0,
      body: "",
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      set(key: string, value: string) {
        headers.set(key, value);
        return this;
      },
      send(body: string) {
        this.body = body;
        return this;
      },
    } as any;

    controller.expose({} as any, res);

    expect(res.statusCode).toBe(200);
    expect(headers.get("Content-Type")).toBe("text/plain; version=0.0.4; charset=utf-8");
    expect(headers.get("Cache-Control")).toBe("no-store");
    expect(res.body).toContain('map_http_requests{method="POST",route="route",status="2xx"} 1');
  });

  it("uses only bounded request route classes", () => {
    expect(requestRouteClass("/api/v1/map/route")).toBe("route");
    expect(requestRouteClass("/api/v1/map/dispatch/nearby")).toBe("dispatch");
    expect(requestRouteClass("/api/v1/map/tiles/dark/12/100/200.png?key=secret")).toBe("assets");
    expect(requestRouteClass("/metrics")).toBe("ops");
  });
});

describe("Batch 6 — cache failure visibility", () => {
  it("counts and logs Redis cache failures instead of debug-only misses", async () => {
    const metrics = new InMemoryMetricsRegistry();
    const logger = makeLogger();
    const client = {
      on: vi.fn(),
      async connect() {},
      async get() { throw new Error("read failed"); },
      async set() { throw new Error("write failed"); },
    } as any;
    const cache = new RedisCache(logger as any, "map:", () => client, metrics);
    await cache.connect();

    await expect(cache.get("some-key")).resolves.toBeNull();
    await cache.set("some-key", { value: 1 });

    const rendered = metrics.render();
    expect(metricValue(rendered, 'map_cache_operations{operation="get",result="error"} ')).toBe(1);
    expect(metricValue(rendered, 'map_cache_operations{operation="set",result="error"} ')).toBe(1);
    expect(rendered).not.toContain("some-key");
    expect(logger.warn).toHaveBeenCalledWith(
      "Redis cache operation failed",
      expect.objectContaining({ operation: "get", error: "read failed" }),
    );
  });
});

describe("Batch 6 — batched telemetry Redis operations", () => {
  it("pipelines aggregate writes and aggregate reads", async () => {
    const evalCalls: unknown[][] = [];
    const hgetallCalls: string[] = [];
    const client = {
      pipeline: () => ({
        eval(...args: unknown[]) {
          evalCalls.push(args);
          return this;
        },
        hgetall(key: string) {
          hgetallCalls.push(key);
          return this;
        },
        async exec() {
          if (hgetallCalls.length > 0) {
            return [
              [null, {
                observationCount: "3", speedSumKmh: "90", minSpeedKmh: "25",
                maxSpeedKmh: "35", firstObservedAtMs: "1", lastObservedAtMs: "2",
                lastBearingDegrees: "", bucketStartMs: "100",
              }],
              [null, {
                observationCount: "4", speedSumKmh: "120", minSpeedKmh: "25",
                maxSpeedKmh: "35", firstObservedAtMs: "1", lastObservedAtMs: "2",
                lastBearingDegrees: "", bucketStartMs: "100",
              }],
            ];
          }
          return [
            [null, ["3", "90", "25", "35", "1", "2", "", "100"]],
            [null, ["4", "120", "25", "35", "1", "2", "", "100"]],
          ];
        },
      }),
    } as any;
    const aggregator = new RedisTelemetryAggregator(
      { getRawClient: () => client } as any,
      600,
      makeLogger() as any,
    );
    const baseInput = {
      tenantId: "tenant-a",
      driverId: "driver-a",
      profile: "driving",
      cellKey: "cell-a",
      bucketStartMs: 100,
      observedAtMs: 2,
      speedKmh: 30,
    };

    const writes = await aggregator.aggregateMany([
      { ...baseInput, speedKmh: 30 },
      { ...baseInput, cellKey: "cell-b", speedKmh: 30 },
    ]);
    const reads = await aggregator.readMany(["cell-a", "cell-b"]);

    expect(writes).toHaveLength(2);
    expect(writes[0].observationCount).toBe(3);
    expect(evalCalls).toHaveLength(2);
    expect(hgetallCalls).toEqual(["map:cell-a", "map:cell-b"]);
    expect(reads.map((entry) => entry?.observationCount)).toEqual([3, 4]);
  });

  it("uses one batched ingest call for all pings", async () => {
    const metrics = new InMemoryMetricsRegistry();
    const aggregateMany = vi.fn(async (inputs: TelemetryAggregationInput[]) =>
      inputs.map((input) => makeAggregate(input.cellKey, input.speedKmh, input.observedAtMs)),
    );
    const aggregator = {
      aggregate: vi.fn(),
      aggregateMany,
      read: vi.fn(),
      readMany: vi.fn(),
    } as unknown as ITelemetryAggregator;
    const useCase = new IngestTelemetryUseCase(
      aggregator,
      makeLogger() as any,
      () => new Date(Date.parse("2026-11-26T12:00:00.000Z")),
      {
        cellPrecision: 3,
        bucketSeconds: 600,
        maxSampleAgeSeconds: 300,
        maxFutureSkewSeconds: 30,
      },
      metrics,
    );

    const result = await useCase.execute(
      {
        driverId: "driver-a",
        profile: "driving",
        pings: [
          { lat: 9.01, lng: 38.76, speedKmh: 20 },
          { lat: 9.02, lng: 38.77, speedKmh: 24 },
          { lat: 9.03, lng: 38.78, speedKmh: 18 },
        ],
      },
      "tenant-a",
    );
    const rendered = metrics.render();

    expect(result.processedPings).toBe(3);
    expect(aggregateMany).toHaveBeenCalledTimes(1);
    expect(aggregator.aggregate).not.toHaveBeenCalled();
    expect(metricValue(rendered, 'map_telemetry_pings{profile="driving"} ')).toBe(3);
    expect(metricValue(rendered, 'map_telemetry_ingest_duration_ms_count{outcome="applied",profile="driving"} ')).toBe(1);
  });

  it("uses one batched evidence read and records fan-out", async () => {
    const metrics = new InMemoryMetricsRegistry();
    const readMany = vi.fn(async (keys: string[]) =>
      keys.map((key) => key === targetKey ? makeAggregate(key, 30, NOW - 1000) : null),
    );
    const aggregator = {
      aggregate: vi.fn(),
      read: vi.fn(async () => { throw new Error("sequential read should not be used"); }),
      readMany,
    } as unknown as ITelemetryAggregator;
    const settings = {
      cellPrecision: 3,
      bucketSeconds: 600,
      maxSampleAgeSeconds: 300,
      maxFutureSkewSeconds: 30,
      minSamplesForConsumer: 3,
      maxConsumerCells: 25,
      baselineSpeedKmh: { driving: 45, cycling: 15, motorcycle: 40, bajaj: 30, walking: 5 },
    };
    const service = new ObservedTrafficService(aggregator, settings, metrics);
    const cellKey = buildTelemetryCellKey("tenant-a", 9.0108, 38.7615, "driving", 3);
    const targetKey = buildTelemetryBucketKey(cellKey, telemetryBucketStart(NOW, 600));

    const observed = await service.lookupMultiplier(
      [[38.7615, 9.0108]], "driving", "tenant-a", new Date(NOW),
    );
    const rendered = metrics.render();

    expect(observed.source).toBe("observed");
    expect(aggregator.read).not.toHaveBeenCalled();
    expect(readMany).toHaveBeenCalledTimes(1);
    expect(metricValue(rendered, 'map_telemetry_lookup_fanout_sum{profile="driving"} ')).toBe(2);
    expect(metricValue(rendered, 'map_telemetry_evidence_lookups{profile="driving",result="observed"} ')).toBe(1);
    expect(rendered).not.toContain("tenant-a");
  });
});

describe("Batch 6 — event observability", () => {
  it("distinguishes handler failures from ack failures", async () => {
    const metrics = new InMemoryMetricsRegistry();
    const logger = makeLogger();
    const bridge = new RedisEventBridge(
      { execute: vi.fn() } as any,
      { execute: vi.fn() } as any,
      { handleDeliveryCompleted: vi.fn() } as any,
      logger as any,
      metrics,
    );
    const client = {
      hincrby: vi.fn(async () => 1),
      expire: vi.fn(async () => 1),
      hget: vi.fn(async () => null),
      hset: vi.fn(async () => 1),
      del: vi.fn(async () => 1),
      xack: vi.fn(async () => { throw new Error("ack failed"); }),
    } as any;
    const payload = JSON.stringify({
      type: "DELIVERY_CANCELLED",
      deliveryId: "delivery-a",
      tenantId: "tenant-a",
      occurredAt: NOW,
    });

    await bridge.processStreamEntry(client, "1-0", { data: payload });
    const rendered = metrics.render();

    expect(metricValue(rendered, 'map_delivery_events_ack_failed{type="DELIVERY_CANCELLED"} ')).toBe(1);
    expect(rendered).not.toContain("map_delivery_events_failed");
    expect(logger.error).toHaveBeenCalledWith(
      "Delivery lifecycle event failed; message remains pending",
      expect.objectContaining({ tenantId: "tenant-a" }),
    );
  });

  it("records oldest pending stream age without tenant labels", async () => {
    const metrics = new InMemoryMetricsRegistry();
    const bridge = new RedisEventBridge(
      { execute: vi.fn() } as any,
      { execute: vi.fn() } as any,
      {} as any,
      makeLogger() as any,
      metrics,
    );
    const oldestId = `${NOW - 5000}-0`;
    const client = {
      xpending: vi.fn(async () => [1, oldestId, oldestId, []]),
      xautoclaim: vi.fn(async () => ["0-0", [], []]),
    } as any;

    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    await bridge.reclaimPending(client);

    const rendered = metrics.render();
    expect(metricValue(rendered, 'map_delivery_event_oldest_pending_age_ms{stream="delivery:lifecycle:stream"} ')).toBe(5000);
    expect(rendered).not.toContain("tenant-a");
  });

  it("logs rejected async event handlers", async () => {
    const metrics = new InMemoryMetricsRegistry();
    const logger = makeLogger();
    const bus = new InMemoryEventBus(logger as any, metrics);
    bus.subscribe("TestEvent", async () => { throw new Error("handler failed"); });

    await expect(bus.publish({ constructor: { name: "TestEvent" } } as any)).resolves.toBeUndefined();

    expect(logger.error).toHaveBeenCalledWith(
      "Event handler failed",
      expect.objectContaining({ eventType: "TestEvent", error: "handler failed" }),
    );
    expect(metricValue(metrics.render(), 'map_inmemory_event_handler_errors{event_type="TestEvent"} ')).toBe(1);
  });
});

describe("Batch 6 — truthful health status", () => {
  function makeResponse() {
    return {
      statusCode: 0,
      body: null as any,
      status(code: number) {
        this.statusCode = code;
        return this;
      },
      json(body: any) {
        this.body = body;
        return this;
      },
    } as any;
  }

  it("reports degraded for Redis loss without changing the response shape", async () => {
    const controller = new HealthController(undefined, {
      cache: { getState: () => "unavailable" },
    });
    const res = makeResponse();

    await controller.check({} as any, res);

    expect(res.statusCode).toBe(200);
    expect(res.body.status).toBe("degraded");
    expect(res.body.dependencies.redis).toEqual({ status: "unhealthy" });
    expect(Object.keys(res.body)).toEqual(["status", "version", "uptime", "dependencies"]);
  });

  it("returns 503 when the route provider is unhealthy", async () => {
    const routeRegistry = {
      checkHealthDetails: async () => new Map([
        ["osrm", {
          healthy: false,
          latencyMs: 10,
          consecutiveFailures: 3,
          lastCheckedAt: new Date(),
        }],
      ]),
    } as any;
    const controller = new HealthController(routeRegistry, {
      cache: { getState: () => "connected" },
    });
    const res = makeResponse();

    await controller.check({} as any, res);

    expect(res.statusCode).toBe(503);
    expect(res.body.status).toBe("unhealthy");
    expect(res.body.dependencies.osrm.status).toBe("unhealthy");
  });
});
