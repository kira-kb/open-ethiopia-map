import { IMetricsRegistry } from "../../interfaces";
import { ITelemetryAggregator, TelemetryAggregate } from "../../interfaces/telemetry.interface";
import { normalizeTrafficProfile } from "../../value-objects";
import { config } from "../../../infrastructure/config";
import {
  buildTelemetryBucketKey,
  buildTelemetryCellKey,
  telemetryBucketStart,
} from "./telemetry-cell";

export interface ObservedTrafficMultiplier {
  source: "observed" | "unavailable";
  multiplier: number;
  zoneName?: string;
  cellKey?: string;
  observationCount?: number;
  averageSpeedKmh?: number;
  /** Timestamp of the newest observation supporting an observed multiplier. */
  observedAtMs?: number;
}

interface ObservedTrafficConfig {
  cellPrecision: number;
  bucketSeconds: number;
  maxSampleAgeSeconds: number;
  maxFutureSkewSeconds: number;
  minSamplesForConsumer: number;
  maxConsumerCells: number;
  baselineSpeedKmh: Record<string, number>;
}

export class ObservedTrafficService {
  constructor(
    private readonly aggregator: ITelemetryAggregator,
    private readonly settings: ObservedTrafficConfig = config.telemetry,
    private readonly metrics?: IMetricsRegistry,
  ) {}

  async lookupMultiplier(
    coordinates: Array<[number, number]>,
    profile: string,
    tenantId: string,
    now: Date = new Date(),
  ): Promise<ObservedTrafficMultiplier> {
    const startedAt = Date.now();
    const trafficProfile = normalizeTrafficProfile(profile);
    if (!trafficProfile) {
      this.recordResult("invalid", "invalid");
      return { source: "unavailable", multiplier: 1 };
    }

    const baseline = this.settings.baselineSpeedKmh[trafficProfile];
    if (!Number.isFinite(baseline) || baseline <= 0) {
      this.recordResult(trafficProfile, "invalid");
      return { source: "unavailable", multiplier: 1 };
    }

    const nowMs = now.getTime();
    const cellKeys = new Set<string>();
    for (const [lng, lat] of coordinates) {
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) continue;
      cellKeys.add(
        buildTelemetryCellKey(
          tenantId, lat, lng, trafficProfile, this.settings.cellPrecision,
        ),
      );
      if (cellKeys.size >= this.settings.maxConsumerCells) break;
    }

    const bucketMs = Math.max(1, this.settings.bucketSeconds) * 1000;
    const bucketCount = Math.min(
      64,
      Math.max(2, Math.ceil(this.settings.maxSampleAgeSeconds / this.settings.bucketSeconds) + 1),
    );
    const bucketStart = telemetryBucketStart(nowMs, this.settings.bucketSeconds);
    const bucketStarts = Array.from(
      { length: bucketCount },
      (_, index) => bucketStart - index * bucketMs,
    );
    const pairs = Array.from(cellKeys).flatMap((cellKey) =>
      bucketStarts.map((start) => ({
        cellKey,
        key: buildTelemetryBucketKey(cellKey, start),
      })),
    );
    const keys = pairs.map((pair) => pair.key);

    this.observe("map_telemetry_lookup_fanout", keys.length, { profile: trafficProfile });
    const evidenceList = typeof this.aggregator.readMany === "function"
      ? await this.aggregator.readMany(keys)
      : await Promise.all(keys.map((key) => this.aggregator.read(key)));

    let strongest: { evidence: TelemetryAggregate; multiplier: number; cellKey: string } | null = null;
    for (let index = 0; index < pairs.length; index += 1) {
      const evidence = evidenceList[index];
      if (!this.isUsable(evidence, nowMs)) continue;

      const averageSpeedKmh = evidence.speedSumKmh / evidence.observationCount;
      const multiplier = Math.max(
        0.8,
        Math.min(2.5, baseline / Math.max(averageSpeedKmh, baseline * 0.1)),
      );
      if (!strongest || multiplier > strongest.multiplier) {
        strongest = {
          evidence,
          multiplier,
          cellKey: pairs[index].cellKey,
        };
      }
    }

    this.observe("map_telemetry_lookup_duration_ms", Date.now() - startedAt, {
      profile: trafficProfile,
    });

    if (!strongest) {
      this.recordResult(trafficProfile, "unavailable");
      return { source: "unavailable", multiplier: 1 };
    }

    this.recordResult(trafficProfile, "observed");
    return {
      source: "observed",
      multiplier: strongest.multiplier,
      cellKey: strongest.cellKey,
      zoneName: `OBSERVED_TELEMETRY:${strongest.cellKey}`,
      observationCount: strongest.evidence.observationCount,
      averageSpeedKmh:
        strongest.evidence.speedSumKmh / strongest.evidence.observationCount,
      observedAtMs: strongest.evidence.lastObservedAtMs,
    };
  }

  private recordResult(profile: string, result: "invalid" | "observed" | "unavailable"): void {
    if (typeof this.metrics?.incrementCounter !== "function") return;
    this.metrics.incrementCounter("map_telemetry_evidence_lookups", { profile, result });
  }

  private observe(name: string, value: number, labels: Record<string, string>): void {
    if (typeof this.metrics?.observeHistogram !== "function") return;
    this.metrics.observeHistogram(name, value, labels);
  }

  private isUsable(
    evidence: TelemetryAggregate | null,
    nowMs: number,
  ): evidence is TelemetryAggregate {
    if (!evidence) return false;
    if (!Number.isFinite(evidence.observationCount)) return false;
    if (evidence.observationCount < this.settings.minSamplesForConsumer) return false;
    if (!Number.isFinite(evidence.speedSumKmh) || evidence.speedSumKmh < 0) return false;
    if (!Number.isFinite(evidence.lastObservedAtMs)) return false;
    if (evidence.lastObservedAtMs > nowMs + this.settings.maxFutureSkewSeconds * 1000) return false;
    if (nowMs - evidence.lastObservedAtMs > this.settings.maxSampleAgeSeconds * 1000) return false;
    return true;
  }
}
