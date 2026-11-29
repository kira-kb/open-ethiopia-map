import { createHash } from "node:crypto";
import Redis from "ioredis";
import { config } from "../config";
import { Logger, IMetricsRegistry } from "../../domain/interfaces";
import { CreateRouteSessionUseCase, CloseRouteSessionUseCase } from "../../application/use-cases";
import { ConfidenceWorker } from "./confidence.worker";
import {
  DeliveryCompleted,
  DeliveryAddressCorrected,
  DeliveryFailedLocation,
  DeliveryDriverRequestedHelp,
} from "../../domain/events";
import {
  RedisConnectionState,
  redisClientOptions,
  redisReconnectDelayMs,
} from "../cache/redis-client-options";
import { normalizeProfile } from "../../domain/value-objects";

const STREAM_KEY = "delivery:lifecycle:stream";
const PUBSUB_CHANNEL = "delivery:lifecycle";
const CONSUMER_GROUP = "map-service";
const DLQ_KEY = "delivery:lifecycle:dlq";
const ATTEMPTS_KEY_PREFIX = "delivery:lifecycle:attempts:";

export type DeliveryLifecycleEventType =
  | "DELIVERY_CREATED"
  | "DELIVERY_COMPLETED"
  | "DELIVERY_CANCELLED"
  | "ADDRESS_CORRECTED"
  | "DELIVERY_FAILED_LOCATION"
  | "DRIVER_HELP_REQUESTED";

export interface DeliveryLifecycleEventPayload {
  type: DeliveryLifecycleEventType;
  eventId?: string;
  deliveryId: string;
  tenantId?: string;
  routeSessionId?: string | null;
  pickups?: Array<{ lat: number; lng: number; order?: number }>;
  destination?: { lat: number; lng: number };
  dropLat?: number;
  dropLng?: number;
  placeId?: string;
  locationId?: string;
  userId?: string;
  vehicleType?: string;
  driverId?: string;
  reason?: string;
  firstAttempt?: boolean;
  timestamp?: string | number;
}

