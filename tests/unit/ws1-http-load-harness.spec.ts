import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";

import {
  buildHttpLoadReport,
  buildPacerPlan,
  buildRequestSpec,
  computeRequestDeadline,
  dedupeStrings,
  extractCacheEvidence,
  isKnownProtectedHttpHost,
  normalizeHttpUrl,
  parsePrometheusScalar,
  requiredKeysForRps,
  resolveHttpLoadRun,
  selectRotatedKey,
  summarizePhaseSamples,
  type HttpLoadRunDecision,
  type HttpLoadRunInput,
  type PhaseSummary,
  type RequestSample,
} from "../../scripts/ws1-http-load-harness-core";

const ISOLATED_URL = "http://127.0.0.1:8085";
const SERVICE_URL = "http://127.0.0.1:8084";
const NON_ROUTE_KEYS = Array.from({ length: 132 }, (_, index) => `sk_test_non_route_${index}`);
const ROUTE_KEYS = Array.from({ length: 19 }, (_, index) => `sk_test_route_${index}`);

function baseInput(overrides: Partial<HttpLoadRunInput> = {}): HttpLoadRunInput {
  return {
    execute: false,
    confirmIsolated: false,
    baseUrl: "",
    protectedUrls: [],
    apiKeys: [...NON_ROUTE_KEYS],
    routeApiKeys: [...ROUTE_KEYS],
    targetRps: 150,
    durationSeconds: 60,
    concurrency: 64,
    routeShare: 0.125,
    keyRateLimitPerMinute: 600,
    timeoutMs: 10_000,
    runMode: "all",
    ...overrides,
  };
}

function dryRunDecision(): HttpLoadRunDecision {
  return resolveHttpLoadRun(baseInput({ targetRps: 150, durationSeconds: 60 }));
}

describe("WS-1 HTTP load harness — opt-in dry-run and isolation guards", () => {
  it("defaults to dry-run and writes no endpoint or key material into the report", () => {
    const decision = dryRunDecision();
    const report = buildHttpLoadReport({
      decision,
      runMode: "all",
      runs: {},
      resource: null,
      generatedAt: "2026-11-27T12:00:00.000Z",
      timeoutMs: 10_000,
      keyRateLimitPerMinute: 600,
      concurrency: 64,
    });

    expect(decision.shouldExecute).toBe(false);
    expect(report.status).toBe("dry_run");
    expect(report.overallAchievedRps).toBeNull();
    expect(report.meetsTarget).toBe(false);
    expect(report.target).toBe("explicit-isolated-http-only");
    expect(JSON.stringify(report)).not.toContain("http://");
    expect(JSON.stringify(report)).not.toContain("sk_test_");
  });

  it("requires explicit confirmation, a protected list, and target-rate configuration", () => {
    const confirmed = baseInput({
      execute: true,
      confirmIsolated: false,
      baseUrl: ISOLATED_URL,
      protectedUrls: [SERVICE_URL],
    });
    expect(() => resolveHttpLoadRun(confirmed)).toThrow(/confirmation/i);

    expect(() =>
      resolveHttpLoadRun({ ...confirmed, confirmIsolated: true, protectedUrls: [] }),
    ).toThrow(/protected service endpoint/i);

    expect(() =>
      resolveHttpLoadRun({ ...confirmed, confirmIsolated: true, targetRps: 149 }),
    ).toThrow(/at least 150/i);

    expect(() =>
      resolveHttpLoadRun({ ...confirmed, confirmIsolated: true, durationSeconds: 59 }),
    ).toThrow(/at least 60/i);
  });

  it("rejects protected service endpoints and known provider hosts even when confirmed", () => {
    const confirmed = baseInput({
      execute: true,
      confirmIsolated: true,
      baseUrl: SERVICE_URL,
      protectedUrls: [SERVICE_URL],
    });
    expect(() => resolveHttpLoadRun(confirmed)).toThrow(/protected or known service endpoint/i);

    expect(() =>
      resolveHttpLoadRun({
        ...confirmed,
        baseUrl: "https://graphhopper.com/api/1",
        protectedUrls: [SERVICE_URL],
      }),
    ).toThrow(/protected or known service endpoint/i);
  });

  it("allows execution only against a confirmed, explicitly isolated HTTP endpoint", () => {
    const decision = resolveHttpLoadRun(
      baseInput({ execute: true, confirmIsolated: true, baseUrl: ISOLATED_URL, protectedUrls: [SERVICE_URL] }),
    );
    expect(decision.shouldExecute).toBe(true);
    expect(decision.phases).toEqual(["non-route", "route"]);
    expect(decision.nonRouteTargetRps).toBe(131.25);
    expect(decision.routeTargetRps).toBe(18.75);
  });
});

