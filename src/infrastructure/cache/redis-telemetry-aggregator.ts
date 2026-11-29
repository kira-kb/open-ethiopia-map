import { Logger } from "../../domain/interfaces";
import {
  ITelemetryAggregator,
  TelemetryAggregate,
  TelemetryAggregationInput,
} from "../../domain/interfaces/telemetry.interface";
import { TelemetryError } from "../../domain/errors/telemetry.errors";
import { RedisCache } from "./redis.cache";

export const AGGREGATE_SCRIPT = `
local key = KEYS[1]
local speed = tonumber(ARGV[1])
local observedAt = tonumber(ARGV[2])
local bucketStart = tonumber(ARGV[3])
local retentionMs = tonumber(ARGV[4])
local tenantId = ARGV[5]
local profile = ARGV[6]
local bearing = ARGV[7]

redis.call('HSETNX', key, 'tenantId', tenantId)
redis.call('HSETNX', key, 'profile', profile)
redis.call('HSETNX', key, 'bucketStartMs', bucketStart)
redis.call('HINCRBY', key, 'observationCount', 1)
redis.call('HINCRBYFLOAT', key, 'speedSumKmh', speed)

local currentFirst = redis.call('HGET', key, 'firstObservedAtMs')
if not currentFirst or observedAt < tonumber(currentFirst) then
  redis.call('HSET', key, 'firstObservedAtMs', observedAt)
end

local currentMin = redis.call('HGET', key, 'minSpeedKmh')
if not currentMin or speed < tonumber(currentMin) then
  redis.call('HSET', key, 'minSpeedKmh', speed)
end

local currentMax = redis.call('HGET', key, 'maxSpeedKmh')
if not currentMax or speed > tonumber(currentMax) then
  redis.call('HSET', key, 'maxSpeedKmh', speed)
end

local currentLast = redis.call('HGET', key, 'lastObservedAtMs')
if not currentLast or observedAt > tonumber(currentLast) then
  redis.call('HSET', key, 'lastObservedAtMs', observedAt)
end

if bearing ~= '' then
  local lastAfterWrite = redis.call('HGET', key, 'lastObservedAtMs')
  if not lastAfterWrite or observedAt >= tonumber(lastAfterWrite) then
    redis.call('HSET', key, 'lastBearingDegrees', bearing)
  end
end

local newestObserved = tonumber(redis.call('HGET', key, 'lastObservedAtMs')) or observedAt
redis.call('PEXPIREAT', key, newestObserved + retentionMs)

return redis.call('HMGET', key,
  'observationCount', 'speedSumKmh', 'minSpeedKmh', 'maxSpeedKmh',
  'firstObservedAtMs', 'lastObservedAtMs', 'lastBearingDegrees', 'bucketStartMs')
`;

export class RedisTelemetryAggregator implements ITelemetryAggregator {
  constructor(
    private readonly cache: RedisCache,
    private readonly retentionSeconds: number,
    private readonly logger?: Logger,
    private readonly prefix: string = "map:",
  ) {}

  async aggregate(input: TelemetryAggregationInput): Promise<TelemetryAggregate> {
    const [aggregate] = await this.aggregateMany([input]);
    return aggregate;
  }

  async aggregateMany(inputs: TelemetryAggregationInput[]): Promise<TelemetryAggregate[]> {
    const client = this.cache.getRawClient();
    if (!client) {
      throw new TelemetryError(
        "TELEMETRY_UNAVAILABLE",
        "Redis is unavailable; telemetry was not recorded",
        503,
      );
    }
    if (!inputs.length) return [];

    const pipeline = client.pipeline();
    for (const input of inputs) {
      pipeline.eval(AGGREGATE_SCRIPT, 1, this.key(input.cellKey), ...this.aggregateArgs(input));
    }
    const results = (await pipeline.exec()) as Array<[Error | null, unknown]> | null;

    return inputs.map((input, index) => {
      const result = results?.[index];
      if (result?.[0]) throw result[0];
      const aggregate = this.parseAggregate(input.cellKey, result?.[1] as Array<string | null>);
      if (!aggregate) {
        throw new TelemetryError(
          "TELEMETRY_UNAVAILABLE",
          "Telemetry aggregate could not be read after write",
          503,
        );
      }
      return aggregate;
    });
  }

  async read(cellKey: string): Promise<TelemetryAggregate | null> {
    const [aggregate] = await this.readMany([cellKey]);
    return aggregate;
  }

  async readMany(cellKeys: string[]): Promise<Array<TelemetryAggregate | null>> {
    const client = this.cache.getRawClient();
    if (!client || !cellKeys.length) return cellKeys.map(() => null);
    try {
      const pipeline = client.pipeline();
      for (const cellKey of cellKeys) pipeline.hgetall(this.key(cellKey));
      const results = (await pipeline.exec()) as Array<[Error | null, Record<string, string>]> | null;
      return cellKeys.map((cellKey, index) => {
        const result = results?.[index];
        if (result?.[0]) throw result[0];
        return this.parseHash(cellKey, result?.[1]);
      });
    } catch (err) {
      this.logger?.warn("Failed to read telemetry aggregates", {
        count: cellKeys.length,
        error: (err as Error).message,
      });
      return cellKeys.map(() => null);
    }
  }

  private aggregateArgs(input: TelemetryAggregationInput): string[] {
    return [
      String(input.speedKmh),
      String(input.observedAtMs),
      String(input.bucketStartMs),
      String(Math.max(1, this.retentionSeconds) * 1000),
      input.tenantId,
      input.profile,
      input.bearing == null ? "" : String(input.bearing),
    ];
  }

  private parseHash(cellKey: string, raw?: Record<string, string> | null): TelemetryAggregate | null {
    if (!raw || !raw.observationCount) return null;
    return this.parseAggregate(cellKey, [
      raw.observationCount,
      raw.speedSumKmh,
      raw.minSpeedKmh,
      raw.maxSpeedKmh,
      raw.firstObservedAtMs,
      raw.lastObservedAtMs,
      raw.lastBearingDegrees || "",
      raw.bucketStartMs,
    ]);
  }

  private key(cellKey: string): string {
    return `${this.prefix}${cellKey}`;
  }

  private parseAggregate(cellKey: string, raw: Array<string | null>): TelemetryAggregate | null {
    const count = Number(raw[0]);
    const speedSum = Number(raw[1]);
    if (!Number.isFinite(count) || count <= 0 || !Number.isFinite(speedSum)) return null;

    const lastBearing = raw[6] == null || raw[6] === "" ? undefined : Number(raw[6]);
    return {
      cellKey,
      bucketStartMs: Number(raw[7] || 0),
      observationCount: count,
      speedSumKmh: speedSum,
      minSpeedKmh: Number(raw[2]),
      maxSpeedKmh: Number(raw[3]),
      firstObservedAtMs: Number(raw[4]),
      lastObservedAtMs: Number(raw[5]),
      lastBearingDegrees: Number.isFinite(lastBearing) ? lastBearing : undefined,
    };
  }
}