interface RedisLike {
  status?: string;
  connect(): Promise<unknown>;
  disconnect(): void;
  on(event: string, listener: (...args: any[]) => void): void;
  subscribe(channel: string, callback?: (err: Error | null, count?: number) => void): Promise<unknown>;
  xgroup(...args: any[]): Promise<any>;
  xreadgroup(...args: any[]): Promise<any>;
  xack(key: string, group: string, ...ids: string[]): Promise<number>;
  xadd(key: string, ...args: any[]): Promise<string>;
  xpending(...args: any[]): Promise<any>;
  xclaim(...args: any[]): Promise<any>;
  xautoclaim?(...args: any[]): Promise<any>;
  xlen(key: string): Promise<number>;
  xrange(key: string, start: string, end: string, ...args: any[]): Promise<Array<[string, string[]]>>;
  xdel(key: string, ...ids: string[]): Promise<number>;
  xinfo(...args: any[]): Promise<any>;
  hincrby(key: string, field: string, increment: number): Promise<number>;
  hset(key: string, field: string, value: string): Promise<number>;
  hget(key: string, field: string): Promise<string | null>;
  del(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<number>;
}

export interface EventRetentionSettings {
  sweepIntervalMs: number;
  batchSize: number;
  streamMaxAgeSeconds: number;
  streamMaxEntries: number;
  dlqMaxAgeSeconds: number;
  dlqMaxEntries: number;
}

export interface EventRetentionStats {
  streamDeleted: number;
  dlqDeleted: number;
  streamRemaining: number;
  dlqRemaining: number;
  pendingPreserved: number;
}

function makeCoordHash(lat: number, lng: number): string {
  return `${lat.toFixed(4)}:${lng.toFixed(4)}`;
}

function isFiniteCoordinate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function parseTimestamp(payload: DeliveryLifecycleEventPayload): Date {
  if (payload.timestamp == null) return new Date();
  const millis =
    typeof payload.timestamp === "number"
      ? payload.timestamp
      : Date.parse(payload.timestamp);
  if (!Number.isFinite(millis)) {
    throw new DeliveryEventValidationError(
      "INVALID_TIMESTAMP",
      "Delivery lifecycle event has an invalid timestamp",
    );
  }
  return new Date(millis);
}

function streamIdParts(id: string): [number, number] {
  const [ms, sequence] = String(id).split("-");
  const millis = Number(ms);
  const seq = Number(sequence ?? "0");
  return [
    Number.isFinite(millis) ? millis : 0,
    Number.isFinite(seq) ? seq : 0,
  ];
}

function compareStreamIds(a: string, b: string): number {
  const [aMs, aSeq] = streamIdParts(a);
  const [bMs, bSeq] = streamIdParts(b);
  return aMs - bMs || aSeq - bSeq;
}

function minStreamId(a: string, b: string): string {
  return compareStreamIds(a, b) <= 0 ? a : b;
}

function ageCutoffId(maxAgeSeconds: number): string {
  return `${Math.max(0, Date.now() - maxAgeSeconds * 1000)}-0`;
}

function parseGroupInfo(groups: unknown): Map<string, string | undefined> {
  const result = new Map<string, string | undefined>();
  if (!Array.isArray(groups)) return result;
  for (const group of groups) {
    if (!Array.isArray(group)) continue;
    const fields: Record<string, string> = {};
    for (let i = 0; i + 1 < group.length; i += 2) {
      fields[String(group[i])] = String(group[i + 1]);
    }
    if (fields.name) result.set(fields.name, fields["last-delivered-id"]);
  }
  return result;
}

interface DeliveryEventMeta {
  eventId?: string;
  tenantId?: string;
  deliveryId?: string;
  type?: string;
}

class DeliveryEventValidationError extends Error {
  constructor(
    readonly reason: string,
    message: string,
  ) {
    super(message);
  }
}

function readEventMeta(raw: string, fields: Record<string, string> = {}): DeliveryEventMeta {
  let parsed: Partial<DeliveryLifecycleEventPayload> = {};
  try {
    const value = JSON.parse(raw) as unknown;
    if (value && typeof value === "object") {
      parsed = value as Partial<DeliveryLifecycleEventPayload>;
    }
  } catch {
    // Malformed payloads are dead-lettered with field-level metadata only.
  }

  return {
    eventId: fields.eventId || parsed.eventId,
    tenantId: fields.tenantId || parsed.tenantId,
    deliveryId: fields.deliveryId || parsed.deliveryId,
    type: fields.type || parsed.type,
  };
}

function stablePubSubEventId(raw: string, meta: DeliveryEventMeta): string {
  if (meta.eventId) return meta.eventId;
  const basis = [meta.type, meta.tenantId, meta.deliveryId, raw].join("|");
  return `pubsub:${createHash("sha256").update(basis).digest("hex")}`;
}

function fallbackConfidenceEventId(
  type: "DELIVERY_COMPLETED" | "ADDRESS_CORRECTED" | "DELIVERY_FAILED_LOCATION" | "DRIVER_HELP_REQUESTED",
  data: DeliveryLifecycleEventPayload,
  coordHash: string,
  occurredAt: Date,
): string {
  const basis = JSON.stringify({
    type,
    tenantId: data.tenantId || "default",
    deliveryId: data.deliveryId,
    coordHash,
    occurredAt: occurredAt.toISOString(),
    placeId: data.placeId ?? null,
    locationId: data.locationId ?? null,
    userId: data.userId ?? null,
    reason: data.reason ?? null,
    firstAttempt: data.firstAttempt ?? null,
  });
  return `fallback:${createHash("sha256").update(basis).digest("hex")}`;
}

function redisFields(fields: Record<string, string>): string[] {
  return Object.entries(fields).reduce<string[]>(
    (args, [key, value]) => [...args, key, value],
    [],
  );
}

export class RedisEventBridge {
  // The stream consumer and the Pub/Sub listener must use separate connections:
  // ioredis forbids stream commands on a subscribed connection.
  private subscriber: RedisLike | null = null;
  private pubSubClient: RedisLike | null = null;
  private isRunning = false;
  private consuming = false;
  private recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  private connectionState: RedisConnectionState = "disconnected";
  private recoveryAttempts = 0;
  private lastRetentionSweepAt = 0;

  constructor(
    private readonly createRouteSessionUseCase: CreateRouteSessionUseCase,
    private readonly closeRouteSessionUseCase: CloseRouteSessionUseCase,
    private readonly confidenceWorker: ConfidenceWorker,
    private readonly logger: Logger,
    private readonly metrics?: IMetricsRegistry,
    private readonly redisFactory: () => RedisLike = () =>
      new Redis(config.redis.url, {
        ...redisClientOptions(),
        maxRetriesPerRequest: 0,
        enableOfflineQueue: false,
      }) as unknown as RedisLike,
  ) {}