describe("WS-1 HTTP load harness — endpoint rejection details", () => {
  it("compares protected endpoints by host and effective port without leaking URLs", () => {
    expect(
      normalizeHttpUrl("http://127.0.0.1:8084", "target").protocol === "http:",
    ).toBe(true);
    expect(() => normalizeHttpUrl("postgresql://localhost:5432/packman_maps", "target")).toThrow(
      /http:\/\/ or https:\/\//i,
    );
    expect(() => normalizeHttpUrl("http://user:pass@127.0.0.1:8084", "target")).toThrow(
      /embedded credentials/i,
    );

    const protectedCheck = resolveHttpLoadRun(
      baseInput({ execute: true, confirmIsolated: true, baseUrl: ISOLATED_URL, protectedUrls: [SERVICE_URL] }),
    );
    expect(protectedCheck.shouldExecute).toBe(true);
    expect(isKnownProtectedHttpHost("photon.komoot.io")).toBe(true);
    expect(isKnownProtectedHttpHost("api.photon.komoot.io")).toBe(true);
    expect(isKnownProtectedHttpHost("127.0.0.1")).toBe(false);
  });
});

describe("WS-1 HTTP load harness — pacer math", () => {
  it("paces at least 150 requests per second for at least 60 seconds", () => {
    const plan = buildPacerPlan(1_000, 150, 60);
    expect(plan.plannedRequests).toBe(9_000);
    expect(plan.durationMs).toBe(60_000);
    expect(plan.intervalMs).toBeCloseTo(6.6667, 4);
    expect(plan.finalDeadlineMs).toBeLessThanOrEqual(61_000);

    expect(computeRequestDeadline(1_000, 0, 150)).toBe(1_000);
    expect(computeRequestDeadline(1_000, 150, 150)).toBe(2_000);
  });

  it("keeps route and non-route pacer plans separate", () => {
    const routePlan = buildPacerPlan(0, 18.75, 60);
    const nonRoutePlan = buildPacerPlan(0, 131.25, 60);
    expect(routePlan.plannedRequests).toBe(1_125);
    expect(nonRoutePlan.plannedRequests).toBe(7_875);
    expect(routePlan.plannedRequests + nonRoutePlan.plannedRequests).toBe(9_000);
  });
});

describe("WS-1 HTTP load harness — key rotation", () => {
  it("rotates keys round-robin and computes route-key capacity", () => {
    const keys = ["key-a", "key-b", "key-c"];
    expect(selectRotatedKey(keys, 0)).toBe("key-a");
    expect(selectRotatedKey(keys, 2)).toBe("key-c");
    expect(selectRotatedKey(keys, 3)).toBe("key-a");
    expect(selectRotatedKey(keys, 4)).toBe("key-b");
    expect(requiredKeysForRps(18.75, 60, 60)).toBe(19);
    expect(dedupeStrings(["a", "b", "a", "", "b"])).toEqual(["a", "b"]);
  });

  it("blocks route-only execution without enough rotated keys", () => {
    const input = baseInput({
      execute: true,
      confirmIsolated: true,
      baseUrl: ISOLATED_URL,
      protectedUrls: [SERVICE_URL],
      apiKeys: [],
      routeApiKeys: ["sk_test_route_only"],
      runMode: "route",
    });
    expect(() => resolveHttpLoadRun(input)).toThrow(/at least 19 rotated keys/i);

    const valid = resolveHttpLoadRun({
      ...input,
      routeApiKeys: ROUTE_KEYS,
    });
    expect(valid.shouldExecute).toBe(true);
    expect(valid.requiredRouteKeys).toBe(19);
    expect(valid.requiredNonRouteKeys).toBe(0);
  });
});

