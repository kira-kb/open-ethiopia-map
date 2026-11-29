import { Request, Response } from "express";
import { config } from "../../infrastructure/config";
import { RouteProviderRegistry } from "../../infrastructure/providers/registry";

interface ConnectionStateProvider {
  getState(): string;
}

interface CacheHealthProvider extends ConnectionStateProvider {
  ping?(): Promise<boolean>;
}

interface DatabaseHealthResult {
  healthy: boolean;
  latencyMs?: number;
}

interface DatabaseHealthProvider {
  ping(): Promise<DatabaseHealthResult>;
}

interface HealthDependencies {
  cache?: CacheHealthProvider;
  eventBridge?: ConnectionStateProvider;
  database?: DatabaseHealthProvider;
}

type DependencyStatus = "healthy" | "degraded" | "unhealthy" | "unknown";

function dependencyStatus(state?: string): DependencyStatus {
  if (!state) return "unknown";
  if (state === "connected") return "healthy";
  if (state === "unavailable") return "unhealthy";
  return "degraded";
}

export class HealthController {
  private startTime = Date.now();

  constructor(
    private readonly routeRegistry?: RouteProviderRegistry,
    private readonly dependencies: HealthDependencies = {},
  ) {}

  private uptimeSeconds(): number {
    return Math.floor((Date.now() - this.startTime) / 1000);
  }

  /** Process-only liveness: never performs dependency I/O. */
  async live(_req: Request, res: Response): Promise<void> {
    res.status(200).json({
      status: "live",
      version: "1.0.0",
      uptime: this.uptimeSeconds(),
    });
  }

  /** Dependency-backed readiness. Uses real database and Redis probes. */
  async ready(_req: Request, res: Response): Promise<void> {
    const checks: Record<string, unknown> = {
      process: { status: "healthy", uptime: this.uptimeSeconds() },
    };
    let ready = true;
    let degraded = false;

    if (!this.dependencies.database) {
      checks.postgres = { status: "unknown" };
      ready = false;
    } else {
      try {
        const result = await this.dependencies.database.ping();
        checks.postgres = {
          status: result.healthy ? "healthy" : "unhealthy",
          ...(result.latencyMs !== undefined ? { latencyMs: result.latencyMs } : {}),
        };
        if (!result.healthy) ready = false;
      } catch {
        checks.postgres = { status: "unhealthy" };
        ready = false;
      }
    }

    const cacheState = dependencyStatus(this.dependencies.cache?.getState());
    let redisStatus = cacheState;
    if (!this.dependencies.cache) {
      ready = false;
    } else if (this.dependencies.cache.ping) {
      try {
        if (!(await this.dependencies.cache.ping())) redisStatus = "unhealthy";
      } catch {
        redisStatus = "unhealthy";
      }
    }
    checks.redis = { status: redisStatus };
    if (redisStatus === "unhealthy" || redisStatus === "unknown") ready = false;
    if (redisStatus === "degraded") degraded = true;

    const bridgeState = this.dependencies.eventBridge?.getState();
    const bridgeStatus = dependencyStatus(bridgeState);
    if (bridgeState) {
      checks.eventBridge = { status: bridgeStatus };
      if (bridgeStatus === "unhealthy") ready = false;
      if (bridgeStatus === "degraded" || bridgeStatus === "unknown") degraded = true;
    }

    if (this.routeRegistry) {
      try {
        const results = await this.routeRegistry.checkHealthDetails();
        if (results.size === 0) {
          degraded = true;
          checks.routeProviders = { status: "unknown" };
        } else {
          const required = [config.routeProvider.primary, config.routeProvider.fallback]
            .filter((name): name is string => Boolean(name));
          const requiredNames = new Set(required);
          let providerHealthy = true;
          const providers: Record<string, unknown> = {};
          for (const [name, health] of results) {
            const relevant = requiredNames.has(name);
            providers[name] = {
              status: health.healthy ? "healthy" : "unhealthy",
              latencyMs: health.latencyMs,
              required: relevant,
            };
            if (relevant && !health.healthy) providerHealthy = false;
          }
          for (const name of requiredNames) {
            if (!results.has(name)) {
              providers[name] = { status: "missing", required: true };
              providerHealthy = false;
            }
          }
          checks.routeProviders = {
            status: providerHealthy ? "healthy" : "unhealthy",
            required,
            providers,
          };
          if (!providerHealthy) ready = false;
        }
      } catch {
        checks.routeProviders = { status: "unhealthy" };
        ready = false;
      }
    }

    const status = !ready ? "not_ready" : degraded ? "degraded" : "ready";
    res.status(ready ? 200 : 503).json({
      status,
      version: "1.0.0",
      uptime: this.uptimeSeconds(),
      checks,
    });
  }

  /** Existing aggregate health endpoint; response shape is intentionally unchanged. */
  async check(_req: Request, res: Response): Promise<void> {
    const providerDependencies: Record<string, unknown> = {};
    let providerHealthy = true;
    let providerChecked = false;

    if (this.routeRegistry) {
      try {
        const results = await this.routeRegistry.checkHealthDetails();
        providerChecked = results.size > 0;
        for (const [name, health] of results) {
          if (!health.healthy) providerHealthy = false;
          providerDependencies[name] = {
            status: health.healthy ? "healthy" : "unhealthy",
            latencyMs: health.latencyMs,
            consecutiveFailures: health.consecutiveFailures,
            lastCheckedAt: health.lastCheckedAt.toISOString(),
          };
        }
      } catch (err) {
        providerHealthy = false;
        providerDependencies.routeRegistry = {
          status: "unhealthy",
          error: (err as Error).message,
        };
      }
    }

    const redisState = this.dependencies.cache?.getState();
    const bridgeState = this.dependencies.eventBridge?.getState();
    const redisStatus = dependencyStatus(redisState);
    const bridgeStatus = dependencyStatus(bridgeState);
    const unhealthy = providerChecked && !providerHealthy;
    const degraded =
      !unhealthy &&
      (redisStatus !== "healthy" ||
        (bridgeStatus !== "healthy" && bridgeStatus !== "unknown"));
    const status = unhealthy ? "unhealthy" : degraded ? "degraded" : "healthy";

    res.status(unhealthy ? 503 : 200).json({
      status,
      version: "1.0.0",
      uptime: Math.floor((Date.now() - this.startTime) / 1000),
      dependencies: {
        postgres: { status: "unknown" },
        redis: { status: redisStatus },
        ...(bridgeState ? { eventBridge: { status: bridgeStatus } } : {}),
        ...providerDependencies,
      },
    });
  }
}