  start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    this.connectionState = "connecting";

    try {
      const client = this.redisFactory();
      this.subscriber = client;

      client.on("error", (err: Error) => {
        this.logger.warn("RedisEventBridge Redis error", {
          error: err.message,
          state: this.connectionState,
        });
        this.metrics?.incrementCounter("map_event_stream_errors", { stream: STREAM_KEY });
        if (this.connectionState === "connected") {
          this.scheduleRecovery(client);
        }
      });
      client.on("end", () => {
        this.consuming = false;
        this.logger.warn("RedisEventBridge connection lost; recovery will retry", {
          state: this.connectionState,
        });
        if (this.connectionState === "connected" || this.connectionState === "connecting") {
          this.scheduleRecovery(client);
        }
      });
      client.on("message", (channel: string, message: string) => {
        if (channel !== PUBSUB_CHANNEL) return;
        void this.ingestPubSubMessage(client, message);
      });

      client.connect()
        .then(() => this.afterConnect(client))
        .catch((err) => {
          this.logger.warn("RedisEventBridge initial connection failed", {
            error: (err as Error).message,
          });
          this.scheduleRecovery(client);
        });
    } catch (err) {
      this.logger.warn("Failed to initialize RedisEventBridge", {
        error: (err as Error).message,
      });
      this.connectionState = "unavailable";
    }
  }

  stop(): void {
    this.isRunning = false;
    if (this.recoveryTimer) {
      clearTimeout(this.recoveryTimer);
      this.recoveryTimer = null;
    }
    this.stopPubSub();
    if (this.subscriber) {
      this.subscriber.disconnect();
      this.subscriber = null;
    }
    this.consuming = false;
    this.connectionState = "disconnected";
    this.recoveryAttempts = 0;
  }

  getState(): RedisConnectionState {
    return this.connectionState;
  }

  private async recover(client: RedisLike): Promise<void> {
    if (!this.isRunning || this.subscriber !== client) return;
    try {
      if (this.clientClosed(client)) {
        this.connectionState = "connecting";
        await client.connect();
      }
      this.stopPubSub();
      await this.afterConnect(client);
      this.recoveryAttempts = 0;
      this.connectionState = "connected";
      this.logger.info("RedisEventBridge recovered", { state: this.connectionState });
    } catch (err) {
      this.logger.warn("RedisEventBridge recovery failed", {
        error: (err as Error).message,
        attempt: this.recoveryAttempts,
      });
      this.scheduleRecovery(client);
    }
  }

  private clientClosed(client: RedisLike): boolean {
    const status = client.status;
    return status == null || status === "end" || status === "close" || status === "wait";
  }

  private async afterConnect(client: RedisLike): Promise<void> {
    if (!this.isRunning || this.subscriber !== client) return;
    try {
      await this.ensureConsumerGroup(client);
      await this.startPubSub(client);
      this.connectionState = "connected";
      this.logger.info("RedisEventBridge attached to delivery lifecycle stream and channel");
      void this.consumeLoop(client);
    } catch (err) {
      this.stopPubSub();
      this.logger.warn("RedisEventBridge setup failed", { error: (err as Error).message });
      this.scheduleRecovery(client);
    }
  }

  private async startPubSub(commandClient: RedisLike): Promise<void> {
    if (this.pubSubClient || !this.isRunning) return;
    const pubSub = this.redisFactory();
    this.pubSubClient = pubSub;

    pubSub.on("error", (err: Error) => {
      this.logger.warn("RedisEventBridge Pub/Sub error", {
        error: err.message,
        state: this.connectionState,
      });
      this.metrics?.incrementCounter("map_event_stream_errors", { stream: PUBSUB_CHANNEL });
      this.stopPubSub();
      this.scheduleRecovery(commandClient);
    });
    pubSub.on("end", () => {
      this.stopPubSub();
      if (this.isRunning) this.scheduleRecovery(commandClient);
    });
    pubSub.on("message", (channel: string, message: string) => {
      if (channel !== PUBSUB_CHANNEL || !this.isRunning) return;
      void this.ingestPubSubMessage(commandClient, message);
    });

    try {
      await pubSub.connect();
      await pubSub.subscribe(PUBSUB_CHANNEL);
    } catch (err) {
      this.stopPubSub();
      throw err;
    }
  }

  private stopPubSub(): void {
    const pubSub = this.pubSubClient;
    this.pubSubClient = null;
    if (!pubSub) return;
    try {
      pubSub.disconnect();
    } catch {
      // Best-effort cleanup; recovery recreates the connection.
    }
  }

