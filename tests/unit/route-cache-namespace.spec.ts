import { createHash } from "crypto";
import { readFileSync } from "fs";
import { resolve } from "path";
import { afterEach, describe, it, expect, vi } from "vitest";
import { PlanRouteUseCase } from "../../src/application/use-cases/plan-route.use-case";
import { routeCacheNamespace } from "../../src/infrastructure/utils/route-cache-namespace";
import { PackManRoute } from "../../src/domain/entities/route.entity";
import { Distance, Duration } from "../../src/domain/value-objects";
import { config } from "../../src/infrastructure/config";
import { telemetryBucketStart } from "../../src/domain/services/traffic/telemetry-cell";

afterEach(() => {
  vi.useRealTimers();
});

function makeUseCase(namespace: string) {
  const keys: string[] = [];
  const cache = {
    get: async () => null,
    set: async (key: string) => {
      keys.push(key);
    },
  } as any;
  const route = new PackManRoute(
    "route_stub_0",
    { type: "LineString", coordinates: [[38.7578, 8.9806], [38.7993, 8.9774]] },
    new Distance(5000, "m"),
    new Duration(600, "s"),
    [],
    "stub",
  );
  const provider = {
    route: async () => ({ routes: [route], provider: "stub" }),
  } as any;
  const logger = { info() {}, warn() {}, error() {}, debug() {} } as any;
  const metrics = {} as any;
  const eventBus = { publish: async () => {} } as any;

  const useCase = new PlanRouteUseCase(
    provider, cache, logger, metrics, eventBus,
    undefined, undefined, undefined, namespace,
  );

  return { useCase, keys };
}

const command = {
  origin: { lat: 8.9806, lng: 38.7578 },
  destination: { lat: 8.9774, lng: 38.7993 },
  profile: "driving",
  steps: true,
};

describe("route cache namespace", () => {
  it("changes the cache key when the routing graph/profile changes", async () => {
    const before = makeUseCase("old-profile-checksum");
    const after = makeUseCase("new-profile-checksum");

    await before.useCase.execute(command);
    await after.useCase.execute(command);

    expect(before.keys).toHaveLength(1);
    expect(after.keys).toHaveLength(1);
    expect(after.keys[0]).not.toBe(before.keys[0]);
  });

  it("invalidates routes cached before profile-capable cycling/walking routing", () => {
    const profilePath = resolve(process.cwd(), "docker/profiles/ethiopia-unified.lua");
    const legacyNamespace = createHash("md5")
      .update(readFileSync(profilePath))
      .update("tenant-safe-static-routes-v1")
      .digest("hex");

    expect(routeCacheNamespace()).not.toBe(legacyNamespace);
  });
});

