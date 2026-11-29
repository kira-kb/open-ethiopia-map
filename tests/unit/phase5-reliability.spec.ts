import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../src/infrastructure/config";
import {
  applyConfidenceEvent,
  ConfidenceEventState,
  LocationConfidence,
  isStaleConfidenceEvent,
} from "../../src/domain/entities/location-confidence.entity";
import { DeliveryCompleted } from "../../src/domain/events";
import { ConfidenceWorker } from "../../src/infrastructure/workers/confidence.worker";
import { RedisEventBridge } from "../../src/infrastructure/workers/redis-event-bridge";
import { StructuredLogger } from "../../src/infrastructure/logging/structured.logger";
import { NoopMetricsRegistry } from "../../src/infrastructure/metrics/noop.metrics";
import { ObservedTrafficService } from "../../src/domain/services/traffic/observed-traffic.service";
import { AGGREGATE_SCRIPT } from "../../src/infrastructure/cache/redis-telemetry-aggregator";
import { MatrixRequestSchema } from "../../src/presentation/dto/matrix.dto";
import { normalizeTrafficProfile } from "../../src/domain/value-objects";
import { ComputeMatrixUseCase } from "../../src/application/use-cases/compute-matrix.use-case";
import { ITelemetryAggregator, TelemetryAggregate } from "../../src/domain/interfaces/telemetry.interface";
import {
  buildTelemetryBucketKey,
  buildTelemetryCellKey,
  telemetryBucketStart,
} from "../../src/domain/services/traffic/telemetry-cell";

const logger = new StructuredLogger("phase5-test", "error");
const metrics = new NoopMetricsRegistry();
const NOW = Date.parse("2026-11-26T12:00:00.000Z");

afterEach(() => {
  vi.unstubAllGlobals();
});

function zeroState(): ConfidenceEventState {
  return {
    successfulDeliveries: 0,
    failedDeliveries: 0,
    driverCorrections: 0,
    driverHelpRequests: 0,
    successfulFirstAttempt: 0,
    customerCorrections: 0,
    confirmationCount: 0,
    editCount: 0,
    confidenceScore: 0,
  };
}

class LedgerRepo {
  readonly applications: any[] = [];
  readonly seen = new Set<string>();
  fail = false;

  async applyDeliveryEvent(application: any) {
    if (this.fail) throw new Error("database unavailable");
    const key = `${application.tenantId}:${application.eventId}`;
    if (this.seen.has(key)) {
      return { applied: false, duplicate: true, confidence: null };
    }
    this.seen.add(key);
    this.applications.push(application);
    return { applied: true, duplicate: false, confidence: new LocationConfidence({ coordHash: application.coordHash }) };
  }

  async findByCoordHash() { return null; }
  async findByPlaceId() { return null; }
  async save(confidence: LocationConfidence) { return confidence; }
  async upsertByCoordHash() { return new LocationConfidence({ coordHash: "x" }); }
}

class FakeRedisClient {
  readonly acked: string[] = [];
  readonly added: any[][] = [];
  readonly deleted: string[] = [];
  readonly hashes = new Map<string, Record<string, string>>();
  readonly listeners = new Map<string, Array<(...args: any[]) => void>>();
  pending: any[] = [];
  claims: Array<[string, string[]]> = [];

  on(event: string, listener: (...args: any[]) => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }

