import { Request, Response, NextFunction } from "express";
import { errorResponse } from "../dto";
import { Logger } from "../../domain/interfaces";
import { RoutingError } from "../../domain/errors/routing.errors";
import { TelemetryError } from "../../domain/errors/telemetry.errors";
import { AuthenticatedRequest } from "./api-key-auth";

function logContext(req: Request): Record<string, unknown> {
  const auth = req as AuthenticatedRequest;
  return {
    correlationId: auth.correlationId || "none",
    tenantId: auth.tenantId || "anonymous",
    keyId: auth.redactedKeyId || "none",
  };
}

export function createErrorHandler(logger: Logger) {
  return (err: Error, req: Request, res: Response, _next: NextFunction): void => {
    if (err instanceof RoutingError || err instanceof TelemetryError) {
      logger.warn("Request rejected", {
        ...logContext(req),
        code: err.code,
        error: err.message,
        details: err.details,
      });
      res.status(err.status).json(errorResponse(err.code, err.message, err.details));
      return;
    }

    logger.error("Unhandled error", {
      ...logContext(req),
      error: err.message,
      stack: err.stack,
    });

    res.status(500).json(
      errorResponse("INTERNAL_ERROR", "An unexpected error occurred"),
    );
  };
}
