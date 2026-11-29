import { describe, it, expect } from "vitest";
import { CreateRouteSessionUseCase } from "../../src/application/use-cases/create-route-session.use-case";
import { GetRouteSessionUseCase } from "../../src/application/use-cases/get-route-session.use-case";
import { GetRouteHistoryUseCase } from "../../src/application/use-cases/get-route-history.use-case";
import { ReplanRouteSessionUseCase } from "../../src/application/use-cases/replan-route-session.use-case";
import { CloseRouteSessionUseCase } from "../../src/application/use-cases/close-route-session.use-case";
import { CheckDeviationUseCase } from "../../src/application/use-cases/check-deviation.use-case";
import { PlanRouteUseCase } from "../../src/application/use-cases/plan-route.use-case";
import { SessionCache } from "../../src/infrastructure/cache/session.cache";
import { PrismaRouteSessionRepository } from "../../src/infrastructure/database/prisma-route-session.repository";
import { RouteSession, RouteRevision, ReplanReason } from "../../src/domain/entities/route-session.entity";
import { Coordinates, Distance, Duration } from "../../src/domain/value-objects";
import { PackManRoute } from "../../src/domain/entities/route.entity";
import { RoutingError } from "../../src/domain/errors/routing.errors";
import { RouteSessionController } from "../../src/presentation/controllers/route-session.controller";

const logger: any = { info() {}, warn() {}, error() {}, debug() {} };
const metrics: any = {};
const now = new Date("2026-11-26T00:00:00.000Z");
const geometry: any = {
  type: "LineString",
  coordinates: [[38.7578, 8.9806], [38.7993, 8.9774]],
};
const command = {
  tenantId: "default",
  deliveryId: "del-1",
  origin: { lat: 8.9806, lng: 38.7578 },
  destination: { lat: 8.9774, lng: 38.7993 },
  profile: "driving",
};

function makeRevision(version = 1, previousRevisionId: string | null = null): RouteRevision {
  return new RouteRevision(
    `rev-${version}`,
    "sess-1",
    version,
    "osrm",
    "driving",
    geometry,
    5000,
    600,
    null,
    version === 1 ? ReplanReason.INITIAL : ReplanReason.DRIVER_REQUEST,
    0,
    false,
    now,
    previousRevisionId,
  );
}

function makeSession(overrides: Record<string, any> = {}): RouteSession {
  const session = new RouteSession(
    overrides.id || "sess-1",
    overrides.deliveryId || "del-1",
    overrides.provider || "osrm",
    overrides.profile || "driving",
    new Coordinates(8.9806, 38.7578),
    new Coordinates(8.9774, 38.7993),
    overrides.distanceMeters ?? 5000,
    overrides.durationSeconds ?? 600,
    geometry,
    null,
    overrides.routeHash || "route-hash",
    overrides.currentRevision ?? 1,
    overrides.status || "active",
    now,
    now,
    overrides.revisions || [makeRevision()],
  );
  return session;
}

function makePlainRoute(provider = "osrm") {
  return {
    id: "route-1",
    geometry,
    distance: { value: 5000, unit: "m" },
    duration: { value: 600, unit: "s" },
    steps: [],
    provider,
  };
}

function makePackManRoute(): PackManRoute {
  return new PackManRoute(
    "route-1",
    geometry,
    new Distance(5000, "m"),
    new Duration(600, "s"),
    [],
    "osrm",
    [],
  );
}

function memoryCache() {
  const store = new Map<string, any>();
  const sets: string[] = [];
  const dels: string[] = [];
  const cache: any = {
    get: async (key: string) => store.get(key) ?? null,
    set: async (key: string, value: any) => {
      sets.push(key);
      store.set(key, value);
    },
    del: async (key: string) => {
      dels.push(key);
      store.delete(key);
    },
  };
  return { cache, store, sets, dels };
}

function eventRecorder() {
  const events: any[] = [];
  return {
    events,
    bus: { publish: async (event: any) => { events.push(event); } } as any,
  };
}

function noopRepo(): any {
  return {
    findSessionById: async () => null,
    findSessionByDeliveryId: async () => null,
    createSession: async () => ({ session: makeSession(), created: true }),
    updateSessionStatus: async () => false,
    appendRevisionChecked: async () => null,
    findRevisionsBySessionId: async () => [],
  };
}