  emit(event: string, ...args: any[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }

  async connect(): Promise<void> {}
  disconnect(): void {}
  async subscribe(): Promise<void> {}
  async xgroup(): Promise<void> {}
  async xreadgroup(): Promise<null> { return null; }
  async xack(_key: string, _group: string, ...ids: string[]): Promise<number> {
    this.acked.push(...ids);
    return ids.length;
  }
  async xadd(key: string, ...args: any[]): Promise<string> {
    this.added.push([key, ...args]);
    return `generated-${this.added.length}`;
  }
  async xpending(...args: any[]): Promise<any> {
    if (args.length === 2) return [this.pending.length, "0-0", "0-0", []];
    return this.pending;
  }
  async xclaim(): Promise<Array<[string, string[]]>> { return this.claims; }
  async xautoclaim(): Promise<any> { return ["0-0", this.claims, []]; }
  private hash(key: string): Record<string, string> {
    const existing = this.hashes.get(key) ?? {};
    this.hashes.set(key, existing);
    return existing;
  }

  async hincrby(key: string, field: string, increment: number): Promise<number> {
    const hash = this.hash(key);
    const next = Number(hash[field] ?? 0) + increment;
    hash[field] = String(next);
    return next;
  }
  async hset(key: string, field: string, value: string): Promise<number> {
    this.hash(key)[field] = value;
    return 1;
  }
  async hget(key: string, field: string): Promise<string | null> {
    return this.hashes.get(key)?.[field] ?? null;
  }
  async del(key: string): Promise<number> {
    const existed = this.hashes.delete(key);
    if (existed) this.deleted.push(key);
    return existed ? 1 : 0;
  }
  async expire(): Promise<number> { return 1; }
}

function createBridge(worker: any) {
  const create = { execute: vi.fn(async () => ({ sessionId: "s1" })) } as any;
  const close = { execute: vi.fn(async () => ({ closed: true })) } as any;
  return { bridge: new RedisEventBridge(create, close, worker, logger, metrics), create, close };
}

function fieldsOf(entry: any[]): Record<string, string> {
  const result: Record<string, string> = {};
  const args = entry.slice(2);
  for (let i = 0; i + 1 < args.length; i += 2) result[String(args[i])] = String(args[i + 1]);
  return result;
}

describe("Phase 5 — confidence semantics", () => {
  it("protects low-sample coordinates from high confidence", () => {
    const first = applyConfidenceEvent(zeroState(), {
      type: "DELIVERY_COMPLETED",
      firstAttempt: true,
      occurredAt: new Date(NOW),
    });
    expect(first.state.confidenceScore).toBeLessThanOrEqual(0.39);
    expect(first.confidenceLevel).toBe("LOW");
    expect(first.confidenceReason).toContain("DELIVERY_COMPLETED");

    const gated = applyConfidenceEvent(
      { ...zeroState(), successfulDeliveries: 1, confidenceScore: 0.8 },
      { type: "DELIVERY_FAILED_LOCATION", occurredAt: new Date(NOW) },
    );
    expect(gated.state.confidenceScore).toBeLessThanOrEqual(0.39);
    expect(gated.confidenceReason).toContain("LOW_SAMPLE_GATE");

    const second = applyConfidenceEvent(first.state, {
      type: "DELIVERY_COMPLETED",
      firstAttempt: true,
      occurredAt: new Date(NOW + 1000),
    });
    expect(second.state.confidenceScore).toBeLessThanOrEqual(0.39);

    const third = applyConfidenceEvent(second.state, {
      type: "DELIVERY_COMPLETED",
      firstAttempt: true,
      occurredAt: new Date(NOW + 2000),
    });
    expect(third.state.confidenceScore).toBeGreaterThan(0.39);
  });

  it("records a negative first event instead of dropping it", () => {
    const result = applyConfidenceEvent(zeroState(), {
      type: "DELIVERY_FAILED_LOCATION",
      occurredAt: new Date(NOW),
    });
    expect(result.state.failedDeliveries).toBe(1);
    expect(result.state.confidenceScore).toBe(0);
    expect(result.confidenceReason).toContain("DELIVERY_FAILED_LOCATION");
  });

  it("applies time decay and consistent first-attempt semantics", () => {
    const seeded: ConfidenceEventState = {
      ...zeroState(),
      successfulDeliveries: 4,
      confirmationCount: 4,
      successfulFirstAttempt: 4,
      confidenceScore: 0.5,
      lastEventAt: new Date(NOW - 60 * 86_400_000),
    };
    const decayed = applyConfidenceEvent(seeded, {
      type: "DELIVERY_COMPLETED",
      firstAttempt: false,
      occurredAt: new Date(NOW),
    });
    expect(decayed.confidenceReason).toContain("TIME_DECAY_APPLIED");
    expect(decayed.state.confidenceScore).toBeCloseTo(0.225, 3);
    expect(decayed.state.successfulFirstAttempt).toBe(4);

    const firstAttempt = applyConfidenceEvent(zeroState(), {
      type: "DELIVERY_COMPLETED",
      firstAttempt: false,
      occurredAt: new Date(NOW),
    });
    expect(firstAttempt.state.successfulFirstAttempt).toBe(0);
  });

  it("preserves successful-delivery timestamps through later non-success events", () => {
    const completed = applyConfidenceEvent(zeroState(), {
      type: "DELIVERY_COMPLETED",
      firstAttempt: true,
      occurredAt: new Date(NOW),
    });
    expect(completed.lastSuccessfulDelivery?.getTime()).toBe(NOW);
    expect(completed.lastConfirmedAt?.getTime()).toBe(NOW);

    const failed = applyConfidenceEvent(completed.state, {
      type: "DELIVERY_FAILED_LOCATION",
      occurredAt: new Date(NOW + 1000),
    });

    expect(failed.lastSuccessfulDelivery?.getTime()).toBe(NOW);
    expect(failed.lastConfirmedAt?.getTime()).toBe(NOW);
    expect(failed.state.lastSuccessfulDelivery?.getTime()).toBe(NOW);
    expect(failed.state.lastConfirmedAt?.getTime()).toBe(NOW);
  });

  it("ignores stale events instead of moving the confidence timeline backwards", () => {
    const current = applyConfidenceEvent(zeroState(), {
      type: "DELIVERY_COMPLETED",
      firstAttempt: true,
      occurredAt: new Date(NOW),
    });

    expect(isStaleConfidenceEvent(current.state, new Date(NOW - 1000))).toBe(true);
    expect(isStaleConfidenceEvent(current.state, new Date(NOW))).toBe(false);

    const stale = applyConfidenceEvent(current.state, {
      type: "DELIVERY_FAILED_LOCATION",
      occurredAt: new Date(NOW - 1000),
    });

    expect(stale.state).toEqual(current.state);
    expect(stale.confidenceReason).toBe("STALE_EVENT_IGNORED");
    expect(stale.lastSuccessfulDelivery?.getTime()).toBe(NOW);
  });
});

describe("Phase 5 — confidence event processing", () => {
  const payload = {
    type: "DELIVERY_COMPLETED" as const,
    eventId: "event-1",
    deliveryId: "delivery-1",
    tenantId: "tenant-a",
    dropLat: 9.0108,
    dropLng: 38.7615,
    placeId: "place-1",
    locationId: "location-1",
    userId: "user-1",
    firstAttempt: true,
    timestamp: new Date(NOW).toISOString(),
  };

  it("applies a duplicate event ID only once, even under concurrent workers", async () => {
    const repo = new LedgerRepo();
    const worker = new ConfidenceWorker(repo as any, logger);
    const event = new DeliveryCompleted(
      "place-1", "9.0108:38.7615", "delivery-1", "user-1",
      "location-1", true, new Date(NOW), "tenant-a", "event-1", new Date(NOW),
    );

    await Promise.all([
      worker.handleDeliveryCompleted(event),
      worker.handleDeliveryCompleted(event),
      worker.handleDeliveryCompleted(event),
    ]);

    expect(repo.applications).toHaveLength(1);
    expect(repo.applications[0].eventId).toBe("event-1");
  });

  it("treats the same event ID in a different tenant as a distinct event", async () => {
    const repo = new LedgerRepo();
    const worker = new ConfidenceWorker(repo as any, logger);
    const makeEvent = (tenantId: string) => new DeliveryCompleted(
      "place-1", "9.0108:38.7615", "delivery-1", "user-1",
      "location-1", true, new Date(NOW), tenantId, "event-shared-id", new Date(NOW),
    );

    await worker.handleDeliveryCompleted(makeEvent("tenant-a"));
    await worker.handleDeliveryCompleted(makeEvent("tenant-b"));

    expect(repo.applications).toHaveLength(2);
    expect(repo.applications.map((entry) => entry.tenantId)).toEqual(["tenant-a", "tenant-b"]);
  });

  it("propagates repository failures so the stream can retry", async () => {
    const repo = new LedgerRepo();
    repo.fail = true;
    const worker = new ConfidenceWorker(repo as any, logger);
    const event = new DeliveryCompleted(
      undefined, "9.0108:38.7615", "delivery-1", undefined,
      undefined, true, new Date(NOW), "tenant-a", "event-2", new Date(NOW),
    );

    await expect(worker.handleDeliveryCompleted(event)).rejects.toThrow("database unavailable");
  });

  it("surfaces stale repository outcomes instead of reporting success", async () => {
    const info = vi.fn();
    const warn = vi.fn();
    const applyDeliveryEvent = vi.fn(async () => ({
      applied: false,
      duplicate: false,
      confidence: null,
      outcome: "STALE_EVENT_IGNORED" as const,
    }));
    const fakeLogger = { info, warn, error: vi.fn(), debug: vi.fn() } as any;
    const repo = {
      applyDeliveryEvent,
      findByCoordHash: vi.fn(async () => null),
      findByPlaceId: vi.fn(async () => null),
      save: vi.fn(async (confidence: LocationConfidence) => confidence),
      upsertByCoordHash: vi.fn(async () => new LocationConfidence({ coordHash: "x" })),
    };
    const worker = new ConfidenceWorker(repo as any, fakeLogger);
    const event = new DeliveryCompleted(
      "place-1", "9.0108:38.7615", "delivery-1", "user-1",
      "location-1", true, new Date(NOW), "tenant-a", "event-stale", new Date(NOW),
    );

    await worker.handleDeliveryCompleted(event);

    expect(applyDeliveryEvent).toHaveBeenCalledTimes(1);
    expect(warn).toHaveBeenCalledWith(
      "Stale delivery confidence event ignored",
      expect.objectContaining({ outcome: "STALE_EVENT_IGNORED", eventId: "event-stale" }),
    );
    expect(info).not.toHaveBeenCalled();
  });

  it("uses one confidence path and preserves event metadata", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => {}),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge } = createBridge(worker);

    await bridge.handleEvent(payload);

    expect(worker.handleDeliveryCompleted).toHaveBeenCalledTimes(1);
    const event = worker.handleDeliveryCompleted.mock.calls[0][0];
    expect(event.coordHash).toBe("9.0108:38.7615");
    expect(event.eventId).toBe("event-1");
    expect(event.placeId).toBe("place-1");
    expect(event.locationId).toBe("location-1");
    expect(event.userId).toBe("user-1");
    expect(event.occurredAt.getTime()).toBe(NOW);
  });

  it("derives distinct fallback confidence IDs for distinct semantic events", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => {}),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge } = createBridge(worker);
    const base = {
      type: "DELIVERY_COMPLETED" as const,
      deliveryId: "delivery-fallback",
      tenantId: "tenant-a",
      dropLat: 9.0108,
      dropLng: 38.7615,
      timestamp: new Date(NOW).toISOString(),
    };

    await bridge.handleEvent({ ...base, firstAttempt: true } as any);
    await bridge.handleEvent({ ...base, firstAttempt: false } as any);
    await bridge.handleEvent({ ...base, firstAttempt: true } as any);

    const ids = worker.handleDeliveryCompleted.mock.calls.map((call) => call[0].eventId);
    expect(ids[0]).toMatch(/^fallback:/);
    expect(ids[1]).not.toBe(ids[0]);
    expect(ids[2]).toBe(ids[0]);
  });

  it("normalizes delivery-created vehicle aliases into session profiles", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => {}),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge, create } = createBridge(worker);
    const aliases: Record<string, string> = {
      bike: "cycling",
      bicycle: "cycling",
      foot: "walking",
      walking: "walking",
      moto: "motorcycle",
      tuktuk: "bajaj",
      unknown: "driving",
    };

    for (const [vehicleType, expected] of Object.entries(aliases)) {
      create.execute.mockClear();
      await bridge.handleEvent({
        type: "DELIVERY_CREATED",
        deliveryId: "delivery-profile",
        tenantId: "tenant-a",
        vehicleType,
        pickups: [{ lat: 9.0, lng: 38.7 }],
        destination: { lat: 9.1, lng: 38.8 },
      } as any);
      expect(create.execute).toHaveBeenCalledWith(
        expect.objectContaining({ profile: expected }),
      );
    }
  });

  it("replays pending stream entries after an interrupted consume", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => {}),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge } = createBridge(worker);
    const client = new FakeRedisClient();
    client.pending = [["100-0", "consumer", 60000, 1]];
    client.claims = [["100-0", ["data", JSON.stringify(payload)]]];

    await bridge.reclaimPending(client as any);

    expect(worker.handleDeliveryCompleted).toHaveBeenCalledTimes(1);
    expect(client.acked).toContain("100-0");
  });

  it("moves repeatedly failed events to a dead-letter stream with correlation metadata", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => { throw new Error("db down"); }),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge } = createBridge(worker);
    const client = new FakeRedisClient();

    for (let attempt = 0; attempt <= config.confidence.streamMaxAttempts; attempt += 1) {
      await bridge.processStreamEntry(client as any, "200-0", { data: JSON.stringify(payload) });
    }

    expect(worker.handleDeliveryCompleted).toHaveBeenCalledTimes(config.confidence.streamMaxAttempts);
    const dlq = client.added.find(
      (entry) => entry[0] === "delivery:lifecycle:dlq" &&
        fieldsOf(entry).reason === "MAX_ATTEMPTS_EXCEEDED",
    );
    expect(dlq).toBeDefined();
    expect(fieldsOf(dlq!)).toMatchObject({
      streamId: "200-0",
      eventId: "event-1",
      tenantId: "tenant-a",
      deliveryId: "delivery-1",
      type: "DELIVERY_COMPLETED",
      reason: "MAX_ATTEMPTS_EXCEEDED",
      attempts: String(config.confidence.streamMaxAttempts + 1),
      error: "db down",
      data: JSON.stringify(payload),
    });
    expect(client.acked).toContain("200-0");
    expect(client.deleted).toContain("delivery:lifecycle:attempts:200-0");
  });

  it("dead-letters malformed stream payloads immediately without retrying", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => {}),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge } = createBridge(worker);
    const client = new FakeRedisClient();

    await bridge.processStreamEntry(client as any, "201-0", { data: "not-json" });

    expect(worker.handleDeliveryCompleted).not.toHaveBeenCalled();
    const dlq = client.added.find((entry) => entry[0] === "delivery:lifecycle:dlq");
    expect(fieldsOf(dlq!)).toMatchObject({
      streamId: "201-0",
      reason: "INVALID_PAYLOAD",
      attempts: "1",
      type: "UNKNOWN",
      tenantId: "default",
      data: "not-json",
    });
    expect(client.acked).toContain("201-0");
    expect(client.deleted).toContain("delivery:lifecycle:attempts:201-0");
  });

  it("clears the attempt counter after a successful stream entry", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => {}),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge } = createBridge(worker);
    const client = new FakeRedisClient();

    await bridge.processStreamEntry(client as any, "300-0", { data: JSON.stringify(payload) });

    expect(worker.handleDeliveryCompleted).toHaveBeenCalledTimes(1);
    expect(client.acked).toContain("300-0");
    expect(client.deleted).toContain("delivery:lifecycle:attempts:300-0");
    expect(client.added.some((entry) => entry[0] === "delivery:lifecycle:dlq")).toBe(false);
  });

  it("enqueues legacy pub/sub messages through the stream without processing inline", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => {}),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge } = createBridge(worker);
    const client = new FakeRedisClient();

    await (bridge as any).ingestPubSubMessage(client as any, JSON.stringify(payload));

    const streamEntry = client.added.find((entry) => entry[0] === "delivery:lifecycle:stream");
    expect(streamEntry).toBeDefined();
    expect(fieldsOf(streamEntry!)).toMatchObject({
      source: "delivery:lifecycle",
      eventId: "event-1",
      tenantId: "tenant-a",
      type: "DELIVERY_COMPLETED",
      deliveryId: "delivery-1",
      data: JSON.stringify(payload),
    });
    expect(worker.handleDeliveryCompleted).not.toHaveBeenCalled();
  });

  it("derives a stable event id for pub/sub messages without one", async () => {
    const worker = {
      handleDeliveryCompleted: vi.fn(async () => {}),
      handleAddressCorrected: vi.fn(async () => {}),
      handleDeliveryFailedLocation: vi.fn(async () => {}),
      handleDriverRequestedHelp: vi.fn(async () => {}),
    };
    const { bridge } = createBridge(worker);
    const client = new FakeRedisClient();
    const message = JSON.stringify({ ...payload, eventId: undefined });

    await (bridge as any).ingestPubSubMessage(client as any, message);
    await (bridge as any).ingestPubSubMessage(client as any, message);

    const entries = client.added.filter((entry) => entry[0] === "delivery:lifecycle:stream");
    expect(entries).toHaveLength(2);
    expect(fieldsOf(entries[0]).eventId).toMatch(/^pubsub:/);
    expect(fieldsOf(entries[0]).eventId).toBe(fieldsOf(entries[1]).eventId);
    expect(worker.handleDeliveryCompleted).not.toHaveBeenCalled();
  });
});

