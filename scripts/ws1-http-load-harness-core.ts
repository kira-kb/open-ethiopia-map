/**
 * WS-1 HTTP target-rate harness helpers.
 *
 * This module is intentionally free of network, database, cache, and provider
 * calls so the safety gates can be unit-tested without touching infrastructure.
 */

export const HTTP_LOAD_MIN_TARGET_RPS = 150;
export const HTTP_LOAD_MIN_DURATION_SECONDS = 60;
export const HTTP_LOAD_MAX_P95_MS = 80;
export const ROUTE_CLASS_LIMIT_PER_MINUTE = 60;
export const NON_ROUTE_CLASS_LIMIT_PER_MINUTE = 600;
export const DEFAULT_KEY_RATE_LIMIT_PER_MINUTE = 60;
export const DEFAULT_ROUTE_SHARE = 0.125;
export const DEFAULT_TARGET_RPS = HTTP_LOAD_MIN_TARGET_RPS;
export const DEFAULT_DURATION_SECONDS = HTTP_LOAD_MIN_DURATION_SECONDS;
export const DEFAULT_CONCURRENCY = 64;
export const DEFAULT_TIMEOUT_MS = 10_000;
export const DEFAULT_METRICS_PATH = "/metrics";

export type HttpLoadPhase = "non-route" | "route";
export type HttpLoadRunMode = "all" | "non-route" | "route";
export type CacheEvidence = "hit" | "miss" | "unavailable";

export const DEFAULT_PROTECTED_HTTP_HOSTS = [
  "graphhopper.com",
  "photon.komoot.io",
  "nominatim.openstreetmap.org",
  "openstreetmap.org",
  "router.project-osrm.org",
  "api.openstreetmap.org",
  "overpass-api.de",
  "metadata.google.internal",
  "169.254.169.254",
] as const;

export interface HttpLoadRunInput {
  execute: boolean;
  confirmIsolated: boolean;
  baseUrl: string;
  protectedUrls: string[];
  apiKeys: string[];
  routeApiKeys: string[];
  targetRps: number;
  durationSeconds: number;
  concurrency: number;
  routeShare: number;
  keyRateLimitPerMinute: number;
  timeoutMs: number;
  runMode: string;
}

export interface HttpLoadRunDecision {
  shouldExecute: boolean;
  reason: string;
  phases: HttpLoadPhase[];
  targetRps: number;
  durationSeconds: number;
  routeTargetRps: number;
  nonRouteTargetRps: number;
  requiredRouteKeys: number;
  requiredNonRouteKeys: number;
  providedRouteKeys: number;
  providedNonRouteKeys: number;
}

export interface HttpLoadRequestSpec {
  name: string;
  phase: HttpLoadPhase;
  method: "GET" | "POST";
  path: string;
  body?: Record<string, unknown>;
}

export interface HttpResponseLike {
  statusCode: number;
  headers?: Record<string, string>;
  bodyText?: string;
}

export interface RequestSample {
  endpoint: string;
  statusCode: number | null;
  latencyMs: number;
  bytes: number;
  errorCode?: string;
  cacheEvidence: CacheEvidence;
}

export interface CacheHitSummary {
  evidenceAvailable: number;
  evidenceUnavailable: number;
  hits: number;
  misses: number;
  ratio: number | null;
  note: string;
}

export interface PhaseSummary {
  phase: HttpLoadPhase;
  targetRps: number;
  plannedRequests: number;
  completedRequests: number;
  elapsedMs: number;
  achievedRps: number;
  p50LatencyMs: number;
  p95LatencyMs: number;
  p99LatencyMs: number;
  errors: number;
  rateLimited: number;
  statusCounts: Record<string, number>;
  cacheHit: CacheHitSummary;
  meetsTarget: boolean;
}

export interface ResourceDelta {
  name: string;
  before: number;
  after: number;
  delta: number;
}

