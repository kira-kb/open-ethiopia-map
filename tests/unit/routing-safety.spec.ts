import { afterEach, describe, expect, it, vi } from "vitest";
import { RouteProviderRegistry } from "../../src/infrastructure/providers/registry/route-provider.registry";
import { config } from "../../src/infrastructure/config";
import { PlanRouteUseCase } from "../../src/application/use-cases/plan-route.use-case";
import { GraphHopperRouteProvider } from "../../src/infrastructure/providers/route/graphhopper.provider";
import { OsrmRouteProvider } from "../../src/infrastructure/providers/route/osrm.provider";
import { OsrmRouteMapper } from "../../src/infrastructure/providers/route/mappers/osrm-route.mapper";
import { GraphHopperRouteMapper } from "../../src/infrastructure/providers/route/mappers/graphhopper-route.mapper";
import { createErrorHandler } from "../../src/presentation/middleware/error-handler";
import {
  CreateRouteSessionSchema,
  RouteRequestSchema,
  MAX_ROUTE_STOPS,
} from "../../src/presentation/dto";
import { Coordinates, Distance, Duration } from "../../src/domain/value-objects";
import { PackManRoute } from "../../src/domain/entities";
import { IRouteProvider, RouteRequest, RouteResult } from "../../src/domain/interfaces";
import { ProviderFailed, RouteProviderChanged } from "../../src/domain/events";
import { RoutingError } from "../../src/domain/errors/routing.errors";

// This file needs two distinct configured provider names so failover events are
// observable. Set them before the config module is imported.
const testProviderNames = vi.hoisted(() => {
  process.env.MAP_ROUTE_PROVIDER = "osrm-test-primary";
  process.env.MAP_ROUTE_PROVIDER_FALLBACK = "graphhopper-test-fallback";
  return {
    primary: "osrm-test-primary",
    fallback: "graphhopper-test-fallback",
  };
});

const logger = { info() {}, warn() {}, error() {}, debug() {} } as any;
const metrics = { observeHistogram() {} } as any;
const primaryName = testProviderNames.primary;
const fallbackName = testProviderNames.fallback;

function makeRoute(provider = "stub", coordinates: [number, number][] = [[38.7, 9.0], [38.8, 9.1]]): PackManRoute {
  return new PackManRoute(
    `route_${provider}`,
    { type: "LineString", coordinates },
    new Distance(5000, "m"),
    new Duration(600, "s"),
    [],
    provider,
    [],
  );
}

function stubProvider(
  name: string,
  options: {
    route?: (request: RouteRequest) => Promise<RouteResult>;
    supportsProfile?: (profile: string) => boolean;
  } = {},
): IRouteProvider {
  return {
    name,
    route: options.route || (async () => ({ routes: [makeRoute(name)], provider: name })),
    supportsProfile: options.supportsProfile || (() => true),
  };
}

function makeRegistry(providers: IRouteProvider[], events: unknown[] = []) {
  const eventBus = {
    publish: async (event: unknown) => { events.push(event); },
    subscribe() {},
    unsubscribe() {},
  } as any;
  const registry = new RouteProviderRegistry(logger, metrics, eventBus);
  for (const provider of providers) registry.register(provider);
  return registry;
}

function makeCache(initial: unknown = null) {
  const del = vi.fn(async () => {});
  return {
    get: vi.fn(async () => initial),
    set: vi.fn(async () => {}),
    del,
    exists: vi.fn(async () => false),
    increment: vi.fn(async () => 1),
    getAndSet: vi.fn(async () => initial),
    delPattern: vi.fn(async () => 0),
  } as any;
}

function makeUseCase(provider: IRouteProvider, cache = makeCache(), maxRoutePoints?: number) {
  const events: unknown[] = [];
  const eventBus = {
    publish: async (event: unknown) => { events.push(event); },
    subscribe() {},
    unsubscribe() {},
  } as any;
  const useCase = new PlanRouteUseCase(
    provider,
    cache,
    logger,
    metrics,
    eventBus,
    undefined,
    undefined,
    undefined,
    "phase2-test",
    maxRoutePoints,
  );
  return { useCase, events, cache };
}

const normalRequest: RouteRequest = {
  origin: new Coordinates(9.0, 38.7),
  destination: new Coordinates(9.1, 38.8),
  profile: "driving",
};