describe("Phase 5 — observed telemetry consumers", () => {
  class CountingAggregator implements ITelemetryAggregator {
    constructor(private readonly evidence: TelemetryAggregate | null) {}
    async aggregate(): Promise<TelemetryAggregate> { throw new Error("not used"); }
    async read(): Promise<TelemetryAggregate | null> { return this.evidence; }
  }

  const settings = {
    cellPrecision: 3,
    bucketSeconds: 600,
    maxSampleAgeSeconds: 300,
    maxFutureSkewSeconds: 30,
    minSamplesForConsumer: 3,
    maxConsumerCells: 25,
    baselineSpeedKmh: { driving: 45, bajaj: 30, cycling: 15, walking: 5, motorcycle: 40 },
  };

  it("uses fresh, sufficiently sampled cells and ignores sparse cells", async () => {
    const cell = buildTelemetryCellKey("tenant-a", 9.0108, 38.7615, "driving", 3);
    const bucket = buildTelemetryBucketKey(cell, telemetryBucketStart(NOW, 600));
    const evidence: TelemetryAggregate = {
      cellKey: bucket,
      bucketStartMs: telemetryBucketStart(NOW, 600),
      observationCount: 3,
      speedSumKmh: 30,
      minSpeedKmh: 8,
      maxSpeedKmh: 12,
      firstObservedAtMs: NOW - 2000,
      lastObservedAtMs: NOW - 500,
    };

    const service = new ObservedTrafficService(new CountingAggregator(evidence), settings);
    const observed = await service.lookupMultiplier(
      [[38.7615, 9.0108]], "driving", "tenant-a", new Date(NOW),
    );
    expect(observed.source).toBe("observed");
    expect(observed.multiplier).toBe(2.5);

    const sparseService = new ObservedTrafficService(
      new CountingAggregator({ ...evidence, observationCount: 1, speedSumKmh: 10 }),
      settings,
    );
    const sparse = await sparseService.lookupMultiplier(
      [[38.7615, 9.0108]], "driving", "tenant-a", new Date(NOW),
    );
    expect(sparse.source).toBe("unavailable");
  });

  it("applies observed telemetry to the calibrated matrix fallback", async () => {
    vi.stubGlobal("fetch", async () => { throw new Error("OSRM unavailable"); });
    const dto = {
      origins: [{ latitude: 9.1, longitude: 38.9 }],
      destinations: [{ latitude: 9.11, longitude: 38.91 }],
      profile: "car" as any,
      annotations: ["duration", "distance"] as Array<"duration" | "distance">,
    };
    const baseline = await new ComputeMatrixUseCase(logger).execute(dto);
    const observedService = {
      lookupMultiplier: vi.fn(async () => ({
        source: "observed" as const,
        multiplier: 2,
        cellKey: "cell-x",
        zoneName: "OBSERVED_TELEMETRY:cell-x",
      })),
    } as any;
    const observed = await new ComputeMatrixUseCase(logger, observedService).execute(dto);

    expect(observed.durations[0][0]).toBeGreaterThan(baseline.durations[0][0]!);
    expect(observed.reason).toContain("OBSERVED_TELEMETRY_ADJUSTMENT");
  });

  class KeyedAggregator implements ITelemetryAggregator {
    constructor(private readonly byKey: Map<string, TelemetryAggregate>) {}
    async aggregate(): Promise<TelemetryAggregate> { throw new Error("not used"); }
    async read(key: string): Promise<TelemetryAggregate | null> {
      return this.byKey.get(key) ?? null;
    }
  }

  function cellEvidence(cellKey: string, bucketStartMs: number, speedKmh: number): TelemetryAggregate {
    return {
      cellKey: buildTelemetryBucketKey(cellKey, bucketStartMs),
      bucketStartMs,
      observationCount: 3,
      speedSumKmh: speedKmh * 3,
      minSpeedKmh: speedKmh - 1,
      maxSpeedKmh: speedKmh + 1,
      firstObservedAtMs: NOW - 2000,
      lastObservedAtMs: NOW - 1000,
    };
  }

  it("normalizes every API profile into the canonical telemetry cell", async () => {
    const aliases: Record<string, string> = {
      car: "driving",
      driving: "driving",
      automobile: "driving",
      sedan: "driving",
      any: "driving",
      truck: "driving",
      bike: "cycling",
      bicycle: "cycling",
      scooter: "cycling",
      moto: "motorcycle",
      motorbike: "motorcycle",
      motorcycle: "motorcycle",
      tuktuk: "bajaj",
      foot: "walking",
    };

    for (const [input, canonical] of Object.entries(aliases)) {
      expect(normalizeTrafficProfile(input)).toBe(canonical);

      const cell = buildTelemetryCellKey("tenant-a", 9.0108, 38.7615, canonical, 3);
      const bucketStart = telemetryBucketStart(NOW, 600);
      const baseline = settings.baselineSpeedKmh[canonical];
      const key = buildTelemetryBucketKey(cell, bucketStart);
      const service = new ObservedTrafficService(
        new KeyedAggregator(new Map([[key, cellEvidence(cell, bucketStart, baseline / 1.5)]])),
        settings,
      );

      const observed = await service.lookupMultiplier(
        [[38.7615, 9.0108]], input, "tenant-a", new Date(NOW),
      );
      expect(observed.source, `${input} -> ${canonical}`).toBe("observed");
      expect(observed.multiplier, `${input} -> ${canonical}`).toBeCloseTo(1.5, 5);
      expect(observed.observedAtMs).toBe(NOW - 1000);
    }
  });

  it("reads fresh evidence from every bucket inside the configured window", async () => {
    const bucketSeconds = 60;
    const shortSettings = { ...settings, bucketSeconds, maxSampleAgeSeconds: 300 };
    const cell = buildTelemetryCellKey("tenant-a", 9.0108, 38.7615, "driving", 3);
    const oldBucket = telemetryBucketStart(NOW, bucketSeconds) - 4 * bucketSeconds * 1000;
    const service = new ObservedTrafficService(
      new KeyedAggregator(new Map([[buildTelemetryBucketKey(cell, oldBucket), cellEvidence(cell, oldBucket, 30)]])),
      shortSettings,
    );

    const observed = await service.lookupMultiplier(
      [[38.7615, 9.0108]], "car", "tenant-a", new Date(NOW),
    );

    expect(observed.source).toBe("observed");
    expect(observed.multiplier).toBeCloseTo(1.5, 5);
  });

  it("keeps route-profile and vehicle-profile matrix inputs distinct", () => {
    expect(MatrixRequestSchema.parse({ origins: [{ latitude: 9, longitude: 38 }], destinations: [{ latitude: 9, longitude: 38 }] }).profile).toBe("driving");
    expect(MatrixRequestSchema.parse({ origins: [{ latitude: 9, longitude: 38 }], destinations: [{ latitude: 9, longitude: 38 }], profile: "motorcycle" }).profile).toBe("motorcycle");
    expect(MatrixRequestSchema.parse({ origins: [{ latitude: 9, longitude: 38 }], destinations: [{ latitude: 9, longitude: 38 }], profile: "car" }).profile).toBe("driving");
    expect(MatrixRequestSchema.parse({ origins: [{ latitude: 9, longitude: 38 }], destinations: [{ latitude: 9, longitude: 38 }], profile: "truck" }).profile).toBe("truck");
  });

  it("anchors aggregate expiry and first observation to observed times", () => {
    expect(AGGREGATE_SCRIPT).toContain("observedAt < tonumber(currentFirst)");
    expect(AGGREGATE_SCRIPT).toContain("newestObserved + retentionMs");
    expect(AGGREGATE_SCRIPT).not.toContain("bucketStart + retentionMs");
    expect(config.telemetry.retentionSeconds).toBeGreaterThanOrEqual(
      config.telemetry.bucketSeconds + config.telemetry.maxSampleAgeSeconds,
    );
  });
});
