import { afterEach, describe, expect, it, vi } from "vitest";
import { ComputeMatrixUseCase } from "../../src/application/use-cases/compute-matrix.use-case";
import { DispatchNearbyUseCase } from "../../src/application/use-cases/dispatch-nearby.use-case";
import { MapMatchUseCase } from "../../src/application/use-cases/map-match.use-case";
import { MapMatchController } from "../../src/presentation/controllers/map-match.controller";
import { MatrixController } from "../../src/presentation/controllers/matrix.controller";
import { MatrixRequestSchema } from "../../src/presentation/dto/matrix.dto";
import { DispatchNearbyRequestSchema } from "../../src/presentation/dto/dispatch.dto";
import { CheckDeviationUseCase } from "../../src/application/use-cases/check-deviation.use-case";
import { normalizeVehicleProfile, VehicleProfile } from "../../src/domain/value-objects/profile.vo";
import { config } from "../../src/infrastructure/config";
import { StructuredLogger } from "../../src/infrastructure/logging/structured.logger";

const logger = new StructuredLogger("phase4-test", "error");
const pickup = { latitude: 9.0108, longitude: 38.7615 };

afterEach(() => {
  vi.unstubAllGlobals();
});

function matrixResponse(durations: (number | null)[][], distances: (number | null)[][]) {
  return {
    ok: true,
    json: async () => ({ code: "Ok", durations, distances }),
  };
}

describe("Phase 4 — matrix evidence states", () => {
  it("labels a complete local OSRM matrix as real", async () => {
    vi.stubGlobal("fetch", async () => matrixResponse([[120]], [[600]]));
    const useCase = new ComputeMatrixUseCase(logger);

    const result = await useCase.execute({
      origins: [{ latitude: 9.018, longitude: 38.7615 }],
      destinations: [pickup],
      profile: "car" as any,
      annotations: ["duration", "distance"],
    });

    expect(result.state).toBe("real");
    expect(result.estimatedCells).toEqual([[false]]);
    expect(result.unavailableCells).toEqual([[false]]);
    expect(result.reason).toBeUndefined();
    expect(result.publicFallback).toBe(false);
  });

  it("marks profile-adjusted durations and public-graph answers as estimated", async () => {
    const originalPublicFallback = config.routeProvider.osrm.allowPublicFallback;
    config.routeProvider.osrm.allowPublicFallback = true;
    let calls = 0;
    vi.stubGlobal("fetch", async () => {
      calls += 1;
      if (calls === 1) throw new Error("local OSRM timeout");
      return matrixResponse([[100]], [[1000]]);
    });

    try {
      const result = await new ComputeMatrixUseCase(logger).execute({
        origins: [{ latitude: 9.018, longitude: 38.7615 }],
        destinations: [pickup],
        profile: "bajaj" as any,
        annotations: ["duration", "distance"],
      });

      expect(calls).toBe(2);
      expect(result.state).toBe("estimated");
      expect(result.durations[0][0]).toBe(135);
      expect(result.publicFallback).toBe(true);
      expect(result.reason).toContain("PUBLIC_OSRM_FALLBACK_GRAPH");
      expect(result.reason).toContain("BAJAJ_DURATION_ADJUSTED");
    } finally {
      config.routeProvider.osrm.allowPublicFallback = originalPublicFallback;
    }
  });

  it("labels cycling and walking matrices as estimated from driving distances", async () => {
    for (const profile of ["cycling", "walking"] as const) {
      vi.stubGlobal("fetch", async () => matrixResponse([[120]], [[1000]]));
      const result = await new ComputeMatrixUseCase(logger).execute({
        origins: [{ latitude: 9.018, longitude: 38.7615 }],
        destinations: [pickup],
        profile: profile as any,
        annotations: ["duration", "distance"],
      });

      expect(result.state).toBe("estimated");
      expect(result.estimatedCells).toEqual([[true]]);
      expect(result.reason).toContain("OSRM_DISTANCE");
    }
  });

  it("reports null cells as partial and the controller as unsuccessful", async () => {
    vi.stubGlobal("fetch", async () =>
      matrixResponse([[120], [null]], [[600], [700]]),
    );
    const useCase = new ComputeMatrixUseCase(logger);
    const controller = new MatrixController(useCase, logger);
    let body: any;
    const res: any = { json: (payload: any) => { body = payload; } };
    const request = {
      origins: [
        { latitude: 9.018, longitude: 38.7615 },
        { latitude: 9.019, longitude: 38.7615 },
      ],
      destinations: [pickup],
      profile: "car" as any,
      annotations: ["duration", "distance"],
    };

    const result = await useCase.execute(request);
    await controller.compute({ body: request } as any, res);

    expect(result.state).toBe("partial");
    expect(result.unavailableCells).toEqual([[false], [true]]);
    expect(body.success).toBe(false);
    expect(body.state).toBe("partial");
  });

  it("labels a timeout fallback as estimated, not successful real routing", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("timeout"); });
    const result = await new ComputeMatrixUseCase(logger).execute({
      origins: [{ latitude: 9.018, longitude: 38.7615 }],
      destinations: [pickup],
      profile: "car" as any,
      annotations: ["duration", "distance"],
    });

    expect(result.state).toBe("estimated");
    expect(result.provider).toBe("calibrated-fallback");
    expect(result.reason).toContain("OSRM_UNAVAILABLE_CALIBRATED_FALLBACK");
    expect(result.estimatedCells).toEqual([[true]]);
  });

  it("rejects matrices above the configured cell cap", () => {
    const origins = Array.from({ length: 50 }, (_, i) => ({
      latitude: 9 + i / 1000,
      longitude: 38.7,
    }));
    const destinations = Array.from({ length: 21 }, (_, i) => ({
      latitude: 9.02 + i / 1000,
      longitude: 38.76,
    }));

    const parsed = MatrixRequestSchema.safeParse({ origins, destinations });

    expect(parsed.success).toBe(false);
    if (!parsed.success) {
      expect(parsed.error.issues.some((issue) => issue.message.includes("cells"))).toBe(true);
    }
  });
});

