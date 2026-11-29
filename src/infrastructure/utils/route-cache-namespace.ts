import { createHash } from "crypto";
import { existsSync, readFileSync } from "fs";
import { resolve } from "path";
import { Coordinates } from "../../domain/value-objects";

export interface BuildRouteCacheKeyInput {
  namespace: string;
  origin: Coordinates;
  destination: Coordinates;
  stops?: Coordinates[];
  profile: string;
  alternatives?: number;
  lang?: string;
}

export interface BuildObservedEtaCacheKeyInput {
  namespace: string;
  routeCacheKey: string;
  routeFingerprint: string;
  tenantId: string;
  profile: string;
  bucketStartMs: number;
}

/**
 * Canonical route cache key shared by route planning and route-session auditing.
 * The key is deliberately tenant-independent: geographic routing data is shared
 * across tenants, while session records and session caches remain tenant-scoped.
 */
export function buildRouteCacheKey(input: BuildRouteCacheKeyInput): string {
  const parts = [
    "route",
    input.namespace,
    input.origin.toKey(),
    input.destination.toKey(),
    ...(input.stops || []).map((stop) => stop.toKey()),
    input.profile,
    String(input.alternatives || 0),
    input.lang || "en",
  ];
  return createHash("md5").update(parts.join("|")).digest("hex");
}

/**
 * Tenant-scoped overlay for observed ETA evidence.
 *
 * The base route cache remains safely shareable. Observed traffic is tenant
 * private, so its cache key includes the authenticated tenant, the exact route
 * fingerprint, and the telemetry bucket that supplied the evidence.
 */
export function buildObservedEtaCacheKey(input: BuildObservedEtaCacheKeyInput): string {
  return createHash("md5")
    .update(JSON.stringify([
      "observed-eta",
      input.namespace,
      input.routeCacheKey,
      input.routeFingerprint,
      input.profile,
      input.tenantId,
      input.bucketStartMs,
    ]))
    .digest("hex");
}

/**
 * Cache namespace derived from the OSRM routing profile.
 *
 * The graph is rebuilt whenever the Lua profile changes (see scripts/start.sh).
 * Including the same profile checksum in route cache keys prevents a freshly
 * rebuilt graph from continuing to serve routes cached under the old graph.
 */
export function routeCacheNamespace(): string {
  // Salt invalidates entries written before observed ETA was isolated by tenant
  // and entries written when OSRM incorrectly served driving geometry for
  // walking/cycling.
  const namespaceSalt = "tenant-safe-static-routes-v2-profile-authority";
  const candidates = [
    process.env.ROUTING_PROFILE_PATH,
    "/app/docker/profiles/ethiopia-unified.lua",
    resolve(process.cwd(), "docker/profiles/ethiopia-unified.lua"),
  ].filter((value): value is string => Boolean(value));

  for (const candidate of candidates) {
    try {
      if (existsSync(candidate)) {
        return createHash("md5")
          .update(readFileSync(candidate))
          .update(namespaceSalt)
          .digest("hex");
      }
    } catch {
      // Try the next candidate path.
    }
  }

  return `${process.env.ROUTE_CACHE_VERSION || "unknown"}:${namespaceSalt}`;
}
