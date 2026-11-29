import { afterEach, describe, expect, it, vi } from "vitest";
import { config } from "../../src/infrastructure/config";
import { RedisCache } from "../../src/infrastructure/cache/redis.cache";
import {
  redisClientOptions,
  redisReconnectDelayMs,
} from "../../src/infrastructure/cache/redis-client-options";
import {
  EventRetentionSettings,
  RedisEventBridge,
} from "../../src/infrastructure/workers/redis-event-bridge";
import { StructuredLogger } from "../../src/infrastructure/logging/structured.logger";
import { IMetricsRegistry } from "../../src/domain/interfaces";

const logger = new StructuredLogger("redis-reliability-test", "error");
const NOW = Date.parse("2026-11-26T12:00:00.000Z");

class FakeCacheClient {
  readonly connectCalls: number[] = [];
  listeners = new Map<string, Array<(...args: any[]) => void>>();
  failConnect = true;
  status = "wait";

  on(event: string, listener: (...args: any[]) => void): void {
    const list = this.listeners.get(event) ?? [];
    list.push(listener);
    this.listeners.set(event, list);
  }

  emit(event: string, ...args: any[]): void {
    for (const listener of this.listeners.get(event) ?? []) listener(...args);
  }

  async connect(): Promise<void> {
    this.connectCalls.push(Date.now());
    if (this.failConnect) {
      this.status = "end";
      throw new Error("redis unavailable");
    }
    this.status = "ready";
    this.emit("ready");
  }

  disconnect(): void {
    this.status = "end";
  }
}

function compareIds(a: string, b: string): number {
  const [aMs, aSeq] = a.split("-").map(Number);
  const [bMs, bSeq] = b.split("-").map(Number);
  return aMs - bMs || aSeq - bSeq;
}

function idInRange(id: string, start: string, end: string): boolean {
  const lower =
    start === "-" ||
    (start.startsWith("(") ? compareIds(id, start.slice(1)) > 0 : compareIds(id, start) >= 0);
  const upper = end === "+" || compareIds(id, end) <= 0;
  return lower && upper;
}

class FakeStreamClient {
  readonly streams = new Map<string, Array<[string, string[]]>>();
  readonly groups = new Map<string, any[]>();
  readonly pending = new Map<string, any[]>();
  readonly deleted: Record<string, string[]> = { stream: [], dlq: [] };
  status = "ready";

  constructor(stream: Array<[string, string[]]>, dlq: Array<[string, string[]]>) {
    this.streams.set("delivery:lifecycle:stream", [...stream]);
    this.streams.set("delivery:lifecycle:dlq", [...dlq]);
  }

  on(): void {}
  async connect(): Promise<void> {}
  disconnect(): void {}
  async subscribe(): Promise<void> {}
  async xgroup(): Promise<void> {}
  async xreadgroup(): Promise<null> { return null; }
  async xack(): Promise<number> { return 0; }
  async xadd(): Promise<string> { return "generated-1"; }
  async xlen(key: string): Promise<number> { return this.streams.get(key)?.length ?? 0; }

  async xrange(key: string, start: string, end: string, _countToken: string, count: number) {
    return (this.streams.get(key) ?? [])
      .filter(([id]) => idInRange(id, start, end))
      .slice(0, count);
  }

  async xdel(key: string, ...ids: string[]): Promise<number> {
    const target = key.endsWith("dlq") ? "dlq" : "stream";
    const existing = this.streams.get(key) ?? [];
    const removed = existing.filter(([id]) => ids.includes(id));
    this.streams.set(key, existing.filter(([id]) => !ids.includes(id)));
    this.deleted[target].push(...removed.map(([id]) => id));
    return removed.length;
  }

  async xinfo(_section: string, key: string): Promise<any> {
    return this.groups.get(key) ?? [];
  }

  async xpending(key: string, group: string, ...args: any[]): Promise<any> {
    const entries = this.pending.get(`${key}:${group}`) ?? [];
    if (args.length === 0) return [entries.length, "0-0", "0-0", []];
    return entries.filter(([id]) => idInRange(String(id), String(args[0]), String(args[1])));
  }

