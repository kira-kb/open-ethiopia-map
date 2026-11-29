import { describe, it, expect } from "vitest";
import { SavedPlacesController } from "../../src/presentation/controllers/saved-places.controller";
import { RecommendationCache } from "../../src/infrastructure/cache/recommendation.cache";
import { SessionCache } from "../../src/infrastructure/cache/session.cache";
import { DispatchNearbyUseCase } from "../../src/application/use-cases/dispatch-nearby.use-case";
import { StructuredLogger } from "../../src/infrastructure/logging/structured.logger";
import { CachedRecommendation } from "../../src/domain/interfaces/recommendation-cache.interface";

const logger = new StructuredLogger("tenant-test", "error");

function makeRes() {
  const res: any = {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: any) {
      this.body = body;
      return this;
    },
  };
  return res;
}

function reqWith(context: { tenantId?: string; userId?: string }, body: any = {}, params: any = {}) {
  return { body, params, ...context } as any;
}

describe("Saved places tenant and user isolation", () => {
  const calls: any[] = [];
  const stored = [
    {
      id: "place-1",
      tenantId: "tenant-a",
      userId: "user-1",
      label: "Home",
      latitude: 9,
      longitude: 38,
      isDefault: false,
      createdAt: new Date(),
      updatedAt: new Date(),
    },
  ];

  const repo: any = {
    findSavedPlaces: async (tenantId: string, userId: string) => {
      calls.push({ method: "find", tenantId, userId });
      return stored.filter((p) => p.tenantId === tenantId && p.userId === userId);
    },
    saveSavedPlace: async (record: any) => {
      calls.push({ method: "save", record });
      return { id: "place-new", ...record };
    },
    updateSavedPlace: async (tenantId: string, userId: string, id: string) => {
      calls.push({ method: "update", tenantId, userId, id });
      const found = stored.find((p) => p.tenantId === tenantId && p.userId === userId && p.id === id);
      return found || null;
    },
    deleteSavedPlace: async (tenantId: string, userId: string, id: string) => {
      calls.push({ method: "delete", tenantId, userId, id });
    },
  };

  const controller = new SavedPlacesController(repo, logger);

  it("ignores client-supplied userId and uses authenticated tenant/user context", async () => {
    calls.length = 0;
    const res = makeRes();
    await controller.create(
      reqWith(
        { tenantId: "tenant-b", userId: "trusted-user" },
        { userId: "attacker", label: "Home", latitude: 9, longitude: 38 },
      ),
      res,
      (err: any) => { throw err; },
    );
    expect(res.statusCode).toBe(201);
    expect(calls[0].record).toMatchObject({ tenantId: "tenant-b", userId: "trusted-user" });
    expect(calls[0].record).not.toMatchObject({ userId: "attacker" });
  });

  it("rejects requests without trusted user context", async () => {
    const res = makeRes();
    await controller.list(reqWith({ tenantId: "tenant-a" }), res, (err: any) => { throw err; });
    expect(res.statusCode).toBe(401);
  });

  it("cannot list, update, or delete another tenant/user's saved place", async () => {
    calls.length = 0;
    const listRes = makeRes();
    await controller.list(
      reqWith({ tenantId: "tenant-b", userId: "user-1" }),
      listRes,
      (err: any) => { throw err; },
    );
    expect(listRes.body.data.places).toHaveLength(0);

    const updateRes = makeRes();
    await controller.update(
      reqWith({ tenantId: "tenant-b", userId: "user-1" }, { label: "Changed" }, { id: "place-1" }),
      updateRes,
      (err: any) => { throw err; },
    );
    expect(updateRes.statusCode).toBe(404);

    const deleteRes = makeRes();
    await controller.delete(
      reqWith({ tenantId: "tenant-a", userId: "user-2" }, {}, { id: "place-1" }),
      deleteRes,
      (err: any) => { throw err; },
    );
    expect(deleteRes.statusCode).toBe(200);
    expect(calls.find((c) => c.method === "delete")).toMatchObject({
      tenantId: "tenant-a",
      userId: "user-2",
      id: "place-1",
    });
  });
});