  private async ensureConsumerGroup(client: RedisLike): Promise<void> {
    try {
      await client.xgroup("CREATE", STREAM_KEY, CONSUMER_GROUP, "0", "MKSTREAM");
    } catch (err) {
      if (!(err as Error).message.includes("BUSYGROUP")) throw err;
    }
  }

  private scheduleRecovery(client: RedisLike): void {
    if (
      !this.isRunning ||
      this.subscriber !== client ||
      this.recoveryTimer ||
      this.connectionState === "unavailable"
    ) {
      return;
    }

    if (this.recoveryAttempts >= config.redis.maxReconnectAttempts) {
      this.connectionState = "unavailable";
      this.logger.error("RedisEventBridge reconnect attempts exhausted", {
        attempts: this.recoveryAttempts,
        state: this.connectionState,
      });
      return;
    }

    const attempt = this.recoveryAttempts + 1;
    this.recoveryAttempts = attempt;
    this.connectionState = "reconnecting";
    const delayMs = redisReconnectDelayMs(attempt);
    this.metrics?.incrementCounter("map_event_stream_reconnects", { stream: STREAM_KEY });
    this.logger.warn("Scheduling RedisEventBridge recovery", {
      attempt,
      delayMs,
      state: this.connectionState,
    });
    this.recoveryTimer = setTimeout(() => {
      this.recoveryTimer = null;
      void this.recover(client);
    }, delayMs);
    this.recoveryTimer.unref?.();
  }

  private async consumeLoop(client: RedisLike): Promise<void> {
    if (this.consuming) return;
    this.consuming = true;

    try {
      while (this.isRunning && this.subscriber === client) {
        try {
          await this.reclaimPending(client);
          try {
            await this.runRetentionIfDue(client);
          } catch (err) {
            // Retention is maintenance; a failed sweep must not stop delivery processing.
            this.logger.warn("RedisEventBridge retention sweep failed", {
              error: (err as Error).message,
            });
            this.metrics?.incrementCounter("map_event_retention_errors", { stream: STREAM_KEY });
          }
          const response = await client.xreadgroup(
            "GROUP", CONSUMER_GROUP, config.confidence.consumerName,
            "COUNT", config.confidence.streamBatchSize,
            "BLOCK", config.confidence.streamBlockMs,
            "STREAMS", STREAM_KEY, ">",
          );
          if (!response) continue;
          for (const [, entries] of response as Array<[string, Array<[string, string[]]>]>) {
            for (const [id, fields] of entries) {
              await this.processStreamEntry(client, id, this.fieldsToObject(fields));
            }
          }
        } catch (err) {
          this.logger.warn("RedisEventBridge consume cycle failed", {
            error: (err as Error).message,
          });
          break;
        }
      }
    } finally {
      this.consuming = false;
      if (this.isRunning && this.subscriber === client) this.scheduleRecovery(client);
    }
  }

  private fieldsToObject(fields: string[]): Record<string, string> {
    const result: Record<string, string> = {};
    for (let i = 0; i + 1 < fields.length; i += 2) result[fields[i]] = fields[i + 1];
    return result;
  }

  async reclaimPending(client: RedisLike): Promise<void> {
    const pending = await client.xpending(STREAM_KEY, CONSUMER_GROUP);
    const pendingCount = Number(pending?.[0] ?? 0);
    this.metrics?.setGauge("map_delivery_event_pending", pendingCount, { stream: STREAM_KEY });

    const oldestPendingId = String(pending?.[1] ?? "0-0").split("-")[0];
    const oldestPendingMs = Number(oldestPendingId);
    this.metrics?.setGauge(
      "map_delivery_event_oldest_pending_age_ms",
      Number.isFinite(oldestPendingMs) && oldestPendingMs > 0
        ? Math.max(0, Date.now() - oldestPendingMs)
        : 0,
      { stream: STREAM_KEY },
    );

    if (pendingCount === 0) return;

    let entries: Array<[string, string[]]> = [];
    if (client.xautoclaim) {
      const claimed = await client.xautoclaim(
        STREAM_KEY, CONSUMER_GROUP, config.confidence.consumerName,
        config.confidence.streamMaxIdleMs, "0-0",
        "COUNT", config.confidence.streamBatchSize,
      );
      entries = (claimed?.[1] ?? []) as Array<[string, string[]]>;
    } else {
      const pendingEntries = await client.xpending(
        STREAM_KEY, CONSUMER_GROUP, "-", "+", config.confidence.streamBatchSize,
      );
      const ids = (pendingEntries as any[]).map((entry) => entry[0]).filter(Boolean);
      if (ids.length) {
        entries = (await client.xclaim(
          STREAM_KEY, CONSUMER_GROUP, config.confidence.consumerName,
          config.confidence.streamMaxIdleMs, ...ids,
        )) as Array<[string, string[]]>;
      }
    }

    for (const [id, fields] of entries) {
      await this.processStreamEntry(client, id, this.fieldsToObject(fields));
    }
  }

