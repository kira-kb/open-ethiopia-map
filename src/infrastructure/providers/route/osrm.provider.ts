import { IRouteProvider, RouteRequest, RouteResult, Logger } from "../../../domain/interfaces";
import { normalizeProfile, RouteProfile } from "../../../domain/value-objects";
import { RoutingError } from "../../../domain/errors/routing.errors";
import { config } from "../../config";
import { OsrmRouteMapper } from "./mappers/osrm-route.mapper";

// The single local graph is built from ethiopia-unified.lua, which is a
// motorized-only profile. It must not advertise walking or cycling; those modes
// need a provider with real pedestrian/bicycle data.
const LOCAL_PROFILE_MAP: Partial<Record<RouteProfile, string>> = {
  [RouteProfile.DRIVING]: "driving",
  [RouteProfile.BAJAJ]: "driving",
  [RouteProfile.MOTORCYCLE]: "driving",
};

// The public OSRM demo exposes only its driving graph. It does not expose our
// Ethiopian graph or verified bicycle/foot graphs, so cycling and walking are
// never sent there. Bajaj and motorcycle use the same motorized road network
// the local graph serves; their profile-specific ETA adjustment happens in the
// ETA layer, exactly as it does for local OSRM.
const PUBLIC_PROFILE_MAP: Partial<Record<RouteProfile, string>> = {
  [RouteProfile.DRIVING]: "driving",
  [RouteProfile.BAJAJ]: "driving",
  [RouteProfile.MOTORCYCLE]: "driving",
};

const SUPPORTED_PROFILES = new Set<RouteProfile>([
  RouteProfile.DRIVING,
  RouteProfile.BAJAJ,
  RouteProfile.MOTORCYCLE,
]);

export class OsrmRouteProvider implements IRouteProvider {
  readonly name = "osrm";
  private readonly mapper = new OsrmRouteMapper();

  constructor(private readonly logger?: Logger) {}

  supportsProfile(profile: string): boolean {
    const normalized = normalizeProfile(profile);
    return normalized !== undefined && SUPPORTED_PROFILES.has(normalized);
  }

  async route(request: RouteRequest): Promise<RouteResult> {
    const profile = normalizeProfile(request.profile);
    if (
      !profile ||
      (!LOCAL_PROFILE_MAP[profile] && !PUBLIC_PROFILE_MAP[profile])
    ) {
      throw new RoutingError(
        "PROFILE_NOT_SUPPORTED",
        `OSRM does not support profile "${request.profile}"`,
        400,
      );
    }

    const points = [request.origin, ...(request.stops || []), request.destination];
    const coordsStr = points.map((c) => `${c.longitude},${c.latitude}`).join(";");

    const candidateUrls: string[] = [config.routeProvider.osrm.baseUrl];
    if (config.routeProvider.osrm.allowPublicFallback) {
      candidateUrls.push("https://router.project-osrm.org");
    }

    let lastError: Error | null = null;

    for (const baseUrl of candidateUrls) {
      const isPublic = baseUrl.includes("project-osrm.org");
      const serviceProfile = isPublic
        ? PUBLIC_PROFILE_MAP[profile]
        : LOCAL_PROFILE_MAP[profile];

      if (!serviceProfile) continue;

      const url = new URL(
        `${baseUrl}/route/v1/${serviceProfile}/${coordsStr}`,
      );
      url.searchParams.set("overview", "full");
      url.searchParams.set("geometries", "geojson");
      url.searchParams.set("alternatives", String(request.alternatives || 0));
      url.searchParams.set("steps", String(request.steps ?? true));
      url.searchParams.set("annotations", String(request.annotations || false));

      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), config.routeProvider.osrm.timeoutMs);

      try {
        const res = await fetch(url.toString(), { signal: controller.signal });
        if (!res.ok) {
          throw new Error(`OSRM (${baseUrl}) returned HTTP ${res.status}: ${res.statusText}`);
        }

        const raw = await res.json();
        const routes = this.mapper.map(raw, this.name, request.lang || "en");
        if (isPublic) {
          this.logger?.warn("OSRM routed via public fallback (router.project-osrm.org) because local instance failed or is offline", {
            profile: request.profile,
          });
        }
        return { routes, provider: this.name };
      } catch (err) {
        lastError = err as Error;
        this.logger?.warn(`OSRM attempt failed on ${baseUrl}: ${(err as Error).message}`);
      } finally {
        clearTimeout(timeout);
      }
    }

    throw lastError || new RoutingError("ROUTING_UNAVAILABLE", "OSRM routing failed", 503);
  }
}
