import { IRouteProvider, RouteRequest, RouteResult } from "../../../domain/interfaces";
import { config } from "../../config";
import { Logger } from "../../../domain/interfaces";
import { IMetricsRegistry } from "../../../domain/interfaces";
import { IEventBus } from "../../../domain/interfaces";
import { ProviderFailed, RouteProviderChanged } from "../../../domain/events";
import { ReplanReason } from "../../../domain/entities";
import { RoutingError } from "../../../domain/errors/routing.errors";
import { parseProfile, RouteProfile } from "../../../domain/value-objects";
import { incrementMetric, observeMetric } from "../../metrics/safe-metrics";

export interface ProviderHealthSnapshot {
  healthy: boolean;
  consecutiveFailures: number;
  lastCheckedAt: Date;
  lastSuccessAt?: Date;
  lastFailureAt?: Date;
  latencyMs?: number;
}

interface ProviderHealthState extends ProviderHealthSnapshot {}

interface ProbeResult {
  healthy: boolean;
  latencyMs: number;
}

export class RouteProviderRegistry implements IRouteProvider {
  readonly name = "route-provider-registry";
  private providers = new Map<string, IRouteProvider>();
  private health = new Map<string, ProviderHealthState>();

  constructor(
    private readonly logger: Logger,
    private readonly metrics: IMetricsRegistry,
    private readonly eventBus: IEventBus,
  ) {}

  register(provider: IRouteProvider): void {
    this.providers.set(provider.name, provider);
    this.health.set(provider.name, {
      healthy: true,
      consecutiveFailures: 0,
      lastCheckedAt: new Date(),
    });
    this.logger.info(`Registered route provider: ${provider.name}`);
  }

  private getPrimary(): string {
    return config.routeProvider.primary;
  }

  private getFallback(): string {
    return config.routeProvider.fallback;
  }

  async route(request: RouteRequest): Promise<RouteResult> {
    const start = Date.now();
    const profile = parseProfile(request.profile);
    const primary = this.getPrimary();
    const fallback = this.getFallback();

    const candidates: string[] = [];
    const addCandidate = (name: string): void => {
      if (!name || candidates.includes(name)) return;
      if (!this.isCapable(name, profile)) return;
      candidates.push(name);
    };

    addCandidate(primary);
    addCandidate(fallback);
    for (const name of this.findHealthy(profile)) addCandidate(name);

    if (candidates.length === 0) {
      incrementMetric(this.metrics, "map_route_provider_errors", {
        provider: "none", profile, reason: "PROFILE_NOT_SUPPORTED",
      });
      throw new RoutingError(
        "PROFILE_NOT_SUPPORTED",
        `No configured route provider supports profile "${profile}"`,
        400,
        { profile, primary, fallback },
      );
    }

    const failures: Array<{ provider: string; error: string }> = [];
    let failoverFrom: string | undefined;

    for (const name of candidates) {
      try {
        const result = await this.tryProvider(name, request);
        if (!result?.routes?.length) {
          throw new RoutingError("NO_ROUTE", `${name} returned no routes`, 404);
        }

        if (failoverFrom && failoverFrom !== name) {
          incrementMetric(this.metrics, "map_route_provider_failovers", { profile });
          await this.eventBus.publish(
            new RouteProviderChanged(
              request.sessionId || "",
              request.deliveryId || "",
              failoverFrom,
              name,
              ReplanReason.PROVIDER_FAILOVER,
              new Date(),
              request.tenantId,
            ),
          );
        }

        observeMetric(this.metrics, "map_route_duration_ms", Date.now() - start, {
          provider: name,
          profile,
          outcome: "success",
        });
        incrementMetric(this.metrics, "map_route_provider_attempts", {
          provider: name, profile, outcome: "success",
        });
        return result;
      } catch (err) {
        const error = err instanceof Error ? err : new Error(String(err));
        const latencyMs = this.health.get(name)?.latencyMs ?? 0;
        observeMetric(this.metrics, "map_route_duration_ms", latencyMs, {
          provider: name,
          profile,
          outcome: "failure",
        });
        incrementMetric(this.metrics, "map_route_provider_attempts", {
          provider: name, profile, outcome: "failure",
        });
        incrementMetric(this.metrics, "map_route_provider_errors", {
          provider: name, profile, reason: "REQUEST_FAILED",
        });
        this.logger.warn(`Route provider ${name} failed, trying next provider`, {
          error: error.message,
          profile,
        });
        failures.push({ provider: name, error: error.message });
        this.recordFailure(name);
        await this.publishProviderFailed(name, error.message, request);
        failoverFrom = name;
      }
    }

    incrementMetric(this.metrics, "map_route_provider_errors", {
      provider: "all", profile, reason: "ALL_FAILED",
    });
    throw new RoutingError(
      "ROUTING_UNAVAILABLE",
      `All route providers failed for profile "${profile}"`,
      503,
      { attempted: candidates, failures },
    );
  }