describe("Tenant-scoped caches", () => {
  it("isolates recommendation cache entries by tenant", async () => {
    const values = new Map<string, unknown>();
    const cache: any = {
      get: async (key: string) => values.get(key) ?? null,
      set: async (key: string, value: unknown) => { values.set(key, value); },
    };
    const rec: CachedRecommendation = {
      coordHash: "9.0100:38.7600",
      latitude: 9.01,
      longitude: 38.76,
      recommendedName: "Meskel Square",
      acceptedNames: [],
      enrichmentCount: 1,
      deliveryCount: 0,
      providerScore: 0,
    };
    const recommendationCache = new RecommendationCache(cache, logger);

    await recommendationCache.set(rec, "tenant-a");
    expect(await recommendationCache.get(rec.coordHash, "tenant-a")).not.toBeNull();
    expect(await recommendationCache.get(rec.coordHash, "tenant-b")).toBeNull();

    await recommendationCache.recordEnrichment(rec.coordHash, "Meskel Square", false, "tenant-b");
    const tenantA = await recommendationCache.get(rec.coordHash, "tenant-a");
    const tenantB = await recommendationCache.get(rec.coordHash, "tenant-b");
    expect(tenantA?.enrichmentCount).toBe(1);
    expect(tenantB).toBeNull();
  });

  it("isolates route session cache entries by tenant", async () => {
    const values = new Map<string, unknown>();
    const cache: any = {
      get: async (key: string) => values.get(key) ?? null,
      set: async (key: string, value: unknown) => { values.set(key, value); },
      del: async (key: string) => { values.delete(key); },
    };
    const sessionCache = new SessionCache(cache);
    const session: any = {
      id: "sess-1",
      deliveryId: "del-1",
      provider: "osrm",
      profile: "driving",
      distanceMeters: 100,
      durationSeconds: 60,
      geometry: { type: "LineString", coordinates: [] },
      instructions: null,
      currentRevision: 1,
      status: "active",
    };

    await sessionCache.set(session, "tenant-a");
    expect(await sessionCache.get("sess-1", "tenant-a")).not.toBeNull();
    expect(await sessionCache.get("sess-1", "tenant-b")).toBeNull();
    expect(await sessionCache.getSessionIdByDeliveryId("del-1", "tenant-b")).toBeNull();
  });
});

describe("Dispatch Redis namespace", () => {
  it("derives all Redis keys from the authenticated tenant, never from request body", async () => {
    const keys: string[] = [];
    const redis: any = {
      geosearch: async (key: string) => {
        keys.push(key);
        return [["drv-1", "0.4", ["38.7600", "9.0120"]]];
      },
      smembers: async (key: string) => {
        keys.push(key);
        return [];
      },
      pipeline: () => ({
        hmget: (key: string) => { keys.push(key); },
        exec: async () => [[null, ["BAJAJ", "9.0120", "38.7600"]]],
      }),
    };
    const cache: any = {
      getRawClient: () => redis,
      get: async (key: string) => { keys.push(key); return null; },
      set: async (key: string) => { keys.push(key); },
    };
    const matrix: any = {
      execute: async () => ({
        durations: [[120]],
        distances: [[500]],
        provider: "osrm",
      }),
    };
    const useCase = new DispatchNearbyUseCase(matrix, cache, logger);

    await useCase.execute({
      pickup: { latitude: 9.0108, longitude: 38.7615 },
      vehicleType: "bajaj",
      deliveryId: "del-1",
      tenantId: "tenant-a",
      radiusKm: 5,
      limit: 5,
    } as any);

    expect(keys).toContain("tenant:tenant-a:active_drivers");
    expect(keys).toContain("tenant:tenant-a:driver:drv-1");
    expect(keys).toContain("tenant:tenant-a:filtered_drivers:del-1");
    expect(keys.some((k) => k.startsWith("tenant:tenant-a:matrix:"))).toBe(true);
    expect(keys.some((k) => k.startsWith("active_drivers"))).toBe(false);
  });

  it("preserves legacy Redis keys for the default tenant", async () => {
    const keys: string[] = [];
    const redis: any = {
      geosearch: async (key: string) => { keys.push(key); return []; },
      smembers: async (key: string) => { keys.push(key); return []; },
    };
    const cache: any = { getRawClient: () => redis };
    const useCase = new DispatchNearbyUseCase({} as any, cache, logger);

    await useCase.execute({
      pickup: { latitude: 9.0108, longitude: 38.7615 },
      vehicleType: "bajaj",
      tenantId: "default",
    } as any);

    expect(keys).toContain("active_drivers");
    expect(keys.some((k) => k.startsWith("tenant:"))).toBe(false);
  });
});