  async xclaim(): Promise<Array<[string, string[]]>> { return []; }
  async xautoclaim(): Promise<any> { return ["0-0", [], []]; }
  async hincrby(): Promise<number> { return 1; }
  async hset(): Promise<number> { return 1; }
  async hget(): Promise<string | null> { return null; }
  async del(): Promise<number> { return 1; }
  async expire(): Promise<number> { return 1; }
}

class RecordingMetrics implements IMetricsRegistry {
  readonly counters = new Map<string, number>();
  readonly gauges = new Map<string, number>();

  incrementCounter(name: string, _labels?: Record<string, string>, value = 1): void {
    this.counters.set(name, (this.counters.get(name) ?? 0) + value);
  }
  observeHistogram(): void {}
  setGauge(name: string, value: number): void { this.gauges.set(name, value); }
  async timing<T>(_name: string, fn: () => Promise<T>): Promise<T> { return fn(); }
}

function createBridge(metrics?: IMetricsRegistry) {
  const worker = {
    handleDeliveryCompleted: vi.fn(async () => {}),
    handleAddressCorrected: vi.fn(async () => {}),
    handleDeliveryFailedLocation: vi.fn(async () => {}),
    handleDriverRequestedHelp: vi.fn(async () => {}),
  };
  return new RedisEventBridge(
    { execute: vi.fn(async () => ({})) } as any,
    { execute: vi.fn(async () => ({})) } as any,
    worker as any,
    logger,
    metrics,
  );
}

const baseSettings: EventRetentionSettings = {
  sweepIntervalMs: 60000,
  batchSize: 100,
  streamMaxAgeSeconds: 60,
  streamMaxEntries: 100,
  dlqMaxAgeSeconds: 60,
  dlqMaxEntries: 100,
};

afterEach(() => {
  vi.useRealTimers();
  vi.setSystemTime(vi.getRealSystemTime());
});

describe("Redis reliability", () => {
  it("uses fail-fast client options with a bounded exponential backoff", () => {
    const options = redisClientOptions();
    expect(options.enableOfflineQueue).toBe(false);
    expect(options.maxRetriesPerRequest).toBe(0);
    expect(options.commandTimeout).toBe(config.redis.commandTimeoutMs);
    expect(options.connectTimeout).toBe(config.redis.connectTimeoutMs);
    expect(options.retryStrategy()).toBeNull();

    expect(redisReconnectDelayMs(1)).toBe(config.redis.reconnectBaseDelayMs);
    expect(redisReconnectDelayMs(2)).toBe(config.redis.reconnectBaseDelayMs * 2);
    expect(redisReconnectDelayMs(99)).toBe(config.redis.reconnectMaxDelayMs);
  });

  it("keeps Pub/Sub subscription off the stream command connection", async () => {
    const commandClient = {
      status: "ready",
      on: vi.fn(),
      connect: vi.fn(async () => {}),
      disconnect: vi.fn(),
      subscribe: vi.fn(async () => {}),
      xgroup: vi.fn(async () => {}),
      xreadgroup: vi.fn(() => new Promise<void>(() => {})),
      xpending: vi.fn(async () => [0, "0-0", "0-0", []]),
      xinfo: vi.fn(async () => []),
      xlen: vi.fn(async () => 0),
    };
    const pubSubClient = {
      status: "ready",
      on: vi.fn(),
      connect: vi.fn(async () => {}),
      disconnect: vi.fn(),
      subscribe: vi.fn(async () => {}),
      xgroup: vi.fn(async () => { throw new Error("subscriber mode"); }),
      xreadgroup: vi.fn(async () => { throw new Error("subscriber mode"); }),
    };
    const clients = [commandClient, pubSubClient];
    const bridge = new RedisEventBridge(
      { execute: vi.fn(async () => ({})) } as any,
      { execute: vi.fn(async () => ({})) } as any,
      {} as any,
      logger,
      undefined,
      () => clients.shift() as any,
    );

    bridge.start();
    await vi.waitFor(() => {
      expect(pubSubClient.subscribe).toHaveBeenCalledWith("delivery:lifecycle");
      expect(bridge.getState()).toBe("connected");
    });

    expect(commandClient.subscribe).not.toHaveBeenCalled();
    expect(pubSubClient.xgroup).not.toHaveBeenCalled();
    expect(pubSubClient.xreadgroup).not.toHaveBeenCalled();
    bridge.stop();
  });

  it("recovers from an initial Redis outage without exposing a raw client early", async () => {
    vi.useFakeTimers();
    const client = new FakeCacheClient();
    const cache = new RedisCache(logger, "map:", () => client as any);

    await expect(cache.connect()).rejects.toThrow("redis unavailable");
    expect(cache.getState()).toBe("reconnecting");
    expect(cache.getRawClient()).toBeNull();

    client.failConnect = false;
    await vi.runAllTimersAsync();

    expect(client.connectCalls).toHaveLength(2);
    expect(cache.getState()).toBe("connected");
    expect(cache.getRawClient()).toBe(client);
  });

  it("marks Redis unavailable after the configured reconnect budget is exhausted", async () => {
    vi.useFakeTimers();
    const client = new FakeCacheClient();
    const cache = new RedisCache(logger, "map:", () => client as any);

    await expect(cache.connect()).rejects.toThrow("redis unavailable");
    await vi.runAllTimersAsync();

    expect(cache.getState()).toBe("unavailable");
    expect(client.connectCalls).toHaveLength(config.redis.maxReconnectAttempts + 1);
    expect(cache.getRawClient()).toBeNull();
  });
});