  private async tryProvider(name: string, request: RouteRequest): Promise<RouteResult> {
    const provider = this.providers.get(name);
    if (!provider) {
      throw new RoutingError("ROUTING_UNAVAILABLE", `Provider not registered: ${name}`, 503);
    }

    const startedAt = Date.now();
    try {
      const result = await provider.route(request);
      const state = this.health.get(name);
      if (state) {
        state.healthy = true;
        state.consecutiveFailures = 0;
        state.lastCheckedAt = new Date();
        state.lastSuccessAt = new Date();
        state.latencyMs = Date.now() - startedAt;
      }
      return result;
    } catch (err) {
      const state = this.health.get(name);
      if (state) {
        state.lastCheckedAt = new Date();
        state.latencyMs = Date.now() - startedAt;
      }
      throw err;
    }
  }

  private async publishProviderFailed(name: string, error: string, request: RouteRequest): Promise<void> {
    const failures = this.health.get(name)?.consecutiveFailures || 1;
    await this.eventBus.publish(
      new ProviderFailed(
        name,
        error,
        failures,
        new Date(),
        {
          tenantId: request.tenantId,
          sessionId: request.sessionId,
          deliveryId: request.deliveryId,
        },
      ),
    );
  }

  private isCapable(name: string, profile: RouteProfile): boolean {
    if (name === "emergency-fallback") return false;
    const provider = this.providers.get(name);
    if (!provider) return false;
    return !provider.supportsProfile || provider.supportsProfile(profile);
  }

  private recordFailure(name: string): void {
    const state = this.health.get(name);
    if (!state) return;
    state.consecutiveFailures++;
    state.lastFailureAt = new Date();
    state.lastCheckedAt = new Date();
    if (state.consecutiveFailures >= 3) {
      state.healthy = false;
    }
  }

  private findHealthy(profile: RouteProfile): string[] {
    const primary = this.getPrimary();
    const fallback = this.getFallback();
    const names: string[] = [];

    for (const [name, state] of this.health) {
      if (state.healthy && name !== primary && name !== fallback && this.isCapable(name, profile)) {
        names.push(name);
      }
    }
    return names;
  }

  async checkHealth(): Promise<Map<string, boolean>> {
    const details = await this.checkHealthDetails();
    return new Map(Array.from(details, ([name, health]) => [name, health.healthy]));
  }

  async checkHealthDetails(): Promise<Map<string, ProviderHealthSnapshot>> {
    const results = new Map<string, ProviderHealthSnapshot>();

    for (const [name] of this.providers) {
      const state = this.health.get(name);
      if (!state) continue;

      let probe: ProbeResult | null = null;
      if (name === "osrm") {
        // A deployment that has no local OSRM but allows the public fallback is
        // still able to serve routing. Probe the same candidate order the
        // provider uses so readiness reflects real routing capability.
        for (const url of this.osrmProbeUrls()) {
          const attempt = await this.probeHttp(
            url,
            config.routeProvider.osrm.timeoutMs,
            "OSRM",
          );
          probe = attempt;
          if (attempt.healthy) break;
        }
      } else if (name === "graphhopper") {
        probe = await this.probeGraphHopper();
      }

      // Readiness probes observe provider health but must not trip the routing
      // circuit breaker. Otherwise polling /health/ready can change which
      // provider the next delivery uses.
      const snapshot: ProviderHealthSnapshot = {
        ...state,
        healthy: probe ? probe.healthy && state.consecutiveFailures < 3 : state.healthy,
        lastCheckedAt: probe ? new Date() : state.lastCheckedAt,
        latencyMs: probe?.latencyMs ?? state.latencyMs,
        lastSuccessAt: probe?.healthy ? new Date() : state.lastSuccessAt,
        lastFailureAt: probe && !probe.healthy ? new Date() : state.lastFailureAt,
      };
      results.set(name, snapshot);
    }

    return results;
  }

  private osrmProbeUrls(): string[] {
    const path = "/route/v1/driving/38.7,9.0;38.8,9.1?overview=false";
    const urls = [`${config.routeProvider.osrm.baseUrl}${path}`];
    if (config.routeProvider.osrm.allowPublicFallback) {
      urls.push(`https://router.project-osrm.org${path}`);
    }
    return urls;
  }

  private async probeGraphHopper(): Promise<ProbeResult> {
    const apiKey = config.routeProvider.graphhopper.apiKey;
    if (!apiKey) {
      this.logger.warn("GraphHopper health probe skipped: API key not configured");
      return { healthy: false, latencyMs: 0 };
    }

    const url = new URL(`${config.routeProvider.graphhopper.baseUrl}/route`);
    url.searchParams.set("point", "9.0,38.7");
    url.searchParams.set("point", "9.1,38.8");
    url.searchParams.set("profile", "car");
    url.searchParams.set("key", apiKey);
    url.searchParams.set("points_encoded", "false");

    return this.probeHttp(url.toString(), config.routeProvider.graphhopper.timeoutMs, "GraphHopper");
  }

  private async probeHttp(url: string, timeoutMs: number, label: string): Promise<ProbeResult> {
    const startedAt = Date.now();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, { signal: controller.signal });
      const healthy = res.ok || res.status === 400;
      if (!healthy) this.logger.warn(`${label} health probe returned HTTP ${res.status}`);
      return { healthy, latencyMs: Date.now() - startedAt };
    } catch (probeErr) {
      this.logger.warn(`${label} health probe failed: ${(probeErr as Error).message}`);
      return { healthy: false, latencyMs: Date.now() - startedAt };
    } finally {
      clearTimeout(timeout);
    }
  }

}