describe("Phase 4 — dispatch assignment gate", () => {
  const freshCandidate = (driverId: string, latitude = 9.013) => ({
    driverId,
    latitude,
    longitude: 38.7615,
    vehicleType: "bajaj",
    lastSeenAt: new Date().toISOString(),
  });

  it("marks calibrated matrix results estimated and disallows assignment", async () => {
    const fakeMatrix: any = {
      execute: async () => ({
        durations: [[100]],
        distances: [[500]],
        provider: "calibrated-fallback",
        state: "estimated",
        estimatedCells: [[true]],
        unavailableCells: [[false]],
      }),
    };
    const useCase = new DispatchNearbyUseCase(fakeMatrix, { getRawClient: () => null } as any, logger);

    const result = await useCase.execute({
      pickup,
      vehicleType: "bajaj",
      tenantId: "default",
      mode: "explicit",
      candidates: [freshCandidate("drv_1")],
    } as any);

    expect(result.state).toBe("estimated");
    expect(result.success).toBe(true);
    expect(result.assignmentAllowed).toBe(false);
    expect(result.candidates[0].estimated).toBe(true);
    expect(result.candidates[0].assignable).toBe(false);
  });

  it("never allows dispatch assignment from estimated bike matrices", async () => {
    const fakeMatrix: any = {
      execute: async () => ({
        durations: [[300]],
        distances: [[1000]],
        provider: "osrm",
        state: "estimated",
        estimatedCells: [[true]],
        unavailableCells: [[false]],
        reason: "BIKE_DURATION_ESTIMATED_FROM_OSRM_DISTANCE",
      }),
    };
    const useCase = new DispatchNearbyUseCase(fakeMatrix, { getRawClient: () => null } as any, logger);

    const result = await useCase.execute({
      pickup,
      vehicleType: "bike",
      tenantId: "default",
      mode: "explicit",
      candidates: [{ ...freshCandidate("drv_bike"), vehicleType: "bike" }],
    } as any);

    expect(result.state).toBe("estimated");
    expect(result.assignmentAllowed).toBe(false);
    expect(result.candidates[0].assignable).toBe(false);
  });

  it("does not report an empty candidate set as a successful ranking", async () => {
    const useCase = new DispatchNearbyUseCase({} as any, { getRawClient: () => null } as any, logger);

    const result = await useCase.execute({
      pickup,
      vehicleType: "bajaj",
      tenantId: "default",
      mode: "explicit",
      candidates: [],
    } as any);

    expect(result.success).toBe(false);
    expect(result.state).toBe("unavailable");
    expect(result.rankingSource).toBe("none");
    expect(result.assignmentAllowed).toBe(false);
  });

  it("rejects stale Redis GPS instead of ranking it", async () => {
    const redis: any = {
      geosearch: async () => [["drv_stale", "0.4", ["38.7615", "9.013"]]],
      smembers: async () => [],
      pipeline: () => ({
        hmget: () => {},
        exec: async () => [
          [null, ["CAR", "9.013", "38.7615", new Date(Date.now() - 3_600_000).toISOString()]],
        ],
      }),
    };
    const useCase = new DispatchNearbyUseCase({} as any, { getRawClient: () => redis } as any, logger);

    const result = await useCase.execute({
      pickup,
      vehicleType: "any",
      tenantId: "default",
      mode: "redis",
    } as any);

    expect(result.count).toBe(0);
    expect(result.state).toBe("unavailable");
    expect(result.rejectedCandidates?.some((item) => item.reason === "STALE_LOCATION")).toBe(true);
  });

  it("rejects unsupported vehicle types at DTO and use-case boundaries", async () => {
    const parsed = DispatchNearbyRequestSchema.safeParse({ pickup, vehicleType: "spaceship" });
    expect(parsed.success).toBe(false);

    const useCase = new DispatchNearbyUseCase({} as any, { getRawClient: () => null } as any, logger);
    await expect(
      useCase.execute({ pickup, vehicleType: "spaceship", tenantId: "default" } as any),
    ).rejects.toMatchObject({ code: "PROFILE_NOT_SUPPORTED", status: 400 });
  });

  it("bounds concurrent matrix chunks while preserving candidate order", async () => {
    const originalConcurrency = config.matrix.maxChunkConcurrency;
    config.matrix.maxChunkConcurrency = 2;
    let active = 0;
    let maxActive = 0;
    const fakeMatrix: any = {
      execute: async ({ origins }: any) => {
        active += 1;
        maxActive = Math.max(maxActive, active);
        await new Promise((resolve) => setTimeout(resolve, 5));
        active -= 1;
        const durations = origins.map((point: any) => [Math.round((point.latitude - 9) * 100000)]);
        return {
          durations,
          distances: origins.map(() => [100]),
          provider: "osrm",
          state: "real",
          estimatedCells: origins.map(() => [false]),
          unavailableCells: origins.map(() => [false]),
        };
      },
    };
    const cache: any = {
      getRawClient: () => null,
      get: async () => null,
      set: async () => {},
    };
    const useCase = new DispatchNearbyUseCase(fakeMatrix, cache, logger);

    try {
      const result = await useCase.execute({
        pickup,
        vehicleType: "bajaj",
        tenantId: "default",
        mode: "explicit",
        limit: 10,
        candidates: [1, 2, 3, 4, 5, 6].map((n) => freshCandidate(`drv_${n}`, 9 + n / 1000)),
        ranking: { maxCandidates: 6, chunkSize: 2 },
      } as any);

      expect(maxActive).toBe(2);
      expect(result.candidates.map((candidate) => candidate.driverId)).toEqual([
        "drv_1", "drv_2", "drv_3", "drv_4", "drv_5", "drv_6",
      ]);
      expect(result.state).toBe("real");
      expect(result.assignmentAllowed).toBe(true);
    } finally {
      config.matrix.maxChunkConcurrency = originalConcurrency;
    }
  });
});