describe("WS-1 HTTP load harness — cache-busting inputs and report math", () => {
  it("varies request inputs across sequence indices", () => {
    const first = buildRequestSpec("non-route", 0, "run-a");
    const repeatedEndpoint = buildRequestSpec("non-route", 3, "run-a");
    const secondRun = buildRequestSpec("non-route", 0, "run-b");
    const firstRoute = buildRequestSpec("route", 0, "run-a");
    const secondRoute = buildRequestSpec("route", 1, "run-a");

    expect(first.path).toContain("cb=run-a-0");
    expect(first.path).not.toBe(repeatedEndpoint.path);
    expect(first.path).not.toBe(secondRun.path);
    expect(firstRoute.path).toBe("/api/v1/map/route");
    expect(JSON.stringify(firstRoute.body)).not.toBe(JSON.stringify(secondRoute.body));
    expect(JSON.stringify(firstRoute)).not.toContain("sk_test_");
  });

  it("extracts cache evidence only from response metadata", () => {
    expect(
      extractCacheEvidence({ statusCode: 200, bodyText: JSON.stringify({ meta: { cached: true } }) }, "route"),
    ).toBe("hit");
    expect(
      extractCacheEvidence({ statusCode: 200, bodyText: JSON.stringify({ meta: { cached: false } }) }, "autocomplete"),
    ).toBe("miss");
    expect(
      extractCacheEvidence({ statusCode: 200, headers: { "x-tile-cache-status": "hit" } }, "tile"),
    ).toBe("hit");
    expect(extractCacheEvidence({ statusCode: 200, bodyText: "{}" }, "nearby")).toBe("unavailable");
  });

  it("summarizes latency, RPS, errors, 429s, and cache-hit evidence", () => {
    const samples: RequestSample[] = [
      { endpoint: "autocomplete", statusCode: 200, latencyMs: 10, bytes: 100, cacheEvidence: "hit" },
      { endpoint: "nearby", statusCode: 200, latencyMs: 20, bytes: 100, cacheEvidence: "miss" },
      { endpoint: "route", statusCode: 200, latencyMs: 30, bytes: 100, cacheEvidence: "unavailable" },
      { endpoint: "route", statusCode: 429, latencyMs: 40, bytes: 100, cacheEvidence: "unavailable" },
      { endpoint: "route", statusCode: 500, latencyMs: 50, bytes: 100, cacheEvidence: "unavailable" },
    ];
    const summary = summarizePhaseSamples({
      phase: "route",
      targetRps: 5,
      plannedRequests: 5,
      elapsedMs: 1_000,
      samples,
    });

    expect(summary.achievedRps).toBe(5);
    expect(summary.p50LatencyMs).toBe(30);
    expect(summary.p95LatencyMs).toBe(50);
    expect(summary.p99LatencyMs).toBe(50);
    expect(summary.errors).toBe(2);
    expect(summary.rateLimited).toBe(1);
    expect(summary.cacheHit).toMatchObject({ hits: 1, misses: 1, evidenceUnavailable: 3, ratio: 0.5 });
    expect(summary.meetsTarget).toBe(false);
  });

  it("requires both phase summaries and combined RPS for the overall gate", () => {
    const baseSummary: PhaseSummary = summarizePhaseSamples({
      phase: "non-route",
      targetRps: 1,
      plannedRequests: 1,
      elapsedMs: 1_000,
      samples: [{ endpoint: "autocomplete", statusCode: 200, latencyMs: 20, bytes: 100, cacheEvidence: "hit" }],
    });
    const decision: HttpLoadRunDecision = {
      ...dryRunDecision(),
      shouldExecute: true,
      reason: "explicit isolated execution gates enabled",
    };
    const report = buildHttpLoadReport({
      decision,
      runMode: "all",
      runs: {
        nonRoute: { ...baseSummary, targetRps: 131.25, achievedRps: 131.25, meetsTarget: true },
        route: { ...baseSummary, phase: "route", targetRps: 18.75, achievedRps: 18.75, meetsTarget: true },
      },
      resource: null,
      generatedAt: "2026-11-27T12:00:00.000Z",
      timeoutMs: 10_000,
      keyRateLimitPerMinute: 600,
      concurrency: 64,
    });

    expect(report.status).toBe("executed");
    expect(report.overallAchievedRps).toBe(150);
    expect(report.meetsTarget).toBe(true);
  });

  it("parses service metrics without matching similarly named series", () => {
    const text = [
      'map_http_requests{status="200"} 3',
      'map_http_requests{status="429"} 2',
      "map_http_requests_total 999",
      "map_http_request_duration_ms_count 5",
      "map_http_request_duration_ms_sum 125",
      "map_metrics_registry_dropped_series 0",
    ].join("\n");

    expect(parsePrometheusScalar(text, "map_http_requests")).toBe(5);
    expect(parsePrometheusScalar(text, "map_http_request_duration_ms_count")).toBe(5);
    expect(parsePrometheusScalar(text, "map_metrics_registry_dropped_series")).toBe(0);
    expect(parsePrometheusScalar(text, "missing_metric")).toBeNull();
  });
});

describe("WS-1 HTTP load harness — checked-in command and env contract", () => {
  it("declares the opt-in command and env flags without adding dependencies", () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
      dependencies: Record<string, string>;
      devDependencies: Record<string, string>;
    };
    expect(packageJson.scripts["geo:http:load"]).toContain("scripts/ws1-http-load-harness.ts");

    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    for (const key of [
      "MAP_HTTP_LOAD_EXECUTE",
      "MAP_HTTP_LOAD_CONFIRM_ISOLATED",
      "MAP_HTTP_LOAD_BASE_URL",
      "MAP_HTTP_LOAD_PROTECTED_URLS",
      "MAP_HTTP_LOAD_API_KEYS",
      "MAP_HTTP_LOAD_ROUTE_API_KEYS",
      "MAP_HTTP_LOAD_TARGET_RPS",
      "MAP_HTTP_LOAD_DURATION_SECONDS",
      "MAP_HTTP_LOAD_CONCURRENCY",
      "MAP_HTTP_LOAD_ROUTE_SHARE",
      "MAP_HTTP_LOAD_KEY_RATE_LIMIT",
      "MAP_HTTP_LOAD_TIMEOUT_MS",
      "MAP_HTTP_LOAD_METRICS_PATH",
      "MAP_HTTP_LOAD_RUN",
    ]) {
      expect(envExample).toContain(`${key}=`);
    }

    expect(packageJson.dependencies.autocannon).toBeUndefined();
    expect(packageJson.devDependencies.autocannon).toBeUndefined();
  });
});
