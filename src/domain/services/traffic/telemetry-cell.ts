export interface TelemetryCellConfig {
  cellPrecision: number;
  bucketSeconds: number;
  retentionSeconds: number;
}

export function buildTelemetryCellKey(
  tenantId: string,
  lat: number,
  lng: number,
  profile: string,
  precision: number,
): string {
  return `${tenantId || "default"}:${lat.toFixed(precision)}:${lng.toFixed(precision)}:${profile}`;
}

export function telemetryBucketStart(timestampMs: number, bucketSeconds: number): number {
  const bucketMs = Math.max(1, bucketSeconds) * 1000;
  return Math.floor(timestampMs / bucketMs) * bucketMs;
}

export function buildTelemetryBucketKey(cellKey: string, bucketStartMs: number): string {
  return `traffic:segment:${cellKey}:${bucketStartMs}`;
}
