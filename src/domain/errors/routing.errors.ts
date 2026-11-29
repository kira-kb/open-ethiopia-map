export type RoutingErrorCode =
  | "VALIDATION_ERROR"
  | "PROFILE_NOT_SUPPORTED"
  | "PROFILE_NOT_ALLOWED"
  | "ROAD_BLOCKED"
  | "NO_ROUTE"
  | "PROVIDER_RESPONSE_INVALID"
  | "ROUTING_UNAVAILABLE"
  | "NOT_FOUND"
  | "CONFLICT";

/**
 * Expected routing failure with a stable code and HTTP status for API consumers.
 */
export class RoutingError extends Error {
  constructor(
    readonly code: RoutingErrorCode,
    message: string,
    readonly status: number,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = "RoutingError";
  }
}
