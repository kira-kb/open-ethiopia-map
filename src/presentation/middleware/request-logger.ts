import { Request, Response, NextFunction } from "express";
import { IMetricsRegistry, Logger } from "../../domain/interfaces";
import { incrementMetric, observeMetric } from "../../infrastructure/metrics/safe-metrics";
import { AuthenticatedRequest } from "./api-key-auth";
import { v4 as uuid } from "uuid";

/** Bounded route classes; raw paths and identifiers never become metric labels. */
export function requestRouteClass(path: string): string {
  const pathname = (path || "").split("?")[0];
  if (/\/map\/route(?:\/|$)/.test(pathname)) return "route";
  if (/\/map\/matrix(?:\/|$)/.test(pathname)) return "matrix";
  if (/\/map\/dispatch(?:\/|$)/.test(pathname)) return "dispatch";
  if (/\/map\/routes(?:\/|$)/.test(pathname)) return "sessions";
  if (/\/map\/(tiles|styles|fonts)(?:\/|$)/.test(pathname)) return "assets";
  if (
    pathname === "/metrics" ||
    pathname === "/health" ||
    pathname === "/health/live" ||
    pathname === "/health/ready" ||
    pathname === "/api/v1/map/health"
  ) {
    return "ops";
  }
  return "default";
}

function statusClass(statusCode: number): string {
  if (statusCode >= 500) return "5xx";
  if (statusCode >= 400) return "4xx";
  if (statusCode >= 300) return "3xx";
  if (statusCode >= 200) return "2xx";
  return "other";
}

export function createRequestLogger(logger: Logger, metrics?: IMetricsRegistry) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const rawCorrelationId = req.headers["x-correlation-id"];
    const incoming = typeof rawCorrelationId === "string" ? rawCorrelationId.trim() : "";
    const correlationId = /^[A-Za-z0-9._:-]{1,128}$/.test(incoming) ? incoming : uuid();
    const auth = req as AuthenticatedRequest;
    const start = Date.now();

    auth.correlationId = correlationId;
    res.setHeader("x-correlation-id", correlationId);

    res.on("finish", () => {
      const duration = Date.now() - start;
      const labels = {
        route: requestRouteClass(req.originalUrl || req.path),
        method: req.method,
        status: statusClass(res.statusCode),
      };
      incrementMetric(metrics, "map_http_requests", labels);
      observeMetric(metrics, "map_http_request_duration_ms", duration, labels);
      logger.info("Request completed", {
        correlationId,
        tenantId: auth.tenantId || "anonymous",
        keyId: auth.redactedKeyId || "none",
        method: req.method,
        path: req.path,
        status: res.statusCode,
        durationMs: duration,
      });
    });

    next();
  };
}
