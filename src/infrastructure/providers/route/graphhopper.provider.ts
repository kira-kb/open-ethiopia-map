import { IRouteProvider, RouteRequest, RouteResult } from "../../../domain/interfaces";
import { normalizeProfile } from "../../../domain/value-objects";
import { RoutingError } from "../../../domain/errors/routing.errors";
import { config } from "../../config";
import { GraphHopperRouteMapper } from "./mappers/graphhopper-route.mapper";

// Only profiles explicitly available from the GraphHopper deployment are accepted.
// Bajaj and motorcycle must not be silently remapped to a car route.
const PROFILE_MAP: Record<string, string> = {
  driving: "car",
  cycling: "bike",
  walking: "foot",
};

export class GraphHopperRouteProvider implements IRouteProvider {
  readonly name = "graphhopper";
  private readonly mapper = new GraphHopperRouteMapper();

  supportsProfile(profile: string): boolean {
    const normalized = normalizeProfile(profile);
    return normalized !== undefined && PROFILE_MAP[normalized] !== undefined;
  }

  async route(request: RouteRequest): Promise<RouteResult> {
    const normalized = normalizeProfile(request.profile);
    const profile = normalized ? PROFILE_MAP[normalized] : undefined;
    if (!profile) {
      throw new RoutingError(
        "PROFILE_NOT_SUPPORTED",
        `GraphHopper does not support profile "${request.profile}"`,
        400,
      );
    }

    const points = [request.origin, ...(request.stops || []), request.destination];
    const pointsParam = points
      .map((c) => `point=${c.latitude.toFixed(6)},${c.longitude.toFixed(6)}`)
      .join("&");
    const apiKey = config.routeProvider.graphhopper.apiKey;

    const url = `${config.routeProvider.graphhopper.baseUrl}/route?${pointsParam}&profile=${profile}&key=${apiKey}&points_encoded=false&instructions=true`;

    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      config.routeProvider.graphhopper.timeoutMs,
    );

    try {
      const res = await fetch(url, { signal: controller.signal });
      if (!res.ok) {
        const text = await res.text();
        throw new Error(`GraphHopper returned ${res.status}: ${text}`);
      }
      const raw = await res.json();
      const routes = this.mapper.map(raw, this.name);
      return { routes, provider: this.name };
    } finally {
      clearTimeout(timeout);
    }
  }
}