  async processStreamEntry(client: RedisLike, id: string, fields: Record<string, string>): Promise<void> {
    const attemptsKey = `${ATTEMPTS_KEY_PREFIX}${id}`;
    const attempts = await client.hincrby(attemptsKey, "count", 1);
    await client.expire(attemptsKey, 86400);

    const raw = fields.data || JSON.stringify(fields);
    const meta = readEventMeta(raw, fields);

    let payload: DeliveryLifecycleEventPayload;
    try {
      payload = JSON.parse(raw) as DeliveryLifecycleEventPayload;
      this.assertFresh(payload);
    } catch (err) {
      const reason =
        err instanceof DeliveryEventValidationError ? err.reason : "INVALID_PAYLOAD";
      await this.moveToDeadLetter(
        client, id, raw, reason, attempts, (err as Error).message, meta,
      );
      await client.xack(STREAM_KEY, CONSUMER_GROUP, id);
      await this.clearAttempts(client, attemptsKey);
      this.metrics?.incrementCounter("map_delivery_events_dead_lettered", { reason });
      return;
    }

    if (attempts > config.confidence.streamMaxAttempts) {
      const lastError =
        (await client.hget(attemptsKey, "lastError")) || "MAX_ATTEMPTS_EXCEEDED";
      await this.moveToDeadLetter(
        client, id, raw, "MAX_ATTEMPTS_EXCEEDED", attempts, lastError, meta,
      );
      await client.xack(STREAM_KEY, CONSUMER_GROUP, id);
      await this.clearAttempts(client, attemptsKey);
      this.metrics?.incrementCounter("map_delivery_events_dead_lettered", {
        reason: "MAX_ATTEMPTS_EXCEEDED",
      });
      return;
    }

    const processingStartedAt = Date.now();
    let handled = false;
    try {
      await this.handleEvent(payload);
      handled = true;
      this.metrics?.observeHistogram(
        "map_delivery_event_processing_ms", Date.now() - processingStartedAt,
        { type: payload.type },
      );
      await client.xack(STREAM_KEY, CONSUMER_GROUP, id);
      await this.clearAttempts(client, attemptsKey);
      this.metrics?.incrementCounter("map_delivery_events_processed", { type: payload.type });
    } catch (err) {
      await client.hset(attemptsKey, "lastError", (err as Error).message);
      this.logger.error("Delivery lifecycle event failed; message remains pending", {
        streamId: id,
        eventId: meta.eventId || "",
        tenantId: meta.tenantId || "default",
        type: payload.type,
        attempts,
        error: (err as Error).message,
      });
      this.metrics?.incrementCounter(
        handled
          ? "map_delivery_events_ack_failed"
          : "map_delivery_events_failed",
        { type: payload.type },
      );
    }
  }

  private async clearAttempts(client: RedisLike, attemptsKey: string): Promise<void> {
    try {
      await client.del(attemptsKey);
    } catch (err) {
      this.logger.warn("Failed to clear delivery event attempt counter", {
        attemptsKey,
        error: (err as Error).message,
      });
    }
  }

  private async moveToDeadLetter(
    client: RedisLike,
    id: string,
    raw: string,
    reason: string,
    attempts: number,
    error: string,
    meta: DeliveryEventMeta,
  ): Promise<void> {
    await client.xadd(
      DLQ_KEY, "*",
      ...redisFields({
        streamId: id,
        eventId: meta.eventId || "",
        tenantId: meta.tenantId || "default",
        deliveryId: meta.deliveryId || "",
        type: meta.type || "UNKNOWN",
        reason,
        attempts: String(attempts),
        error,
        deadLetteredAt: new Date().toISOString(),
        data: raw,
      }),
    );
    this.logger.error("Delivery lifecycle event moved to dead-letter stream", {
      streamId: id,
      eventId: meta.eventId || "",
      tenantId: meta.tenantId || "default",
      deliveryId: meta.deliveryId || "",
      type: meta.type || "UNKNOWN",
      reason,
      attempts,
      error,
    });
  }