describe("Phase 4 — map-matching truthfulness", () => {
  const useCase = new MapMatchUseCase(logger);
  const coordinates: [number, number][] = [
    [38.7615, 9.0102],
    [38.7613, 9.0109],
    [38.7612, 9.0115],
  ];

  it("returns unavailable with no fake coordinates when OSRM times out", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("aborted"); });

    const result = await useCase.execute({ coordinates, profile: "driving" });

    expect(result.success).toBe(false);
    expect(result.status).toBe("unavailable");
    expect(result.matchedCoordinates).toEqual([]);
    expect(result.inputCoordinates).toEqual(coordinates);
    expect(result.matchCount).toBe(0);
    expect(result.confidence).toBe(0);
  });

  it("reports NoMatch as unmatched, not successful", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({ code: "NoMatch" }),
    }));

    const result = await useCase.execute({ coordinates, profile: "driving" });

    expect(result.success).toBe(false);
    expect(result.status).toBe("unmatched");
    expect(result.reason).toContain("NoMatch");
  });

  it("normalizes canonical vehicle profiles through the shared definition", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({
        code: "Ok",
        matchings: [{
          confidence: 0.9,
          distance: 300,
          duration: 60,
          geometry: { type: "LineString", coordinates },
        }],
        tracepoints: coordinates.map(() => ({ matchings_index: 0 })),
      }),
    }));

    const result = await useCase.execute({ coordinates, profile: "truck" as any });

    expect(result.success).toBe(true);
    expect(result.status).toBe("matched");
    expect(result.profileAdjusted).toBe(true);
    expect(result.profile).toBe("driving");
    expect(result.reason).toContain("PROFILE_TRUCK_MAPPED_TO_DRIVING");
  });

  it("reports partial traces and respects a real zero confidence", async () => {
    vi.stubGlobal("fetch", async () => ({
      ok: true,
      json: async () => ({
        code: "Ok",
        matchings: [{
          confidence: 0,
          distance: 300,
          duration: 60,
          geometry: { type: "LineString", coordinates },
        }],
        tracepoints: [{ matchings_index: 0 }, { matchings_index: 0 }, null],
      }),
    }));

    const controller = new MapMatchController(useCase);
    const result = await useCase.execute({ coordinates, profile: "driving" });
    let body: any;
    const res: any = { status: () => ({ json: (payload: any) => { body = payload; } }), json: (payload: any) => { body = payload; } };
    await controller.match({ body: { coordinates, profile: "driving" } } as any, res, () => {});

    expect(result.status).toBe("partial");
    expect(result.confidence).toBe(0);
    expect(result.reason).toContain("SOME_INPUT_POINTS_UNMATCHED");
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("partial");
  });
});

