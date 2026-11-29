import { afterEach, describe, it, expect, vi } from "vitest";
import { DispatchNearbyUseCase } from "../../src/application/use-cases/dispatch-nearby.use-case";
import { ComputeMatrixUseCase } from "../../src/application/use-cases/compute-matrix.use-case";
import { DispatchController } from "../../src/presentation/controllers/dispatch.controller";
import { StructuredLogger } from "../../src/infrastructure/logging/structured.logger";
import { ObservedTrafficService } from "../../src/domain/services/traffic/observed-traffic.service";
import { telemetryBucketStart } from "../../src/domain/services/traffic/telemetry-cell";

describe("DispatchNearbyUseCase & DispatchController", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  const logger = new StructuredLogger("test", "error");
  const computeMatrix = new ComputeMatrixUseCase(logger);

  // Mock Redis Cache
  const mockRedisClient = {
    geosearch: async (key: string, ...args: any[]) => {
      // Mock 3 drivers around Meskel Square
      return [
        ["drv_1", "1.2", ["38.7600", "9.0120"]], // 1.2km away
        ["drv_2", "0.5", ["38.7700", "9.0150"]], // 0.5km away (across barrier, longer road)
        ["drv_3", "2.1", ["38.7800", "9.0200"]], // 2.1km away
      ];
    },
    smembers: async (key: string) => {
      if (key === "filtered_drivers:del_declined_1") {
        return ["drv_2"]; // drv_2 declined this delivery
      }
      return [];
    },
    pipeline: () => ({
      hget: () => {},
      hmget: () => {},
      exec: async () => [
        [null, ["BAJAJ", "9.0120", "38.7600"]],
        [null, ["CAR", "9.0150", "38.7700"]],
        [null, ["BAJAJ", "9.0200", "38.7800"]],
      ],
    }),
  };

  const mockCache: any = {
    getRawClient: () => mockRedisClient,
  };

  it("should rank explicit candidates by road duration instead of Euclidean distance", async () => {
    const dispatchUseCase = new DispatchNearbyUseCase(computeMatrix, mockCache, logger);

    const pickup = { latitude: 9.0108, longitude: 38.7615 }; // Meskel Sq

    // Driver A: straight-line closer (300m), but let's give coordinates that require detour
    // Driver B: straight-line farther (600m), but direct avenue
    const candidates = [
      { driverId: "drv_closer_straight", latitude: 9.0130, longitude: 38.7615, vehicleType: "bajaj" },
      { driverId: "drv_farther_straight", latitude: 9.0180, longitude: 38.7615, vehicleType: "bajaj" },
    ];

    const result = await dispatchUseCase.execute({
      pickup,
      vehicleType: "bajaj",
      tenantId: "default",
      candidates,
      radiusKm: 5,
      limit: 10,
    });

    expect(result.success).toBe(true);
    expect(result.count).toBe(2);
    expect(result.candidates[0].roadDistanceMeters).toBeDefined();
    expect(result.candidates[0].roadDurationSeconds).toBeDefined();
    expect(result.candidates[0].etaMinutes).toBeGreaterThan(0);
    // Ordered ascending by duration
    expect(result.candidates[0].roadDurationSeconds).toBeLessThanOrEqual(result.candidates[1].roadDurationSeconds);
  });

  it("should query Redis GEO active_drivers, filter excluded drivers, and rank candidates", async () => {
    const dispatchUseCase = new DispatchNearbyUseCase(computeMatrix, mockCache, logger);

    const pickup = { latitude: 9.0108, longitude: 38.7615 };

    const result = await dispatchUseCase.execute({
      pickup,
      vehicleType: "any",
      tenantId: "default",
      deliveryId: "del_declined_1", // drv_2 is excluded
      radiusKm: 5,
      limit: 10,
    });

    expect(result.success).toBe(true);
    // drv_2 was excluded by filtered_drivers:del_declined_1
    const driverIds = result.candidates.map((c) => c.driverId);
    expect(driverIds).not.toContain("drv_2");
    expect(driverIds).toContain("drv_1");
    expect(driverIds).toContain("drv_3");
  });

  it("should handle HTTP controller validation and return 400 on invalid body", async () => {
    const dispatchUseCase = new DispatchNearbyUseCase(computeMatrix, mockCache, logger);
    const controller = new DispatchController(dispatchUseCase, logger);

    let statusCode = 200;
    let jsonPayload: any = null;

    const req: any = {
      body: {
        // Missing required pickup coordinates
        vehicleType: "bajaj",
      },
    };
    const res: any = {
      status: (code: number) => {
        statusCode = code;
        return { json: (d: any) => (jsonPayload = d) };
      },
    };

    await controller.findNearby(req, res);
    expect(statusCode).toBe(400);
    expect(jsonPayload?.error).toBe("Invalid dispatch request");
  });

  it("should reject invalid, stale, mismatched, and duplicate explicit candidates with reasons", async () => {
    const fakeMatrix = {
      execute: async () => ({
        durations: [[10]],
        distances: [[100]],
        sources: [],
        destinations: [],
        profile: "bajaj",
        provider: "osrm",
      }),
    } as any;
    const dispatchUseCase = new DispatchNearbyUseCase(fakeMatrix, mockCache, logger);
    const now = Date.now();

    const result = await dispatchUseCase.execute({
      pickup: { latitude: 9.0108, longitude: 38.7615 },
      vehicleType: "bajaj",
      tenantId: "default",
      mode: "explicit",
      limit: 10,
      candidates: [
        {
          driverId: "drv_ok",
          latitude: 9.013,
          longitude: 38.7615,
          vehicleType: "BAJAJ",
          lastSeenAt: new Date(now - 5_000).toISOString(),
          metadata: { vehiclePlate: "AA-1234", rating: 4.8 },
        },
        { driverId: "drv_ok", latitude: 9.014, longitude: 38.762, vehicleType: "BAJAJ" },
        {
          driverId: "drv_stale",
          latitude: 9.014,
          longitude: 38.762,
          vehicleType: "BAJAJ",
          lastSeenAt: new Date(now - 3_600_000).toISOString(),
        },
        { driverId: "drv_wrong_vehicle", latitude: 9.015, longitude: 38.763, vehicleType: "CAR" },
        { driverId: "drv_zero", latitude: 0, longitude: 0, vehicleType: "BAJAJ" },
      ],
    });

    expect(result.count).toBe(1);
    expect(result.candidates[0].driverId).toBe("drv_ok");
    expect(result.candidates[0].metadata).toEqual({ vehiclePlate: "AA-1234", rating: 4.8 });
    expect(result.candidates[0].locationAgeSeconds).toBeGreaterThanOrEqual(4);
    expect(result.confidence).toBe("high");
    expect(result.rankingSource).toBe("osrm");

    const reasons = result.rejectedCandidates?.map((item) => item.reason) || [];
    expect(reasons).toContain("DUPLICATE_DRIVER_ID");
    expect(reasons).toContain("STALE_LOCATION");
    expect(reasons).toContain("VEHICLE_TYPE_MISMATCH");
    expect(reasons).toContain("INVALID_COORDINATES");
  });

  it("should cache OSRM matrices and report cache as the ranking source", async () => {
    const store = new Map<string, any>();
    let matrixCalls = 0;
    const fakeMatrix = {
      execute: async () => {
        matrixCalls += 1;
        return {
          durations: [[42]],
          distances: [[500]],
          sources: [],
          destinations: [],
          profile: "bajaj",
          provider: "osrm",
        };
      },
    } as any;
    const cache: any = {
      getRawClient: () => mockRedisClient,
      get: async (key: string) => store.get(key) || null,
      set: async (key: string, value: any) => store.set(key, value),
    };
    const dispatchUseCase = new DispatchNearbyUseCase(fakeMatrix, cache, logger);
    const request = {
      pickup: { latitude: 9.0108, longitude: 38.7615 },
      vehicleType: "bajaj",
      tenantId: "default",
      mode: "explicit" as const,
      limit: 10,
      candidates: [
        { driverId: "drv_cache", latitude: 9.013, longitude: 38.7615, vehicleType: "BAJAJ" },
      ],
    };

    const first = await dispatchUseCase.execute(request);
    const second = await dispatchUseCase.execute({ ...request, traceId: "trace-cache-check" });

    expect(matrixCalls).toBe(1);
    expect(first.rankingSource).toBe("osrm");
    expect(first.confidence).toBe("high");
    expect(second.rankingSource).toBe("cache");
    expect(second.cacheHitCount).toBe(1);
    expect(second.traceId).toBe("trace-cache-check");
  });

  it("should cap and chunk large candidate lists", async () => {
    let matrixCalls = 0;
    const fakeMatrix = {
      execute: async () => {
        matrixCalls += 1;
        return {
          durations: [[10]],
          distances: [[120]],
          sources: [],
          destinations: [],
          profile: "bajaj",
          provider: "osrm",
        };
      },
    } as any;
    const dispatchUseCase = new DispatchNearbyUseCase(fakeMatrix, mockCache, logger);

    const result = await dispatchUseCase.execute({
      pickup: { latitude: 9.0108, longitude: 38.7615 },
      vehicleType: "bajaj",
      tenantId: "default",
      mode: "explicit",
      limit: 10,
      candidates: ["a", "b", "c", "d", "e"].map((id) => ({
        driverId: `drv_${id}`,
        latitude: 9.013 + Math.random() * 0.001,
        longitude: 38.7615,
        vehicleType: "BAJAJ",
      })),
      ranking: { maxCandidates: 2, chunkSize: 1 },
    });

    expect(matrixCalls).toBe(2);
    expect(result.count).toBe(2);
    expect(
      result.rejectedCandidates?.filter((item) => item.reason === "CANDIDATE_LIMIT_EXCEEDED").length
    ).toBe(3);
  });

  it("propagates the authenticated tenant into matrix computation for tenant A and B", async () => {
    const execute = vi.fn(async () => ({
      durations: [[10]],
      distances: [[100]],
      state: "real" as const,
      provider: "osrm",
    }));
    const matrix = { execute } as any;
    const dispatchUseCase = new DispatchNearbyUseCase(matrix, mockCache, logger);
    const request = {
      pickup: { latitude: 9.0108, longitude: 38.7615 },
      vehicleType: "bajaj",
      mode: "explicit" as const,
      candidates: [
        { driverId: "drv_tenant", latitude: 9.013, longitude: 38.7615, vehicleType: "BAJAJ" },
      ],
    };

    await dispatchUseCase.execute({ ...request, tenantId: "tenant-a" });
    await dispatchUseCase.execute({ ...request, tenantId: "tenant-b" });

    expect(execute.mock.calls.map(([dto]) => dto.tenantId)).toEqual(["tenant-a", "tenant-b"]);
  });

  it("uses tenant-specific telemetry when a real matrix computation is dispatched", async () => {
    const now = Date.parse("2026-11-26T12:00:00.000Z");
    vi.useFakeTimers();
    vi.setSystemTime(new Date(now));
    const tenantCell = "tenant-a:9.011:38.762:bajaj";
    const read = vi.fn(async (key: string) => {
      if (!key.includes("tenant-a")) return null;
      return {
        cellKey: tenantCell,
        bucketStartMs: telemetryBucketStart(now, 600),
        observationCount: 5,
        speedSumKmh: 100,
        minSpeedKmh: 20,
        maxSpeedKmh: 20,
        firstObservedAtMs: now,
        lastObservedAtMs: now,
      };
    });
    const aggregator = {
      aggregate: async () => { throw new Error("not used"); },
      read,
    } as any;
    const observedTraffic = new ObservedTrafficService(aggregator, {
      cellPrecision: 3,
      bucketSeconds: 600,
      maxSampleAgeSeconds: 300,
      maxFutureSkewSeconds: 30,
      minSamplesForConsumer: 3,
      maxConsumerCells: 25,
      baselineSpeedKmh: { driving: 45, bajaj: 30, cycling: 15, walking: 5, motorcycle: 40 },
    });
    const matrix = new ComputeMatrixUseCase(logger, observedTraffic);
    const dispatchUseCase = new DispatchNearbyUseCase(matrix, mockCache, logger);
    vi.stubGlobal("fetch", vi.fn(async () => ({
      ok: true,
      json: async () => ({ code: "Ok", durations: [[100]], distances: [[500]] }),
    })));

    const result = await dispatchUseCase.execute({
      pickup: { latitude: 9.0108, longitude: 38.7615 },
      vehicleType: "bajaj",
      tenantId: "tenant-a",
      mode: "explicit",
      candidates: [
        { driverId: "drv_observed", latitude: 9.013, longitude: 38.7615, vehicleType: "BAJAJ" },
      ],
    });

    expect(result.success).toBe(true);
    expect(read.mock.calls.some(([key]) => key.includes("tenant-a"))).toBe(true);
    expect(read.mock.calls.some(([key]) => key.includes("default"))).toBe(false);
  });

  it("rejects dispatch requests without an authenticated tenant instead of using default", async () => {
    const execute = vi.fn(async () => ({
      durations: [[10]],
      distances: [[100]],
      state: "real" as const,
      provider: "osrm",
    }));
    const dispatchUseCase = new DispatchNearbyUseCase({ execute } as any, mockCache, logger);

    await expect(dispatchUseCase.execute({
      pickup: { latitude: 9.0108, longitude: 38.7615 },
      vehicleType: "bajaj",
      mode: "explicit",
      candidates: [
        { driverId: "drv_no_tenant", latitude: 9.013, longitude: 38.7615, vehicleType: "BAJAJ" },
      ],
    })).rejects.toMatchObject({
      code: "VALIDATION_ERROR",
      status: 400,
    });
    expect(execute).not.toHaveBeenCalled();
  });

  it("returns an explicit 400 when the controller has no authenticated tenant", async () => {
    const execute = vi.fn(async () => ({
      durations: [[10]],
      distances: [[100]],
      state: "real" as const,
      provider: "osrm",
    }));
    const controller = new DispatchController(
      new DispatchNearbyUseCase({ execute } as any, mockCache, logger),
      logger,
    );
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

    await controller.findNearby({
      body: {
        pickup: { latitude: 9.0108, longitude: 38.7615 },
        vehicleType: "bajaj",
        mode: "explicit",
        candidates: [
          { driverId: "drv_no_tenant", latitude: 9.013, longitude: 38.7615, vehicleType: "BAJAJ" },
        ],
      },
    } as any, res);

    expect(res.statusCode).toBe(400);
    expect(res.body.error).toBe("VALIDATION_ERROR");
    expect(res.body.message).toContain("tenantId");
    expect(execute).not.toHaveBeenCalled();
  });
});