  private async ingestPubSubMessage(client: RedisLike, message: string): Promise<void> {
    const meta = readEventMeta(message);
    const eventId = stablePubSubEventId(message, meta);
    try {
      await client.xadd(
        STREAM_KEY, "*",
        ...redisFields({
          data: message,
          source: PUBSUB_CHANNEL,
          eventId,
          tenantId: meta.tenantId || "default",
          type: meta.type || "UNKNOWN",
          deliveryId: meta.deliveryId || "",
        }),
      );
      this.metrics?.incrementCounter("map_delivery_events_enqueued", { source: PUBSUB_CHANNEL });
    } catch (err) {
      this.logger.error("Failed to enqueue delivery lifecycle pub/sub message", {
        eventId,
        error: (err as Error).message,
      });
      this.metrics?.incrementCounter("map_delivery_event_enqueue_errors", {
        source: PUBSUB_CHANNEL,
      });
    }
  }

  private assertFresh(payload: DeliveryLifecycleEventPayload): void {
    if (!payload || typeof payload.type !== "string" || typeof payload.deliveryId !== "string") {
      throw new DeliveryEventValidationError(
        "MISSING_REQUIRED_FIELDS",
        "Delivery lifecycle event is missing type or deliveryId",
      );
    }
    const occurredAt = parseTimestamp(payload).getTime();
    const now = Date.now();
    if (occurredAt > now + config.confidence.maxFutureSkewSeconds * 1000) {
      throw new DeliveryEventValidationError(
        "FUTURE_EVENT",
        "Delivery lifecycle event timestamp is in the future",
      );
    }
    if (now - occurredAt > config.confidence.maxEventAgeSeconds * 1000) {
      throw new DeliveryEventValidationError(
        "STALE_EVENT",
        "Delivery lifecycle event timestamp is too old",
      );
    }
  }

  private async runRetentionIfDue(client: RedisLike): Promise<void> {
    const now = Date.now();
    if (now - this.lastRetentionSweepAt < config.eventRetention.sweepIntervalMs) return;
    this.lastRetentionSweepAt = now;

    const stats = await this.enforceRetention(client);
    if (stats.streamDeleted > 0 || stats.dlqDeleted > 0) {
      this.logger.info("Delivery lifecycle retention sweep", {
        streamDeleted: stats.streamDeleted,
        dlqDeleted: stats.dlqDeleted,
        streamRemaining: stats.streamRemaining,
        dlqRemaining: stats.dlqRemaining,
        pendingPreserved: stats.pendingPreserved,
      });
    } else {
      this.logger.debug("Delivery lifecycle retention sweep found nothing to trim", {
        streamRemaining: stats.streamRemaining,
        dlqRemaining: stats.dlqRemaining,
        pendingPreserved: stats.pendingPreserved,
      });
    }
  }