describe("Phase 4 — deviation and canonical vehicles", () => {
  const repo: any = {
    findSessionById: async () => ({
      isActive: true,
      geometry: {
        type: "LineString",
        coordinates: [[38.7615, 9.0108], [38.7625, 9.0108]],
      },
    }),
  };

  it("rejects NaN coordinates instead of reporting on_route", async () => {
    const useCase = new CheckDeviationUseCase(repo, logger);
    await expect(
      useCase.execute({ sessionId: "sess-1", latitude: NaN, longitude: 38.7615 }),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", status: 400 });
  });

  it("honors a zero deviation threshold", async () => {
    const useCase = new CheckDeviationUseCase(repo, logger);
    const result = await useCase.execute({
      sessionId: "sess-1",
      latitude: 9.0118,
      longitude: 38.7615,
      thresholdMeters: 0,
    });

    expect(result.thresholdMeters).toBe(0);
    expect(result.status).toBe("off_route");
  });

  it("normalizes all canonical vehicle aliases from one definition", () => {
    expect(normalizeVehicleProfile("TUKTUK")).toBe(VehicleProfile.BAJAJ);
    expect(normalizeVehicleProfile("sedan")).toBe(VehicleProfile.CAR);
    expect(normalizeVehicleProfile("bicycle")).toBe(VehicleProfile.BIKE);
    expect(normalizeVehicleProfile("VAN")).toBe(VehicleProfile.TRUCK);
    expect(normalizeVehicleProfile("spaceship")).toBeUndefined();
  });
});