export interface HttpLoadResourceSummary {
  harness: {
    cpuUserMs: number;
    cpuSystemMs: number;
    cpuTotalMs: number;
    rssBytesBefore: number;
    rssBytesAfter: number;
    rssDeltaBytes: number;
    heapUsedBytesBefore: number;
    heapUsedBytesAfter: number;
    heapDeltaBytes: number;
  };
  serviceMetrics: {
    available: boolean;
    deltas: ResourceDelta[];
    note: string;
  };
}

export interface HttpLoadReport {
  schemaVersion: 1;
  status: "dry_run" | "executed";
  target: "explicit-isolated-http-only";
  generatedAt: string;
  runMode: HttpLoadRunMode;
  config: {
    phases: HttpLoadPhase[];
    targetRps: number;
    durationSeconds: number;
    concurrency: number;
    routeShare: number;
    keyRateLimitPerMinute: number;
    timeoutMs: number;
    requiredNonRouteKeys: number;
    requiredRouteKeys: number;
    providedNonRouteKeys: number;
    providedRouteKeys: number;
  };
  runs: {
    nonRoute?: PhaseSummary;
    route?: PhaseSummary;
  };
  resource: HttpLoadResourceSummary | null;
  overallAchievedRps: number | null;
  meetsTarget: boolean;
  notes: string[];
}

function round(value: number, digits = 2): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function dedupeStrings(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter((value) => value.length > 0)));
}