describe("route-session integrity", () => {
  it("returns the existing session for repeated creates without replanning or events", async () => {
    const existing = makeSession({ id: "sess-existing" });
    const repo = {
      ...noopRepo(),
      findSessionByDeliveryId: async () => existing,
    };
    let planCalls = 0;
    const planRoute = {
      execute: async () => {
        planCalls += 1;
        return { routes: [makePlainRoute()], cached: false };
      },
    } as any;
    const recorder = eventRecorder();
    const { cache } = memoryCache();
    const useCase = new CreateRouteSessionUseCase(
      repo, planRoute, cache, new SessionCache(cache), logger, metrics, recorder.bus, "test-ns",
    );

    const result = await useCase.execute(command);

    expect(result.session.id).toBe("sess-existing");
    expect(planCalls).toBe(0);
    expect(recorder.events).toHaveLength(0);
  });

  it("publishes RouteCreated exactly once when concurrent creates race", async () => {
    let stored: RouteSession | null = null;
    let createCalls = 0;
    const repo = {
      ...noopRepo(),
      findSessionByDeliveryId: async () => stored,
      createSession: async (data: any) => {
        createCalls += 1;
        if (stored) return { session: stored, created: false };
        stored = makeSession({ id: "sess-new", deliveryId: data.deliveryId });
        return { session: stored, created: true };
      },
    };
    const planRoute = { execute: async () => ({ routes: [makePlainRoute()], cached: false }) } as any;
    const recorder = eventRecorder();
    const { cache } = memoryCache();
    const useCase = new CreateRouteSessionUseCase(
      repo, planRoute, cache, new SessionCache(cache), logger, metrics, recorder.bus, "test-ns",
    );

    const results = await Promise.all([useCase.execute(command), useCase.execute(command)]);

    expect(createCalls).toBe(2);
    expect(results.every((r) => r.session.id === "sess-new")).toBe(true);
    expect(recorder.events.filter((e) => e.constructor.name === "RouteCreated")).toHaveLength(1);
  });

  it("uses one canonical cache key for planning and session audit", async () => {
    const keys: string[] = [];
    const planCache: any = {
      get: async () => null,
      set: async (key: string) => { keys.push(key); },
      del: async () => {},
    };
    const provider = { route: async () => ({ routes: [makePackManRoute()], provider: "osrm" }) } as any;
    const recorder = eventRecorder();
    const planRoute = new PlanRouteUseCase(
      provider, planCache, logger, metrics, recorder.bus, undefined, undefined, undefined, "test-ns",
    );

    let routeHash = "";
    const repo = {
      ...noopRepo(),
      createSession: async (data: any) => {
        routeHash = data.routeHash;
        return { session: makeSession({ routeHash: data.routeHash }), created: true };
      },
    };
    const { cache } = memoryCache();
    const create = new CreateRouteSessionUseCase(
      repo, planRoute, cache, new SessionCache(cache), logger, metrics, recorder.bus, "test-ns",
    );

    await create.execute(command);

    expect(keys.length).toBeGreaterThan(0);
    expect(routeHash).toBe(keys[0]);
  });

  it("records a route-cache hit in the initial revision and RouteCreated event", async () => {
    let saved: any = null;
    const repo = {
      ...noopRepo(),
      createSession: async (data: any) => {
        saved = data;
        return { session: makeSession(), created: true };
      },
    };
    const planRoute = { execute: async () => ({ routes: [makePlainRoute()], cached: true }) } as any;
    const recorder = eventRecorder();
    const { cache } = memoryCache();
    const useCase = new CreateRouteSessionUseCase(
      repo, planRoute, cache, new SessionCache(cache), logger, metrics, recorder.bus, "test-ns",
    );

    await useCase.execute(command);

    expect(saved.cacheHit).toBe(true);
    const created = recorder.events.find((e) => e.constructor.name === "RouteCreated");
    expect(created.cacheHit).toBe(true);
  });

  it("does not serve a cached completed session by deliveryId", async () => {
    const closed = makeSession({ status: "completed" });
    const { cache, store } = memoryCache();
    const sessionCache = new SessionCache(cache, logger);
    store.set("session:default:delivery:del-1", "sess-1");
    store.set("session:default:sess-1", { ...closed, status: "active" });

    const repo = {
      ...noopRepo(),
      findSessionById: async () => closed,
      findSessionByDeliveryId: async () => closed,
    };
    const useCase = new GetRouteSessionUseCase(repo, sessionCache, logger);

    const result = await useCase.executeByDeliveryId("del-1", "default");

    expect(result?.status).toBe("completed");
    expect(store.has("session:default:sess-1")).toBe(false);
    expect(store.has("session:default:delivery:del-1")).toBe(false);
  });

  it("ignores a cached session that belongs to a different delivery", async () => {
    const stale = makeSession({ id: "sess-other", deliveryId: "del-other" });
    const correct = makeSession({ id: "sess-1", deliveryId: "del-1" });
    const { cache, store } = memoryCache();
    const sessionCache = new SessionCache(cache, logger);
    store.set("session:default:delivery:del-1", "sess-other");
    store.set("session:default:sess-other", stale);

    const repo = {
      ...noopRepo(),
      findSessionById: async () => stale,
      findSessionByDeliveryId: async () => correct,
    };
    const useCase = new GetRouteSessionUseCase(repo, sessionCache, logger);

    const result = await useCase.executeByDeliveryId("del-1", "default");

    expect(result?.id).toBe("sess-1");
    expect(result?.deliveryId).toBe("del-1");
    expect(store.has("session:default:sess-other")).toBe(false);
  });

  it("falls back to DB-backed reads when Redis operations throw", async () => {
    const outageCache: any = {
      get: async () => { throw new Error("redis down"); },
      set: async () => { throw new Error("redis down"); },
      del: async () => { throw new Error("redis down"); },
    };
    const sessionCache = new SessionCache(outageCache, logger);
    const session = makeSession();
    const repo = {
      ...noopRepo(),
      findSessionById: async () => session,
      findSessionByDeliveryId: async () => session,
    };
    const useCase = new GetRouteSessionUseCase(repo, sessionCache, logger);

    await expect(useCase.execute("sess-1", "default")).resolves.toBe(session);
    await expect(useCase.executeByDeliveryId("del-1", "default")).resolves.toBe(session);
  });

  it("conflicts on concurrent replan instead of appending duplicate revisions", async () => {
    let currentRevision = 1;
    const revision1 = makeRevision(1);
    const revisionData: any[] = [];
    const repo = {
      ...noopRepo(),
      findSessionById: async () => makeSession({ currentRevision, revisions: [revision1] }),
      appendRevisionChecked: async (data: any, expectedVersion: number) => {
        revisionData.push(data);
        await Promise.resolve();
        if (expectedVersion !== currentRevision) return null;
        currentRevision = expectedVersion + 1;
        return makeRevision(data.version, data.previousRevisionId);
      },
    };
    const planRoute = {
      execute: async () => {
        await Promise.resolve();
        return { routes: [makePlainRoute()], cached: false };
      },
    } as any;
    const { cache, dels } = memoryCache();
    const recorder = eventRecorder();
    const useCase = new ReplanRouteSessionUseCase(
      repo, planRoute, new SessionCache(cache, logger), logger, recorder.bus,
    );

    const results = await Promise.allSettled([
      useCase.execute({ sessionId: "sess-1", reason: ReplanReason.DRIVER_REQUEST }),
      useCase.execute({ sessionId: "sess-1", reason: ReplanReason.DRIVER_REQUEST }),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected") as PromiseRejectedResult[];
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0].reason).toBeInstanceOf(RoutingError);
    expect(rejected[0].reason.status).toBe(409);
    expect(currentRevision).toBe(2);
    expect(revisionData.every((d) => d.previousRevisionId === revision1.id)).toBe(true);
    expect(dels.filter((key) => key === "session:default:sess-1")).toHaveLength(1);
    expect(recorder.events.filter((e) => e.constructor.name === "RouteReplanned")).toHaveLength(1);
  });

  it("rejects replan for a closed session", async () => {
    const closed = makeSession({ status: "completed" });
    const repo = { ...noopRepo(), findSessionById: async () => closed };
    const useCase = new ReplanRouteSessionUseCase(
      repo, { execute: async () => ({ routes: [makePlainRoute()], cached: false }) } as any,
      new SessionCache(memoryCache().cache), logger, eventRecorder().bus,
    );

    await expect(useCase.execute({ sessionId: "sess-1", reason: ReplanReason.SYSTEM }))
      .rejects.toMatchObject({ code: "CONFLICT", status: 409 });
  });

  it("close invalidates both cache keys and reports the committed revision", async () => {
    const active = makeSession();
    const completed = makeSession({ status: "completed", currentRevision: 2 });
    let reads = 0;
    const repo = {
      ...noopRepo(),
      findSessionById: async () => (reads++ === 0 ? active : completed),
      updateSessionStatus: async () => true,
    };
    const { cache, store } = memoryCache();
    const sessionCache = new SessionCache(cache, logger);
    await sessionCache.set(active as any);
    const recorder = eventRecorder();
    const useCase = new CloseRouteSessionUseCase(repo, sessionCache, recorder.bus, logger);

    await useCase.execute({ sessionId: "sess-1", reason: "completed" });

    expect(store.has("session:default:sess-1")).toBe(false);
    expect(store.has("session:default:del-1")).toBe(false);
    expect(recorder.events).toHaveLength(1);
    expect(recorder.events[0]).toMatchObject({ totalRevisions: 2, finalProvider: "osrm" });
  });

  it("does not publish a completion event when the conditional close update loses", async () => {
    const active = makeSession();
    const repo = {
      ...noopRepo(),
      findSessionById: async () => active,
      updateSessionStatus: async () => false,
    };
    const recorder = eventRecorder();
    const useCase = new CloseRouteSessionUseCase(
      repo, new SessionCache(memoryCache().cache), recorder.bus, logger,
    );

    await useCase.execute({ sessionId: "sess-1", reason: "completed" });

    expect(recorder.events).toHaveLength(0);
  });

  it("denies cross-tenant session close and replan", async () => {
    const repo = {
      ...noopRepo(),
      findSessionById: async (_id: string, tenantId: string) =>
        tenantId === "tenant-a" ? makeSession() : null,
    };
    const recorder = eventRecorder();
    const close = new CloseRouteSessionUseCase(repo, new SessionCache(memoryCache().cache), recorder.bus, logger);
    const replan = new ReplanRouteSessionUseCase(
      repo,
      { execute: async () => { throw new Error("provider must not be called"); } } as any,
      new SessionCache(memoryCache().cache),
      logger,
      recorder.bus,
    );

    await close.execute({ tenantId: "tenant-b", sessionId: "sess-1", reason: "completed" });
    await expect(replan.execute({ tenantId: "tenant-b", sessionId: "sess-1", reason: ReplanReason.SYSTEM }))
      .rejects.toMatchObject({ code: "NOT_FOUND", status: 404 });
    expect(recorder.events).toHaveLength(0);
  });

  it("scopes route history reads to the authenticated tenant", async () => {
    const calls: string[] = [];
    const repo = {
      ...noopRepo(),
      findRevisionsBySessionId: async (_sessionId: string, tenantId: string) => {
        calls.push(tenantId);
        return tenantId === "tenant-a" ? [makeRevision()] : [];
      },
    };
    const useCase = new GetRouteHistoryUseCase(repo);

    expect(await useCase.execute("sess-1", "tenant-a")).toHaveLength(1);
    expect(await useCase.execute("sess-1", "tenant-b")).toHaveLength(0);
    expect(calls).toEqual(["tenant-a", "tenant-b"]);
  });

  it("exposes the immutable revision chain through the history API", async () => {
    const revisions = [makeRevision(1), makeRevision(2, "rev-1"), makeRevision(3, "rev-2")];
    const historyUseCase = { execute: async () => revisions } as any;
    const controller = new RouteSessionController(
      {} as any, {} as any, {} as any, historyUseCase, {} as any, {} as any,
    );
    const res: any = {
      statusCode: 200,
      body: null,
      json(body: any) { this.body = body; return this; },
    };

    await controller.getHistory(
      { params: { id: "sess-1" }, tenantId: "default" } as any,
      res,
      (() => {}) as any,
    );

    const dtos = res.body.data.revisions;
    expect(dtos.map((r: any) => r.previousRevisionId)).toEqual([null, "rev-1", "rev-2"]);
    expect(dtos.map((r: any) => r.id)).toEqual(["rev-1", "rev-2", "rev-3"]);
  });

  it("does not report deviation for a closed session", async () => {
    const closed = makeSession({
      status: "completed",
      geometry: { type: "LineString", coordinates: [[38.7578, 8.9806], [38.7993, 8.9774]] },
    });
    const useCase = new CheckDeviationUseCase(
      { ...noopRepo(), findSessionById: async () => closed } as any,
      logger,
    );

    const result = await useCase.execute({ sessionId: "sess-1", latitude: 8.9806, longitude: 38.7578 });

    expect(result.status).toBe("no_session");
  });
});

