export interface TelemetryAggregationInput {
  tenantId: string;
  driverId: string;
  profile: string;
  cellKey: string;
  bucketStartMs: number;
  observedAtMs: number;
  speedKmh: number;
  bearing?: number;
}

export interface TelemetryAggregate {
  cellKey: string;
  bucketStartMs: number;
  observationCount: number;
  speedSumKmh: number;
  minSpeedKmh: number;
  maxSpeedKmh: number;
  firstObservedAtMs: number;
  lastObservedAtMs: number;
  lastBearingDegrees?: number;
}

export interface ITelemetryAggregator {
  aggregate(input: TelemetryAggregationInput): Promise<TelemetryAggregate>;
  read(cellKey: string): Promise<TelemetryAggregate | null>;
  /** Optional batched variants let Redis-backed implementations use pipelines. */
  aggregateMany?(inputs: TelemetryAggregationInput[]): Promise<TelemetryAggregate[]>;
  readMany?(cellKeys: string[]): Promise<Array<TelemetryAggregate | null>>;
}