/** Never expose raw URLs or key values in reports or errors. */
export function normalizeHttpUrl(value: string, label: string): URL {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label} is required`);

  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} is invalid`);
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`${label} must use http:// or https://`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} must not contain embedded credentials`);
  }
  if (!parsed.hostname) throw new Error(`${label} is missing a host`);
  return parsed;
}

function effectivePort(url: URL): string {
  return url.port || (url.protocol === "https:" ? "443" : "80");
}

function bareHostname(hostname: string): string {
  return hostname.toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
}

export function isKnownProtectedHttpHost(hostname: string): boolean {
  const host = bareHostname(hostname);
  return DEFAULT_PROTECTED_HTTP_HOSTS.some(
    (protectedHost) => host === protectedHost || host.endsWith(`.${protectedHost}`),
  );
}

export interface ProtectedTargetCheck {
  isProtected: boolean;
  reason: "protected-endpoint" | "known-provider-host" | "none";
}

export function assertNotProtectedHttpTarget(baseUrl: string, protectedUrls: string[]): ProtectedTargetCheck {
  const target = normalizeHttpUrl(baseUrl, "HTTP load target");

  for (const protectedUrl of protectedUrls) {
    if (!protectedUrl.trim()) continue;
    const protectedTarget = normalizeHttpUrl(protectedUrl, "Protected endpoint");
    if (
      bareHostname(target.hostname) === bareHostname(protectedTarget.hostname) &&
      effectivePort(target) === effectivePort(protectedTarget)
    ) {
      return { isProtected: true, reason: "protected-endpoint" };
    }
  }

  if (isKnownProtectedHttpHost(target.hostname)) {
    return { isProtected: true, reason: "known-provider-host" };
  }

  return { isProtected: false, reason: "none" };
}

export function resolvePhases(runMode: string): HttpLoadPhase[] {
  const normalized = runMode.trim().toLowerCase();
  if (normalized === "all" || normalized === "") return ["non-route", "route"];
  if (normalized === "non-route") return ["non-route"];
  if (normalized === "route") return ["route"];
  throw new Error("HTTP load run mode must be all, non-route, or route");
}

export function buildPacerPlan(
  startMs: number,
  targetRps: number,
  durationSeconds: number,
): { plannedRequests: number; intervalMs: number; durationMs: number; finalDeadlineMs: number } {
  if (!Number.isFinite(targetRps) || targetRps <= 0) throw new Error("Target RPS must be positive");
  if (!Number.isFinite(durationSeconds) || durationSeconds <= 0) throw new Error("Duration must be positive");

  const durationMs = durationSeconds * 1000;
  const plannedRequests = Math.max(1, Math.ceil(targetRps * durationSeconds));
  const finalDeadlineMs = Math.min(
    startMs + durationMs,
    startMs + Math.round(((plannedRequests - 1) * 1000) / targetRps),
  );

  return {
    plannedRequests,
    intervalMs: round(1000 / targetRps, 4),
    durationMs,
    finalDeadlineMs,
  };
}

export function computeRequestDeadline(startMs: number, index: number, targetRps: number): number {
  if (!Number.isFinite(targetRps) || targetRps <= 0) throw new Error("Target RPS must be positive");
  return startMs + Math.round((index * 1000) / targetRps);
}

export function requiredKeysForRps(
  targetRps: number,
  keyRateLimitPerMinute: number,
  classLimitPerMinute: number,
): number {
  const effectiveLimit = Math.max(1, Math.min(keyRateLimitPerMinute, classLimitPerMinute));
  return Math.ceil((Math.max(0, targetRps) * 60) / effectiveLimit);
}

export function selectRotatedKey(keys: string[], index: number): string {
  if (keys.length === 0) throw new Error("API key rotation requires at least one key");
  const normalizedIndex = ((index % keys.length) + keys.length) % keys.length;
  return keys[normalizedIndex];
}

export function buildRequestSpec(
  phase: HttpLoadPhase,
  index: number,
  runNonce: string,
): HttpLoadRequestSpec {
  const serial = `${runNonce}-${index}`;
  const jitter = (index % 97) * 0.00001;
  const baseLat = 9.008 + jitter;
  const baseLng = 38.745 + jitter;

  if (phase === "route") {
    return {
      name: "route",
      phase,
      method: "POST",
      path: "/api/v1/map/route",
      body: {
        origin: { lat: round(baseLat, 6), lng: round(baseLng, 6) },
        destination: { lat: round(baseLat + 0.014, 6), lng: round(baseLng + 0.045, 6) },
        profile: "driving",
        alternatives: 0,
        steps: false,
        lang: "en",
      },
    };
  }

  const endpointIndex = index % 3;
  if (endpointIndex === 0) {
    const query = encodeURIComponent(`addis ${runNonce} ${index}`);
    return {
      name: "autocomplete",
      phase,
      method: "GET",
      path: `/api/v1/map/autocomplete?q=${query}&limit=5&cb=${encodeURIComponent(serial)}`,
    };
  }
  if (endpointIndex === 1) {
    return {
      name: "nearby",
      phase,
      method: "GET",
      path: `/api/v1/map/nearby?lat=${round(baseLat, 6)}&lng=${round(baseLng, 6)}&radius=750&limit=10&cb=${encodeURIComponent(serial)}` ,
    };
  }
  return {
    name: "reverse-geocode",
    phase,
    method: "GET",
    path: `/api/v1/map/reverse-geocode?lat=${round(baseLat + 0.002, 6)}&lng=${round(baseLng + 0.003, 6)}&cb=${encodeURIComponent(serial)}`,
  };
}

export function extractCacheEvidence(response: HttpResponseLike, endpoint: string): CacheEvidence {
  const headerValue =
    response.headers?.["x-tile-cache-status"] ?? response.headers?.["X-Tile-Cache-Status"];
  if (endpoint === "tile" && headerValue) {
    const normalized = headerValue.toLowerCase();
    if (normalized === "hit" || normalized === "miss") return normalized;
    return "unavailable";
  }

  if (response.bodyText) {
    try {
      const parsed = JSON.parse(response.bodyText) as { meta?: { cached?: unknown } };
      if (parsed?.meta?.cached === true) return "hit";
      if (parsed?.meta?.cached === false) return "miss";
    } catch {
      // Unparseable or non-JSON responses simply have no cache evidence.
    }
  }

  return "unavailable";
}

export function assertHttpLoadConfig(input: HttpLoadRunInput): void {
  if (!input.confirmIsolated) {
    throw new Error("HTTP load harness requires explicit isolated-target confirmation");
  }
  if (dedupeStrings(input.protectedUrls).length === 0) {
    throw new Error("HTTP load harness requires at least one protected service endpoint URL");
  }
  if (!input.targetRps || !Number.isFinite(input.targetRps) || input.targetRps < HTTP_LOAD_MIN_TARGET_RPS) {
    throw new Error(`HTTP load target RPS must be at least ${HTTP_LOAD_MIN_TARGET_RPS}`);
  }
  if (
    !input.durationSeconds ||
    !Number.isFinite(input.durationSeconds) ||
    input.durationSeconds < HTTP_LOAD_MIN_DURATION_SECONDS
  ) {
    throw new Error(`HTTP load duration must be at least ${HTTP_LOAD_MIN_DURATION_SECONDS} seconds`);
  }
  if (!Number.isInteger(input.concurrency) || input.concurrency < 1) {
    throw new Error("HTTP load concurrency must be a positive integer");
  }
  if (!Number.isFinite(input.routeShare) || input.routeShare < 0 || input.routeShare > 1) {
    throw new Error("HTTP load route share must be between 0 and 1");
  }
  if (!Number.isFinite(input.timeoutMs) || input.timeoutMs < 1) {
    throw new Error("HTTP load timeout must be positive");
  }
  if (!Number.isFinite(input.keyRateLimitPerMinute) || input.keyRateLimitPerMinute < 1) {
    throw new Error("HTTP load key rate limit must be positive");
  }

  const protection = assertNotProtectedHttpTarget(input.baseUrl, input.protectedUrls);
  if (protection.isProtected) {
    throw new Error("HTTP load target matches a protected or known service endpoint");
  }
}

export function resolveHttpLoadRun(input: HttpLoadRunInput): HttpLoadRunDecision {
  const phases = resolvePhases(input.runMode);
  const routeShare = clamp(Number.isFinite(input.routeShare) ? input.routeShare : 0, 0, 1);
  const routeTargetRps = round(input.targetRps * routeShare);
  const nonRouteTargetRps = round(input.targetRps - routeTargetRps);
  const requiredRouteKeys = requiredKeysForRps(
    phases.includes("route") ? routeTargetRps : 0,
    DEFAULT_KEY_RATE_LIMIT_PER_MINUTE,
    ROUTE_CLASS_LIMIT_PER_MINUTE,
  );
  const requiredNonRouteKeys = requiredKeysForRps(
    phases.includes("non-route") ? nonRouteTargetRps : 0,
    input.keyRateLimitPerMinute,
    NON_ROUTE_CLASS_LIMIT_PER_MINUTE,
  );

  const decision: HttpLoadRunDecision = {
    shouldExecute: false,
    reason: "dry-run: no HTTP request, database, cache, or provider call made",
    phases,
    targetRps: input.targetRps,
    durationSeconds: input.durationSeconds,
    routeTargetRps,
    nonRouteTargetRps,
    requiredRouteKeys,
    requiredNonRouteKeys,
    providedRouteKeys: dedupeStrings(input.routeApiKeys).length,
    providedNonRouteKeys: dedupeStrings(input.apiKeys).length,
  };

  if (!input.execute) return decision;

  assertHttpLoadConfig(input);

  const routeKeys = dedupeStrings(input.routeApiKeys);
  const nonRouteKeys = dedupeStrings(input.apiKeys);
  if (phases.includes("route") && routeKeys.length < requiredRouteKeys) {
    throw new Error(
      `Route phase requires at least ${requiredRouteKeys} rotated keys to avoid rate-limit contamination`,
    );
  }
  if (phases.includes("non-route") && nonRouteKeys.length < requiredNonRouteKeys) {
    throw new Error(
      `Non-route phase requires at least ${requiredNonRouteKeys} rotated keys at the configured key rate limit`,
    );
  }

  return {
    ...decision,
    shouldExecute: true,
    reason: "explicit isolated execution gates enabled",
  };
}

function percentile(sorted: number[], fraction: number): number {
  if (sorted.length === 0) return 0;
  const index = Math.min(sorted.length - 1, Math.max(0, Math.ceil(sorted.length * fraction) - 1));
  return round(sorted[index]);
}

export function summarizeCacheEvidence(samples: RequestSample[]): CacheHitSummary {
  const withEvidence = samples.filter(
    (sample) => sample.cacheEvidence === "hit" || sample.cacheEvidence === "miss",
  );
  const hits = withEvidence.filter((sample) => sample.cacheEvidence === "hit").length;
  const misses = withEvidence.length - hits;

  return {
    evidenceAvailable: withEvidence.length,
    evidenceUnavailable: samples.length - withEvidence.length,
    hits,
    misses,
    ratio: withEvidence.length === 0 ? null : round(hits / withEvidence.length, 4),
    note:
      "Only responses exposing cache evidence (route/autocomplete meta.cached or tile cache header) are counted; no cache hit is inferred.",
  };
}

export function summarizePhaseSamples(input: {
  phase: HttpLoadPhase;
  targetRps: number;
  plannedRequests: number;
  elapsedMs: number;
  samples: RequestSample[];
}): PhaseSummary {
  const latencies = input.samples
    .map((sample) => sample.latencyMs)
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  const statusCounts: Record<string, number> = {};
  for (const sample of input.samples) {
    const key = sample.statusCode === null ? "network_error" : String(sample.statusCode);
    statusCounts[key] = (statusCounts[key] || 0) + 1;
  }
  const errors = input.samples.filter(
    (sample) => Boolean(sample.errorCode) || sample.statusCode === null || (sample.statusCode ?? 0) >= 400,
  ).length;
  const rateLimited = input.samples.filter((sample) => sample.statusCode === 429).length;
  const safeElapsedMs = input.elapsedMs > 0 ? input.elapsedMs : 1;
  const achievedRps = round((input.samples.length / safeElapsedMs) * 1000);
  const p95 = percentile(latencies, 0.95);

  return {
    phase: input.phase,
    targetRps: round(input.targetRps),
    plannedRequests: input.plannedRequests,
    completedRequests: input.samples.length,
    elapsedMs: round(input.elapsedMs),
    achievedRps,
    p50LatencyMs: percentile(latencies, 0.5),
    p95LatencyMs: p95,
    p99LatencyMs: percentile(latencies, 0.99),
    errors,
    rateLimited,
    statusCounts: Object.fromEntries(Object.entries(statusCounts).sort(([a], [b]) => a.localeCompare(b))),
    cacheHit: summarizeCacheEvidence(input.samples),
    meetsTarget:
      achievedRps >= input.targetRps &&
      p95 < HTTP_LOAD_MAX_P95_MS &&
      errors === 0 &&
      rateLimited === 0,
  };
}

export function parsePrometheusScalar(text: string, name: string): number | null {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const matcher = new RegExp(
    `^${escaped}(?:\\{[^}]*\\})?\\s+(-?\\d+(?:\\.\\d+)?(?:[eE][+-]?\\d+)?)(?:\\s|$)`,
    "gm",
  );
  let total = 0;
  let found = false;
  let match: RegExpExecArray | null;
  while ((match = matcher.exec(text)) !== null) {
    const value = Number(match[1]);
    if (!Number.isFinite(value)) continue;
    total += value;
    found = true;
  }
  return found ? round(total, 4) : null;
}

export function buildResourceSummary(input: {
  cpu: NodeJS.CpuUsage;
  cpuBefore: NodeJS.CpuUsage;
  memoryBefore: NodeJS.MemoryUsage;
  memoryAfter: NodeJS.MemoryUsage;
  metricsBefore: Record<string, number> | null;
  metricsAfter: Record<string, number> | null;
}): HttpLoadResourceSummary {
  const cpuUserMs = round(((input.cpu.user - input.cpuBefore.user) / 1_000_000) * 1000);
  const cpuSystemMs = round(((input.cpu.system - input.cpuBefore.system) / 1_000_000) * 1000);
  const deltas: ResourceDelta[] = [];

  if (input.metricsBefore && input.metricsAfter) {
    for (const name of Object.keys(input.metricsAfter).sort()) {
      const before = input.metricsBefore[name] ?? 0;
      const after = input.metricsAfter[name];
      deltas.push({ name, before, after, delta: round(after - before, 4) });
    }
  }

  return {
    harness: {
      cpuUserMs,
      cpuSystemMs,
      cpuTotalMs: round(cpuUserMs + cpuSystemMs),
      rssBytesBefore: input.memoryBefore.rss,
      rssBytesAfter: input.memoryAfter.rss,
      rssDeltaBytes: input.memoryAfter.rss - input.memoryBefore.rss,
      heapUsedBytesBefore: input.memoryBefore.heapUsed,
      heapUsedBytesAfter: input.memoryAfter.heapUsed,
      heapDeltaBytes: input.memoryAfter.heapUsed - input.memoryBefore.heapUsed,
    },
    serviceMetrics: {
      available: deltas.length > 0,
      deltas,
      note:
        "Service deltas are read from the target /metrics exposition only. No direct database, cache, or provider call is made by the harness.",
    },
  };
}

export function buildHttpLoadReport(input: {
  decision: HttpLoadRunDecision;
  runMode: HttpLoadRunMode;
  runs: HttpLoadReport["runs"];
  resource: HttpLoadResourceSummary | null;
  generatedAt: string;
  timeoutMs: number;
  keyRateLimitPerMinute: number;
  concurrency: number;
}): HttpLoadReport {
  const { decision } = input;
  const runs = Object.values(input.runs) as PhaseSummary[];
  const executed = decision.shouldExecute;
  const overallAchievedRps =
    executed && runs.length > 0 ? round(runs.reduce((total, run) => total + run.achievedRps, 0)) : null;
  const requiredOverallRps = Math.max(HTTP_LOAD_MIN_TARGET_RPS, decision.targetRps);

  return {
    schemaVersion: 1,
    status: executed ? "executed" : "dry_run",
    target: "explicit-isolated-http-only",
    generatedAt: input.generatedAt,
    runMode: input.runMode,
    config: {
      phases: decision.phases,
      targetRps: decision.targetRps,
      durationSeconds: decision.durationSeconds,
      concurrency: input.concurrency,
      routeShare: round(decision.routeTargetRps / Math.max(1, decision.targetRps), 4),
      keyRateLimitPerMinute: input.keyRateLimitPerMinute,
      timeoutMs: input.timeoutMs,
      requiredNonRouteKeys: decision.requiredNonRouteKeys,
      requiredRouteKeys: decision.requiredRouteKeys,
      providedNonRouteKeys: decision.providedNonRouteKeys,
      providedRouteKeys: decision.providedRouteKeys,
    },
    runs: input.runs,
    resource: input.resource,
    overallAchievedRps,
    meetsTarget:
      executed &&
      runs.length === decision.phases.length &&
      overallAchievedRps !== null &&
      overallAchievedRps >= requiredOverallRps &&
      runs.every((run) => run.meetsTarget),
    notes: [
      "Dry-run is the default and performs no HTTP request.",
      "Execution requires MAP_HTTP_LOAD_EXECUTE=true and MAP_HTTP_LOAD_CONFIRM_ISOLATED=true plus an explicit isolated target that does not match protected endpoints.",
      "API key values and target URLs are never written to the report.",
      "Route traffic rotates across supplied keys so a single 60/min route-class key cannot contaminate the measurement.",
      "Cache-busting inputs are used on every request; reported cache hits reflect observed response evidence only.",
      "Overall achieved RPS is the sum of the separately reported phase rates; a single partial phase cannot satisfy the target gate.",
      "Production-representative performance remains unverified until this harness passes on the isolated WS-5 target.",
    ],
  };
}