describe("Prisma route-session repository integrity", () => {
  const saveData: any = {
    tenantId: "default",
    deliveryId: "del-1",
    provider: "osrm",
    profile: "driving",
    originLat: 8.9806,
    originLng: 38.7578,
    destLat: 8.9774,
    destLng: 38.7993,
    distanceMeters: 5000,
    durationSeconds: 600,
    geometry,
    instructions: null,
    routeHash: "route-hash",
    cacheHit: true,
  };

  it("persists cacheHit in the initial revision and treats a duplicate insert as non-created", async () => {
    let createData: any = null;
    const recordFrom = (data: any) => ({
      id: "sess-1",
      tenantId: data.tenantId,
      deliveryId: data.deliveryId,
      provider: data.provider,
      profile: data.profile,
      originLat: data.originLat,
      originLng: data.originLng,
      destLat: data.destLat,
      destLng: data.destLng,
      distanceMeters: data.distanceMeters,
      durationSeconds: data.durationSeconds,
      geometry: data.geometry,
      instructions: data.instructions ?? null,
      routeHash: data.routeHash,
      currentRevision: data.currentRevision,
      status: data.status,
      createdAt: now,
      updatedAt: now,
      revisions: [{
        id: "rev-1",
        sessionId: "sess-1",
        tenantId: data.tenantId,
        ...data.revisions.create,
        createdAt: now,
      }],
    });
    const prisma: any = {
      routeSession: {
        create: async ({ data }: any) => {
          createData = data;
          return recordFrom(data);
        },
        findFirst: async () => recordFrom(createData),
      },
    };
    const repo = new PrismaRouteSessionRepository(prisma);

    const first = await repo.createSession(saveData);
    expect(first.created).toBe(true);
    expect(createData.revisions.create.cacheHit).toBe(true);

    prisma.routeSession.create = async () => {
      const error: any = new Error("unique constraint");
      error.code = "P2002";
      throw error;
    };
    const duplicate = await repo.createSession(saveData);
    expect(duplicate.created).toBe(false);
    expect(duplicate.session.id).toBe("sess-1");
  });

  it("claims the expected version atomically and links the revision chain", async () => {
    let findWhere: any = null;
    let bumpWhere: any = null;
    const tx: any = {
      routeSession: {
        findFirst: async ({ where }: any) => {
          findWhere = where;
          return { id: "sess-1" };
        },
        updateMany: async ({ where }: any) => {
          bumpWhere = where;
          return { count: 1 };
        },
      },
      routeRevision: {
        findFirst: async () => ({ id: "rev-1" }),
        create: async ({ data }: any) => ({ ...data, id: "rev-2", createdAt: now }),
      },
    };
    const prisma: any = { $transaction: async (fn: any) => fn(tx) };
    const repo = new PrismaRouteSessionRepository(prisma);
    const revisionData: any = {
      tenantId: "default",
      sessionId: "sess-1",
      version: 2,
      previousRevisionId: null,
      provider: "osrm",
      profile: "driving",
      geometry,
      distanceMeters: 5000,
      durationSeconds: 600,
      instructions: null,
      reason: ReplanReason.DRIVER_REQUEST,
      processingTimeMs: 10,
      cacheHit: false,
    };

    const revision = await repo.appendRevisionChecked(revisionData, 1, "active");

    expect(revision?.version).toBe(2);
    expect(revision?.previousRevisionId).toBe("rev-1");
    expect(findWhere).toMatchObject({ currentRevision: 1, status: "active" });
    expect(bumpWhere).toMatchObject({ currentRevision: 1, status: "active" });

    tx.routeSession.findFirst = async () => null;
    expect(await repo.appendRevisionChecked(revisionData, 1, "active")).toBeNull();
  });
});
