export type TelemetryErrorCode =
  | "STALE_TELEMETRY"
  | "FUTURE_TELEMETRY"
  | "TELEMETRY_INVALID_PROFILE"
  | "TELEMETRY_UNAVAILABLE";

export class TelemetryError extends Error {
  constructor(
    readonly code: TelemetryErrorCode,
    message: string,
    readonly status: number,
    readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = "TelemetryError";
  }
}