  async enforceRetention(
    client: RedisLike,
    settings: EventRetentionSettings = config.eventRetention,
  ): Promise<EventRetentionStats> {
    const batchSize = Math.max(1, settings.batchSize);
    const stats: EventRetentionStats = {
      streamDeleted: 0,
      dlqDeleted: 0,
      streamRemaining: 0,
      dlqRemaining: 0,
      pendingPreserved: 0,
    };

    const streamGroups = await this.groups(client, STREAM_KEY);
    const lastDelivered = streamGroups.get(CONSUMER_GROUP);
    stats.streamRemaining = Number((await client.xlen(STREAM_KEY)) ?? 0);
    if (lastDelivered) {
      const pending = await this.pendingIds(client, STREAM_KEY, [CONSUMER_GROUP], batchSize);
      stats.pendingPreserved += pending.size;

      const ageEnd = minStreamId(lastDelivered, ageCutoffId(settings.streamMaxAgeSeconds));
      stats.streamDeleted += await this.deleteEligible(
        client, STREAM_KEY, pending, ageEnd, batchSize - stats.streamDeleted,
      );

      const afterAgeLength = Number((await client.xlen(STREAM_KEY)) ?? 0);
      if (afterAgeLength > settings.streamMaxEntries && stats.streamDeleted < batchSize) {
        stats.streamDeleted += await this.deleteEligible(
          client,
          STREAM_KEY,
          pending,
          lastDelivered,
          batchSize - stats.streamDeleted,
          afterAgeLength - settings.streamMaxEntries,
        );
      }
    }
    stats.streamRemaining = Number((await client.xlen(STREAM_KEY)) ?? 0);
    this.metrics?.setGauge("map_event_stream_entries", stats.streamRemaining, { stream: STREAM_KEY });
    if (stats.streamDeleted > 0) {
      this.metrics?.incrementCounter(
        "map_event_stream_entries_trimmed", { stream: STREAM_KEY }, stats.streamDeleted,
      );
    }

    const dlqGroups = await this.groups(client, DLQ_KEY);
    const dlqPending = await this.pendingIds(client, DLQ_KEY, [...dlqGroups.keys()], batchSize);
    stats.pendingPreserved += dlqPending.size;

    stats.dlqDeleted += await this.deleteEligible(
      client, DLQ_KEY, dlqPending, ageCutoffId(settings.dlqMaxAgeSeconds), batchSize - stats.dlqDeleted,
    );
    const dlqAfterAgeLength = Number((await client.xlen(DLQ_KEY)) ?? 0);
    if (dlqAfterAgeLength > settings.dlqMaxEntries && stats.dlqDeleted < batchSize) {
      stats.dlqDeleted += await this.deleteEligible(
        client,
        DLQ_KEY,
        dlqPending,
        "+",
        batchSize - stats.dlqDeleted,
        dlqAfterAgeLength - settings.dlqMaxEntries,
      );
    }
    stats.dlqRemaining = Number((await client.xlen(DLQ_KEY)) ?? 0);
    this.metrics?.setGauge("map_event_dlq_entries", stats.dlqRemaining, { stream: DLQ_KEY });
    this.metrics?.setGauge("map_event_stream_pending_preserved", stats.pendingPreserved, { stream: STREAM_KEY });
    if (stats.dlqDeleted > 0) {
      this.metrics?.incrementCounter(
        "map_event_dlq_entries_trimmed", { stream: DLQ_KEY }, stats.dlqDeleted,
      );
    }

    this.metrics?.incrementCounter("map_event_retention_sweeps", { stream: STREAM_KEY });
    return stats;
  }

  private async groups(client: RedisLike, key: string): Promise<Map<string, string | undefined>> {
    try {
      return parseGroupInfo(await client.xinfo("GROUPS", key));
    } catch (err) {
      const message = (err as Error).message;
      if (
        message.includes("NOKEY") ||
        message.includes("NOGROUP") ||
        message.toLowerCase().includes("no such key")
      ) {
        return new Map();
      }
      throw err;
    }
  }

  private async pendingIds(
    client: RedisLike,
    key: string,
    groups: string[],
    batchSize: number,
  ): Promise<Set<string>> {
    const pending = new Set<string>();
    for (const group of groups) {
      let cursor = "-";
      while (true) {
        const entries = (await client.xpending(key, group, cursor, "+", batchSize)) as any[];
        if (!Array.isArray(entries) || entries.length === 0) break;
        for (const entry of entries) {
          const id = Array.isArray(entry) ? String(entry[0]) : String(entry?.id ?? "");
          if (id) pending.add(id);
        }
        const lastId = String(Array.isArray(entries[entries.length - 1])
          ? entries[entries.length - 1][0]
          : entries[entries.length - 1]?.id ?? "");
        if (!lastId) break;
        const next = `(${lastId}`;
        if (next === cursor || entries.length < batchSize) break;
        cursor = next;
      }
    }
    return pending;
  }

  private async deleteEligible(
    client: RedisLike,
    key: string,
    pending: Set<string>,
    endId: string,
    batchSize: number,
    maxDeletions: number = batchSize,
  ): Promise<number> {
    let deleted = 0;
    let cursor = "-";
    const budget = Math.max(0, Math.min(batchSize, maxDeletions));

    while (deleted < budget) {
      const limit = Math.min(budget - deleted, 100);
      const entries = await client.xrange(key, cursor, endId, "COUNT", limit);
      if (!Array.isArray(entries) || entries.length === 0) break;

      const eligible = entries
        .map(([id]) => String(id))
        .filter((id) => !pending.has(id));
      if (eligible.length > 0) {
        const removed = Number(await client.xdel(key, ...eligible));
        if (Number.isFinite(removed)) deleted += removed;
      }

      const lastId = String(entries[entries.length - 1][0]);
      const next = `(${lastId}`;
      if (next === cursor) break;
      cursor = next;
      if (entries.length < limit) break;
    }

    return deleted;
  }