describe("Batch 1 — tenant-safe route cache", () => {
  const NOW = Date.parse("2026-11-26T12:00:00.000Z");
  const batch1Command = {
    origin: { lat: 8.5, lng: 38.5 },
    destination: { lat: 8.51, lng: 38.51 },
    profile: "driving",
    steps: true,
  };

  function makeRoute(durationSeconds = 600): PackManRoute {
    return new PackManRoute(
      "route_batch1",
      { type: "LineString", coordinates: [[38.5, 8.5], [38.51, 8.51]] },
      new Distance(5000, "m"),
      new Duration(durationSeconds, "s"),
      [],
      "stub",
    );
  }

  function makeHarness(
    observedTraffic: any,
    providerRoute: () => PackManRoute = () => makeRoute(),
  ) {
    const store = new Map<string, unknown>();
    const setKeys: string[] = [];
    const setTtls: number[] = [];
    const cache = {
      get: async <T>(key: string): Promise<T | null> => (store.get(key) as T) ?? null,
      set: async <T>(key: string, value: T, ttlSeconds?: number): Promise<void> => {
        store.set(key, value);
        setKeys.push(key);
        setTtls.push(ttlSeconds ?? 0);
      },
      del: async (key: string): Promise<void> => { store.delete(key); },
    } as any;
    const provider = {
      route: vi.fn(async () => ({ routes: [providerRoute()], provider: "stub" })),
    } as any;
    const logger = { info() {}, warn() {}, error() {}, debug() {} } as any;
    const eventBus = { publish: async () => {} } as any;
    const useCase = new PlanRouteUseCase(
      provider, cache, logger, {} as any, eventBus,
      undefined, undefined, undefined, "batch1-test", undefined, observedTraffic,
    );
    return { useCase, store, setKeys, setTtls, provider };
  }

  function makeObservedTraffic(observedAtMs = NOW - 1000) {
    return {
      lookupMultiplier: vi.fn(async (
        _coordinates: [number, number][],
        _profile: string,
        tenantId: string,
      ) => tenantId === "tenant-a"
        ? {
          source: "observed" as const,
          multiplier: 2,
          zoneName: "TENANT_A",
          observedAtMs,
        }
        : { source: "unavailable" as const, multiplier: 1 }),
    } as any;
  }

  it("keeps tenant-specific ETA out of the shared route cache", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const observedTraffic = makeObservedTraffic();
    const harness = makeHarness(observedTraffic);

    const tenantA = await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-a" });
    const tenantB = await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-b" });

    expect(harness.provider.route).toHaveBeenCalledTimes(1);
    expect(tenantA.routes[0].duration.inSeconds()).toBe(1200);
    expect(tenantB.routes[0].duration.inSeconds()).toBe(600);
    expect(observedTraffic.lookupMultiplier.mock.calls.map((call: any[]) => call[2]))
      .toEqual(["tenant-a", "tenant-b"]);

    const [sharedKey, ...overlayKeys] = harness.setKeys;
    expect(overlayKeys).toHaveLength(2);
    expect(new Set([sharedKey, ...overlayKeys]).size).toBe(3);
    expect(overlayKeys[0]).not.toBe(overlayKeys[1]);
  });

  it("reuses the same tenant's observed ETA while keeping the shared route cached", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const observedTraffic = makeObservedTraffic();
    const harness = makeHarness(observedTraffic);

    const first = await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-a" });
    const second = await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-a" });

    expect(harness.provider.route).toHaveBeenCalledTimes(1);
    expect(observedTraffic.lookupMultiplier).toHaveBeenCalledTimes(1);
    expect(first.routes[0].duration.inSeconds()).toBe(1200);
    expect(second.routes[0].duration.inSeconds()).toBe(1200);
    expect(second.cached).toBe(true);
  });

  it("does not reuse a stale observed overlay after the shared route is invalidated", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const observedTraffic = makeObservedTraffic();
    let durationSeconds = 600;
    const harness = makeHarness(observedTraffic, () => makeRoute(durationSeconds));

    const first = await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-a" });
    expect(first.routes[0].duration.inSeconds()).toBe(1200);

    const sharedKey = harness.setKeys[0];
    harness.store.delete(sharedKey);
    durationSeconds = 300;

    const second = await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-a" });

    expect(harness.provider.route).toHaveBeenCalledTimes(2);
    expect(observedTraffic.lookupMultiplier).toHaveBeenCalledTimes(2);
    expect(second.routes[0].duration.inSeconds()).toBe(600);
  });

  it("expires an observed ETA overlay with its evidence freshness", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(NOW));
    const observedTraffic = makeObservedTraffic(NOW - 290_000);
    const harness = makeHarness(observedTraffic);

    await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-a" });

    // 300s max sample age minus 290s evidence age leaves a 10s overlay budget.
    expect(harness.setTtls[1]).toBe(10);

    observedTraffic.lookupMultiplier.mockImplementation(async () => ({
      source: "unavailable",
      multiplier: 1,
    }));
    vi.setSystemTime(new Date(NOW + 11_000));
    const second = await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-a" });

    expect(observedTraffic.lookupMultiplier).toHaveBeenCalledTimes(2);
    expect(second.routes[0].duration.inSeconds()).toBe(600);
  });

  it("does not outlive the telemetry bucket key for an unavailable overlay", async () => {
    const bucketMs = config.telemetry.bucketSeconds * 1000;
    const bucketStartMs = telemetryBucketStart(NOW, config.telemetry.bucketSeconds);
    vi.useFakeTimers();
    vi.setSystemTime(new Date(bucketStartMs + bucketMs - 30_000));
    const harness = makeHarness(makeObservedTraffic());

    await harness.useCase.execute({ ...batch1Command, tenantId: "tenant-b" });

    const [sharedTtl, overlayTtl] = harness.setTtls;
    expect(sharedTtl).toBe(config.cache.ttl.route);
    expect(overlayTtl).toBe(30);
    expect(overlayTtl).toBeLessThan(
      config.telemetry.bucketSeconds + config.telemetry.maxSampleAgeSeconds,
    );
  });
});