describe("Delivery stream retention", () => {
  it("preserves pending and never-delivered events while trimming delivered entries", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const oldDelivered = `${NOW - 100000}-0`;
    const oldPending = `${NOW - 90000}-0`;
    const newDelivered = `${NOW - 80000}-0`;
    const neverDelivered = `${NOW + 1000}-0`;
    const client = new FakeStreamClient(
      [
        [oldDelivered, ["data", "old"]],
        [oldPending, ["data", "pending"]],
        [newDelivered, ["data", "new"]],
        [neverDelivered, ["data", "unread"]],
      ],
      [
        [`${NOW - 100000}-0`, ["data", "old-dlq"]],
        [`${NOW - 1000}-0`, ["data", "new-dlq"]],
      ],
    );
    client.groups.set("delivery:lifecycle:stream", [
      ["name", "map-service", "pending", 1, "last-delivered-id", newDelivered],
    ]);
    client.pending.set("delivery:lifecycle:stream:map-service", [[oldPending, "consumer", 1, 1]]);
    const metrics = new RecordingMetrics();

    const stats = await createBridge(metrics).enforceRetention(client as any, baseSettings);

    expect(client.deleted.stream.sort()).toEqual([oldDelivered, newDelivered].sort());
    expect(client.deleted.dlq).toEqual([`${NOW - 100000}-0`]);
    expect(stats.streamRemaining).toBe(2);
    expect(stats.dlqRemaining).toBe(1);
    expect(stats.pendingPreserved).toBe(1);
    expect(metrics.counters.get("map_event_stream_entries_trimmed")).toBe(2);
    expect(metrics.counters.get("map_event_dlq_entries_trimmed")).toBe(1);
    expect(metrics.counters.get("map_event_retention_sweeps")).toBe(1);
  });

  it("enforces the entry cap without deleting pending events", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(NOW);
    const pending = `${NOW - 300000}-0`;
    const delivered = `${NOW - 200000}-0`;
    const newest = `${NOW - 100000}-0`;
    const client = new FakeStreamClient(
      [
        [pending, ["data", "pending"]],
        [delivered, ["data", "delivered"]],
        [newest, ["data", "newest"]],
      ],
      [],
    );
    client.groups.set("delivery:lifecycle:stream", [
      ["name", "map-service", "pending", 1, "last-delivered-id", newest],
    ]);
    client.pending.set("delivery:lifecycle:stream:map-service", [[pending, "consumer", 1, 1]]);

    const stats = await createBridge().enforceRetention(client as any, {
      ...baseSettings,
      streamMaxAgeSeconds: 31_536_000,
      streamMaxEntries: 2,
    });

    expect(client.deleted.stream).toEqual([delivered]);
    expect(stats.streamRemaining).toBe(2);
    expect(stats.pendingPreserved).toBe(1);
  });
});