function osrmRouteResponse() {
  return {
    code: "Ok",
    routes: [
      {
        geometry: {
          type: "LineString",
          coordinates: [[38.7, 9.0], [38.8, 9.1]],
        },
        legs: [],
        distance: 5200,
        duration: 900,
        weight: 900,
        weight_name: "duration",
      },
    ],
    waypoints: [
      { hint: "hint", location: [38.7, 9.0], name: "", distance: 1 },
      { hint: "hint", location: [38.8, 9.1], name: "", distance: 1 },
    ],
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("Phase 2 routing safety", () => {
  it("fails over from an OSRM outage and preserves provider-change context", async () => {
    const events: unknown[] = [];
    const primary = stubProvider(primaryName, {
      route: async () => { throw new Error("connection refused"); },
    });
    const fallback = stubProvider(fallbackName);
    const registry = makeRegistry([primary, fallback], events);

    const result = await registry.route({
      ...normalRequest,
      tenantId: "tenant-a",
      sessionId: "session-1",
      deliveryId: "delivery-1",
    });

    expect(result.provider).toBe(fallbackName);
    const failed = events.find((e) => e instanceof ProviderFailed) as ProviderFailed;
    const changed = events.find((e) => e instanceof RouteProviderChanged) as RouteProviderChanged;
    expect(failed.context).toEqual({ tenantId: "tenant-a", sessionId: "session-1", deliveryId: "delivery-1" });
    expect(changed.sessionId).toBe("session-1");
    expect(changed.deliveryId).toBe("delivery-1");
    expect(changed.tenantId).toBe("tenant-a");
  });

  it("returns an explicit 503 when both real providers fail and ignores a registered synthetic fallback", async () => {
    const primary = stubProvider(primaryName, { route: async () => { throw new Error("primary down"); } });
    const fallback = stubProvider(fallbackName, { route: async () => { throw new Error("fallback down"); } });
    const synthetic = stubProvider("emergency-fallback");
    const registry = makeRegistry([primary, fallback, synthetic]);

    await expect(registry.route(normalRequest)).rejects.toMatchObject({
      code: "ROUTING_UNAVAILABLE",
      status: 503,
    });
  });

  it("treats a provider timeout as a failure instead of fabricating a route", async () => {
    const primary = stubProvider(primaryName, {
      route: async () => { throw new DOMException("The operation was aborted", "AbortError"); },
    });
    const fallback = stubProvider(fallbackName, {
      route: async () => { throw new DOMException("The operation was aborted", "AbortError"); },
    });
    const registry = makeRegistry([primary, fallback]);

    await expect(registry.route(normalRequest)).rejects.toMatchObject({ status: 503 });
  });

  it("does not remap Bajaj or motorcycle to a GraphHopper car route", () => {
    const graphhopper = new GraphHopperRouteProvider();
    expect(graphhopper.supportsProfile("bajaj")).toBe(false);
    expect(graphhopper.supportsProfile("motorcycle")).toBe(false);
    expect(graphhopper.supportsProfile("driving")).toBe(true);
    expect(graphhopper.supportsProfile("cycling")).toBe(true);
    expect(graphhopper.supportsProfile("walking")).toBe(true);
  });

  it("does not let the motorized OSRM graph advertise walking or cycling", () => {
    const osrm = new OsrmRouteProvider();
    expect(osrm.supportsProfile("driving")).toBe(true);
    expect(osrm.supportsProfile("car")).toBe(true);
    expect(osrm.supportsProfile("bajaj")).toBe(true);
    expect(osrm.supportsProfile("motorcycle")).toBe(true);
    expect(osrm.supportsProfile("cycling")).toBe(false);
    expect(osrm.supportsProfile("walking")).toBe(false);
    expect(osrm.supportsProfile("foot")).toBe(false);
  });

  it("rejects non-motorized OSRM routes explicitly instead of returning driving geometry", async () => {
    const osrm = new OsrmRouteProvider();

    await expect(osrm.route({ ...normalRequest, profile: "cycling" })).rejects.toMatchObject({
      code: "PROFILE_NOT_SUPPORTED",
      status: 400,
    });
    await expect(osrm.route({ ...normalRequest, profile: "walking" })).rejects.toMatchObject({
      code: "PROFILE_NOT_SUPPORTED",
      status: 400,
    });
  });

  it("falls back to public OSRM for bajaj and motorcycle when the local instance fails", async () => {
    const originalFallback = config.routeProvider.osrm.allowPublicFallback;
    config.routeProvider.osrm.allowPublicFallback = true;

    const osrmResponse = osrmRouteResponse();

    try {
      for (const profile of ["bajaj", "motorcycle"]) {
        const urls: string[] = [];
        vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
          urls.push(String(input));
          if (urls.length === 1) {
            throw new Error("connect ECONNREFUSED (local OSRM down)");
          }
          return { ok: true, status: 200, json: async () => osrmResponse };
        }));

        const osrm = new OsrmRouteProvider();
        const result = await osrm.route({ ...normalRequest, profile });

        expect(result.provider).toBe("osrm");
        expect(result.routes).toHaveLength(1);
        expect(urls).toHaveLength(2);
        expect(urls[0]).toContain("/route/v1/driving/38.7,9;38.8,9.1");
        expect(urls[1]).toContain("router.project-osrm.org/route/v1/driving/38.7,9;38.8,9.1");
      }
    } finally {
      config.routeProvider.osrm.allowPublicFallback = originalFallback;
    }
  });

  it("keeps bajaj and motorcycle on local OSRM when public fallback is disabled (VPS path)", async () => {
    const originalFallback = config.routeProvider.osrm.allowPublicFallback;
    config.routeProvider.osrm.allowPublicFallback = false;

    try {
      for (const profile of ["bajaj", "motorcycle"]) {
        const urls: string[] = [];
        vi.stubGlobal("fetch", vi.fn(async (input: string | URL) => {
          urls.push(String(input));
          return { ok: true, status: 200, json: async () => osrmRouteResponse() };
        }));

        const osrm = new OsrmRouteProvider();
        const result = await osrm.route({ ...normalRequest, profile });

        expect(result.provider).toBe("osrm");
        expect(result.routes).toHaveLength(1);
        expect(urls).toHaveLength(1);
        expect(urls[0]).toContain(config.routeProvider.osrm.baseUrl);
        expect(urls[0]).not.toContain("project-osrm.org");
      }
    } finally {
      config.routeProvider.osrm.allowPublicFallback = originalFallback;
    }
  });

  it("routes cycling and walking through a profile-capable provider", async () => {
    const osrm = new OsrmRouteProvider();
    const osrmRoute = vi.spyOn(osrm, "route");
    const capableRoute = vi.fn(async () => ({
      routes: [makeRoute(fallbackName)],
      provider: fallbackName,
    }));
    const capableFallback = stubProvider(fallbackName, { route: capableRoute });
    const registry = makeRegistry([osrm, capableFallback]);

    for (const profile of ["cycling", "walking"]) {
      const result = await registry.route({ ...normalRequest, profile });
      expect(result.provider).toBe(fallbackName);
    }
    expect(osrmRoute).not.toHaveBeenCalled();
    expect(capableRoute).toHaveBeenCalledTimes(2);
  });

  it("returns PROFILE_NOT_SUPPORTED when no configured provider supports the profile", async () => {
    const primary = stubProvider(primaryName, { supportsProfile: () => false });
    const registry = makeRegistry([primary, new GraphHopperRouteProvider()]);

    await expect(registry.route({ ...normalRequest, profile: "bajaj" })).rejects.toMatchObject({
      code: "PROFILE_NOT_SUPPORTED",
      status: 400,
    });
  });

  it("rejects illegal Bajaj routes in central Addis Ababa", async () => {
    const provider = stubProvider("never-called", {
      route: async () => { throw new Error("provider should not be called"); },
    });
    const { useCase } = makeUseCase(provider);

    await expect(useCase.execute({
      origin: { lat: 8.9806, lng: 38.7578 },
      destination: { lat: 9.0195, lng: 38.7710 },
      profile: "bajaj",
    })).rejects.toMatchObject({
      code: "PROFILE_NOT_ALLOWED",
      status: 400,
    });
  });

  it("rejects a route that crosses a blocked zone without a vertex inside it", async () => {
    const crossingCoordinates: [number, number][] = [
      [38.750, 9.029],
      [38.767, 9.039],
    ];
    const provider = stubProvider("osrm", { route: async () => ({ routes: [makeRoute("osrm", crossingCoordinates)], provider: "osrm" }) });
    const { useCase } = makeUseCase(provider);

    await expect(useCase.execute({
      origin: { lat: 9.029, lng: 38.750 },
      destination: { lat: 9.039, lng: 38.767 },
      profile: "driving",
    })).rejects.toMatchObject({
      code: "ROAD_BLOCKED",
      status: 409,
    });
  });

  it("bounds route requests by the configured maximum points", () => {
    const stops = Array.from({ length: MAX_ROUTE_STOPS + 1 }, () => ({ lat: 9.0, lng: 38.7 }));
    const payload = {
      origin: { lat: 9.0, lng: 38.7 },
      destination: { lat: 9.1, lng: 38.8 },
      stops,
      profile: "driving",
    };

    expect(() => RouteRequestSchema.parse(payload)).toThrow();
    expect(() => CreateRouteSessionSchema.parse({ deliveryId: "delivery-1", ...payload })).toThrow();
  });

  it("enforces the point limit for internal callers too", async () => {
    const provider = stubProvider("osrm");
    const { useCase } = makeUseCase(provider, makeCache(), 3);

    await expect(useCase.execute({
      origin: { lat: 9.0, lng: 38.7 },
      destination: { lat: 9.1, lng: 38.8 },
      stops: [{ lat: 9.02, lng: 38.72 }, { lat: 9.04, lng: 38.74 }],
      profile: "driving",
    })).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("rejects invalid provider payloads instead of mapping them to a successful route", () => {
    expect(() => new OsrmRouteMapper().map({ code: "NoRoute", routes: [], waypoints: [] }, "osrm"))
      .toThrow(RoutingError);
    expect(() => new GraphHopperRouteMapper().map({
      paths: [{ distance: 100, time: 1000, points: { type: "LineString", coordinates: [[NaN, 9.0], [38.8, 9.1]] } }],
    }, "graphhopper")).toThrow(RoutingError);
  });

  it("does not return success when a provider returns zero routes", async () => {
    const provider = stubProvider("osrm", { route: async () => ({ routes: [], provider: "osrm" }) });
    const { useCase } = makeUseCase(provider);

    await expect(useCase.execute({
      origin: { lat: 9.0, lng: 38.7 },
      destination: { lat: 9.1, lng: 38.8 },
      profile: "driving",
    })).rejects.toMatchObject({ code: "NO_ROUTE", status: 404 });
  });

  it("discards stale synthetic routes from cache", async () => {
    const cache = makeCache([{
      id: "fake",
      geometry: { type: "LineString", coordinates: [[38.7, 9.0], [38.8, 9.1]] },
      distance: { value: 5000, unit: "m" },
      duration: { value: 600, unit: "s" },
      waypoints: [],
      steps: [],
      provider: "emergency-fallback",
    }]);
    const provider = stubProvider("osrm");
    const { useCase } = makeUseCase(provider, cache);

    const result = await useCase.execute({
      origin: { lat: 9.0, lng: 38.7 },
      destination: { lat: 9.1, lng: 38.8 },
      profile: "driving",
    });

    expect(result.cached).toBe(false);
    expect(result.routes[0].provider).toBe("osrm");
    expect(cache.del).toHaveBeenCalled();
  });

  it("tracks health probe latency for registered providers", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 400 })));
    const registry = makeRegistry([stubProvider("osrm")]);

    const details = await registry.checkHealthDetails();
    const osrm = details.get("osrm");

    expect(osrm?.healthy).toBe(true);
    expect(typeof osrm?.latencyMs).toBe("number");
    expect(osrm?.lastCheckedAt).toBeInstanceOf(Date);
  });

  it("counts the public OSRM fallback as healthy when local OSRM is unreachable", async () => {
    const originalFallback = config.routeProvider.osrm.allowPublicFallback;
    config.routeProvider.osrm.allowPublicFallback = true;
    let calls = 0;
    vi.stubGlobal("fetch", vi.fn(async () => {
      calls += 1;
      if (calls === 1) throw new Error("connect ECONNREFUSED 127.0.0.1:5000");
      return { ok: true, status: 200 };
    }));

    try {
      const registry = makeRegistry([stubProvider("osrm")]);
      const details = await registry.checkHealthDetails();

      expect(calls).toBe(2);
      expect(details.get("osrm")?.healthy).toBe(true);
    } finally {
      config.routeProvider.osrm.allowPublicFallback = originalFallback;
    }
  });

  it("does not let readiness probes trip the routing circuit breaker", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 500 })));
    const registry = makeRegistry([stubProvider("osrm")]);

    for (let i = 0; i < 4; i += 1) {
      await registry.checkHealthDetails();
    }

    expect((registry as any).health.get("osrm").consecutiveFailures).toBe(0);
    expect((await registry.checkHealthDetails()).get("osrm")?.healthy).toBe(false);
  });

  it("maps typed routing errors to machine-readable HTTP responses", () => {
    const res = { status: vi.fn().mockReturnThis(), json: vi.fn() } as any;
    const handler = createErrorHandler(logger);

    handler(
      new RoutingError("ROUTING_UNAVAILABLE", "All route providers failed", 503),
      {} as any,
      res,
      (() => {}) as any,
    );

    expect(res.status).toHaveBeenCalledWith(503);
    expect(res.json).toHaveBeenCalledWith(expect.objectContaining({
      success: false,
      error: expect.objectContaining({ code: "ROUTING_UNAVAILABLE" }),
    }));
  });
});
