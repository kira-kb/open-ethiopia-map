import { IMetricsRegistry, ITelemetryAggregator, Logger } from "../../domain/interfaces";
import { incrementMetric, observeMetric } from "../../infrastructure/metrics/safe-metrics";
import { normalizeTrafficProfile } from "../../domain/value-objects";
import { TelemetryError } from "../../domain/errors/telemetry.errors";
import {
  buildTelemetryBucketKey,
  buildTelemetryCellKey,
  telemetryBucketStart,
} from "../../domain/services/traffic/telemetry-cell";
import { config } from "../../infrastructure/config";
import { DriverTelemetryRequestDto } from "../../presentation/dto/telemetry.dto";

export interface TelemetryIngestResult {
  success: boolean;
  driverId: string;
  processedPings: number;
  averageSpeedKmh: number;
  congestedSegmentsRecorded: number;
}

interface TelemetryIngestLimits {
  cellPrecision: number;
  bucketSeconds: number;
  maxSampleAgeSeconds: number;
  maxFutureSkewSeconds: number;
}

export class IngestTelemetryUseCase {
  constructor(
    private readonly aggregator: ITelemetryAggregator,
    private readonly logger?: Logger,
    private readonly now: () => Date = () => new Date(),
    private readonly limits: TelemetryIngestLimits = config.telemetry,
    private readonly metrics?: IMetricsRegistry,
  ) {}

  async execute(
    dto: DriverTelemetryRequestDto,
    tenantId: string = "default",
  ): Promise<TelemetryIngestResult> {
    const { driverId, pings } = dto;
    const profile = normalizeTrafficProfile(dto.profile);
    const startedAt = Date.now();
    let outcome: "invalid" | "rejected" | "failed" | "applied" = "invalid";
    let metricProfile = "invalid";

    try {
      if (!profile) {
        throw new TelemetryError(
          "TELEMETRY_INVALID_PROFILE",
          `Unsupported telemetry profile: "${dto.profile}"`,
          400,
        );
      }
      metricProfile = profile;
      outcome = "rejected";

      const nowMs = this.now().getTime();
      const maxSampleAgeMs = this.limits.maxSampleAgeSeconds * 1000;
      const futureSkewMs = this.limits.maxFutureSkewSeconds * 1000;
      let totalSpeed = 0;
      let congestedCount = 0;
      const writes: Parameters<ITelemetryAggregator["aggregate"]>[0][] = [];

      for (const ping of pings) {
        const observedAtMs = ping.timestamp ?? nowMs;
        if (observedAtMs > nowMs + futureSkewMs) {
          throw new TelemetryError(
            "FUTURE_TELEMETRY",
            "Telemetry timestamp is too far in the future",
            400,
            { observedAtMs, nowMs, maxFutureSkewSeconds: this.limits.maxFutureSkewSeconds },
          );
        }
        if (nowMs - observedAtMs > maxSampleAgeMs) {
          throw new TelemetryError(
            "STALE_TELEMETRY",
            "Telemetry timestamp is outside the accepted freshness window",
            400,
            { observedAtMs, nowMs, maxSampleAgeSeconds: this.limits.maxSampleAgeSeconds },
          );
        }

        totalSpeed += ping.speedKmh;
        const isSlow = (profile === "driving" || profile === "bajaj") && ping.speedKmh < 15;
        if (isSlow) congestedCount += 1;

        const cellKey = buildTelemetryCellKey(
          tenantId,
          ping.lat,
          ping.lng,
          profile,
          this.limits.cellPrecision,
        );
        const bucketStartMs = telemetryBucketStart(observedAtMs, this.limits.bucketSeconds);

        writes.push({
          tenantId,
          driverId,
          profile,
          cellKey: buildTelemetryBucketKey(cellKey, bucketStartMs),
          bucketStartMs,
          observedAtMs,
          speedKmh: ping.speedKmh,
          bearing: ping.bearing,
        });
      }

      outcome = "failed";
      if (typeof this.aggregator.aggregateMany === "function") {
        await this.aggregator.aggregateMany(writes);
      } else {
        for (const input of writes) await this.aggregator.aggregate(input);
      }

      const avgSpeed = Math.round((totalSpeed / pings.length) * 10) / 10;
      this.logger?.info("Aggregated fleet telemetry pings", {
        tenantId,
        driverId,
        pingsCount: pings.length,
        averageSpeedKmh: avgSpeed,
        congestedCount,
      });
      incrementMetric(this.metrics, "map_telemetry_pings", { profile: metricProfile }, pings.length);
      outcome = "applied";

      return {
        success: true,
        driverId,
        processedPings: pings.length,
        averageSpeedKmh: avgSpeed,
        congestedSegmentsRecorded: congestedCount,
      };
    } catch (err) {
      incrementMetric(this.metrics, "map_telemetry_ingest_errors", {
        outcome,
        profile: metricProfile,
      });
      throw err;
    } finally {
      observeMetric(
        this.metrics,
        "map_telemetry_ingest_duration_ms",
        Date.now() - startedAt,
        { outcome, profile: metricProfile },
      );
    }
  }
}