  async handleEvent(data: DeliveryLifecycleEventPayload): Promise<void> {
    this.logger.info("Processing delivery lifecycle event", {
      type: data.type,
      deliveryId: data.deliveryId,
    });

    const occurredAt = parseTimestamp(data);
    const tenantId = data.tenantId || "default";

    switch (data.type) {
      case "DELIVERY_CREATED": {
        if (data.destination && data.pickups && data.pickups.length > 0) {
          const ordered = [...data.pickups].sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
          const origin = ordered[0];
          const stops = ordered.slice(1);
          await this.createRouteSessionUseCase.execute({
            tenantId,
            deliveryId: data.deliveryId,
            origin: { lat: origin.lat, lng: origin.lng },
            destination: { lat: data.destination.lat, lng: data.destination.lng },
            stops: stops.length > 0 ? stops.map((s) => ({ lat: s.lat, lng: s.lng })) : undefined,
            profile: normalizeProfile(data.vehicleType || "") ?? "driving",
          });
        }
        break;
      }

      case "DELIVERY_COMPLETED": {
        await this.closeRouteSessionIfPresent(data, "completed");
        await this.applyConfidenceEvent("DELIVERY_COMPLETED", data, tenantId, occurredAt);
        break;
      }

      case "DELIVERY_CANCELLED": {
        await this.closeRouteSessionIfPresent(data, "cancelled");
        break;
      }

      case "ADDRESS_CORRECTED": {
        await this.applyConfidenceEvent("ADDRESS_CORRECTED", data, tenantId, occurredAt);
        break;
      }

      case "DELIVERY_FAILED_LOCATION": {
        await this.applyConfidenceEvent("DELIVERY_FAILED_LOCATION", data, tenantId, occurredAt);
        break;
      }

      case "DRIVER_HELP_REQUESTED": {
        await this.applyConfidenceEvent("DRIVER_HELP_REQUESTED", data, tenantId, occurredAt);
        break;
      }
    }
  }

  private async closeRouteSessionIfPresent(
    data: DeliveryLifecycleEventPayload,
    reason: "completed" | "cancelled",
  ): Promise<void> {
    if (!data.routeSessionId) return;
    await this.closeRouteSessionUseCase.execute({
      tenantId: data.tenantId || "default",
      sessionId: data.routeSessionId,
      reason,
    });
  }

  private async applyConfidenceEvent(
    type: "DELIVERY_COMPLETED" | "ADDRESS_CORRECTED" | "DELIVERY_FAILED_LOCATION" | "DRIVER_HELP_REQUESTED",
    data: DeliveryLifecycleEventPayload,
    tenantId: string,
    occurredAt: Date,
  ): Promise<void> {
    if (!isFiniteCoordinate(data.dropLat) || !isFiniteCoordinate(data.dropLng)) return;
    const coordHash = makeCoordHash(data.dropLat, data.dropLng);
    const eventId = data.eventId || fallbackConfidenceEventId(type, data, coordHash, occurredAt);
    const locationId = data.locationId;
    const placeId = data.placeId;

    switch (type) {
      case "DELIVERY_COMPLETED":
        await this.confidenceWorker.handleDeliveryCompleted(
          new DeliveryCompleted(
            placeId, coordHash, data.deliveryId, data.userId, locationId,
            data.firstAttempt, occurredAt, tenantId, eventId, occurredAt,
          ),
        );
        break;
      case "ADDRESS_CORRECTED":
        await this.confidenceWorker.handleAddressCorrected(
          new DeliveryAddressCorrected(
            placeId, coordHash, data.deliveryId, data.reason || "CORRECTED",
            locationId, occurredAt, tenantId, eventId, occurredAt,
          ),
        );
        break;
      case "DELIVERY_FAILED_LOCATION":
        await this.confidenceWorker.handleDeliveryFailedLocation(
          new DeliveryFailedLocation(
            placeId, coordHash, data.deliveryId, data.reason || "LOCATION_ERROR",
            locationId, occurredAt, tenantId, eventId, occurredAt,
          ),
        );
        break;
      case "DRIVER_HELP_REQUESTED":
        await this.confidenceWorker.handleDriverRequestedHelp(
          new DeliveryDriverRequestedHelp(
            placeId, coordHash, data.deliveryId, data.reason || "DRIVER_HELP_REQUESTED",
            locationId, occurredAt, tenantId, eventId, occurredAt,
          ),
        );
        break;
    }
  }
}
