import { describe, it, expect } from "vitest";
import { IngestTelemetryUseCase } from "../../src/application/use-cases/ingest-telemetry.use-case";
import { TelemetryController } from "../../src/presentation/controllers/telemetry.controller";
import {
  ITelemetryAggregator,
  TelemetryAggregate,
  TelemetryAggregationInput,
} from "../../src/domain/interfaces/telemetry.interface";
import { TelemetryError } from "../../src/domain/errors/telemetry.errors";

const NOW_MS = Date.parse("2026-11-26T12:00:00.000Z");
const LIMITS = {
  cellPrecision: 3,
  bucketSeconds: 600,
  maxSampleAgeSeconds: 300,
  maxFutureSkewSeconds: 30,
};

class MemoryTelemetryAggregator implements ITelemetryAggregator {
  readonly records: TelemetryAggregationInput[] = [];
  private store = new Map<string, TelemetryAggregate>();

  async aggregate(input: TelemetryAggregationInput): Promise<TelemetryAggregate> {
    this.records.push(input);
    const existing = this.store.get(input.cellKey);
    const aggregate: TelemetryAggregate = {
      cellKey: input.cellKey,
      bucketStartMs: input.bucketStartMs,
      observationCount: (existing?.observationCount ?? 0) + 1,
      speedSumKmh: (existing?.speedSumKmh ?? 0) + input.speedKmh,
      minSpeedKmh: Math.min(existing?.minSpeedKmh ?? Infinity, input.speedKmh),
      maxSpeedKmh: Math.max(existing?.maxSpeedKmh ?? -Infinity, input.speedKmh),
      firstObservedAtMs: Math.min(existing?.firstObservedAtMs ?? Infinity, input.observedAtMs),
      lastObservedAtMs: Math.max(existing?.lastObservedAtMs ?? -Infinity, input.observedAtMs),
      lastBearingDegrees: input.bearing,
    };
    this.store.set(input.cellKey, aggregate);
    return aggregate;
  }

  async read(cellKey: string): Promise<TelemetryAggregate | null> {
    return this.store.get(cellKey) ?? null;
  }
}

function createMockResponse() {
  const res: any = {
    statusCode: 200,
    body: null as any,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(data: any) {
      this.body = data;
      return this;
    },
  };
  return res;
}

function createUseCase(aggregator: ITelemetryAggregator) {
  return new IngestTelemetryUseCase(
    aggregator,
    undefined,
    () => new Date(NOW_MS),
    LIMITS,
  );
}

describe("Driver Telemetry & Live Traffic Aggregation", () => {
  it("aggregates conflicting samples instead of overwriting them", async () => {
    const aggregator = new MemoryTelemetryAggregator();
    const useCase = createUseCase(aggregator);

    const result = await useCase.execute(
      {
        driverId: "driver_addis_101",
        profile: "driving",
        pings: [
          { lat: 9.0105, lng: 38.7612, speedKmh: 12.0, bearing: 180, timestamp: NOW_MS - 2000 },
          { lat: 9.0106, lng: 38.7613, speedKmh: 10.5, bearing: 182, timestamp: NOW_MS - 1000 },
        ],
      },
      "tenant-a",
    );

    expect(result.processedPings).toBe(2);
    expect(result.averageSpeedKmh).toBe(11.3);
    expect(result.congestedSegmentsRecorded).toBe(2);

    const firstKey = aggregator.records[0].cellKey;
    expect(firstKey).toContain("tenant-a");
    const aggregate = await aggregator.read(firstKey);
    expect(aggregate?.observationCount).toBe(2);
    expect(aggregate?.speedSumKmh).toBe(22.5);
    expect(aggregate?.minSpeedKmh).toBe(10.5);
    expect(aggregate?.maxSpeedKmh).toBe(12);
    expect(aggregate?.firstObservedAtMs).toBe(NOW_MS - 2000);
    expect(aggregate?.lastObservedAtMs).toBe(NOW_MS - 1000);
  });

  it("writes canonical cell profiles for API aliases", async () => {
    const aliases: Record<string, string> = {
      car: "driving",
      bike: "cycling",
      moto: "motorcycle",
      tuktuk: "bajaj",
      foot: "walking",
    };

    for (const [profile, canonical] of Object.entries(aliases)) {
      const aggregator = new MemoryTelemetryAggregator();
      await createUseCase(aggregator).execute(
        {
          driverId: "driver_alias",
          profile: profile as any,
          pings: [{ lat: 9.01, lng: 38.76, speedKmh: 20 }],
        },
        "tenant-a",
      );

      expect(aggregator.records[0].profile).toBe(canonical);
      expect(aggregator.records[0].cellKey).toContain(`:${canonical}`);
    }
  });

  it("records healthy flow without marking congestion", async () => {
    const aggregator = new MemoryTelemetryAggregator();
    const result = await createUseCase(aggregator).execute({
      driverId: "driver_gondar_55",
      profile: "bajaj",
      pings: [{ lat: 12.6078, lng: 37.4697, speedKmh: 24.0, bearing: 90 }],
    });

    expect(result.congestedSegmentsRecorded).toBe(0);
    expect(result.averageSpeedKmh).toBe(24);
  });

  it("rejects stale and future telemetry timestamps", async () => {
    const useCase = createUseCase(new MemoryTelemetryAggregator());
    const base = { driverId: "driver_1", profile: "driving" as const };

    await expect(
      useCase.execute({
        ...base,
        pings: [{ lat: 9.01, lng: 38.76, speedKmh: 20, timestamp: NOW_MS - 600_000 }],
      }),
    ).rejects.toMatchObject({ code: "STALE_TELEMETRY", status: 400 } as Partial<TelemetryError>);

    await expect(
      useCase.execute({
        ...base,
        pings: [{ lat: 9.01, lng: 38.76, speedKmh: 20, timestamp: NOW_MS + 600_000 }],
      }),
    ).rejects.toMatchObject({ code: "FUTURE_TELEMETRY", status: 400 } as Partial<TelemetryError>);
  });

  it("uses the authenticated tenant for telemetry cell isolation", async () => {
    const aggregator = new MemoryTelemetryAggregator();
    const controller = new TelemetryController(createUseCase(aggregator));
    const req: any = {
      tenantId: "tenant-b",
      body: {
        driverId: "driver_1",
        profile: "driving",
        pings: [{ lat: 9.01, lng: 38.76, speedKmh: 30 }],
      },
    };
    const res = createMockResponse();

    await controller.ingest(req, res, () => {});

    expect(res.statusCode).toBe(200);
    expect(aggregator.records).toHaveLength(1);
    expect(aggregator.records[0].cellKey).toContain("tenant-b");
  });

  it("rejects invalid telemetry payloads with 400", async () => {
    const controller = new TelemetryController(createUseCase(new MemoryTelemetryAggregator()));
    const req: any = { body: { driverId: "", pings: [] } };
    const res = createMockResponse();

    await controller.ingest(req, res, () => {});

    expect(res.statusCode).toBe(400);
    expect(res.body.success).toBe(false);
  });
});
