import fs from "fs";
import http from "http";
import https from "https";
import path from "path";
import { randomBytes } from "crypto";

import {
  DEFAULT_CONCURRENCY,
  DEFAULT_DURATION_SECONDS,
  DEFAULT_KEY_RATE_LIMIT_PER_MINUTE,
  DEFAULT_METRICS_PATH,
  DEFAULT_ROUTE_SHARE,
  DEFAULT_TARGET_RPS,
  DEFAULT_TIMEOUT_MS,
  buildHttpLoadReport,
  buildPacerPlan,
  buildRequestSpec,
  buildResourceSummary,
  computeRequestDeadline,
  dedupeStrings,
  extractCacheEvidence,
  normalizeHttpUrl,
  parsePrometheusScalar,
  resolveHttpLoadRun,
  selectRotatedKey,
  summarizePhaseSamples,
  type HttpLoadPhase,
  type HttpLoadReport,
  type HttpLoadRunMode,
  type HttpLoadRunInput,
  type RequestSample,
} from "./ws1-http-load-harness-core";

const REPORT_DIR = path.resolve(process.cwd(), "var", "reports", "performance");
const MAX_RESPONSE_BYTES = 4 * 1024 * 1024;
const SERVICE_METRIC_NAMES = [
  "map_http_requests",
  "map_http_request_duration_ms_count",
  "map_http_request_duration_ms_sum",
  "map_metrics_registry_dropped_series",
] as const;

interface RequestSpecLike {
  name: string;
  method: "GET" | "POST";
  path: string;
  body?: Record<string, unknown>;
}

interface RawHttpResponse {
  statusCode: number;
  headers: Record<string, string>;
  bodyText: string;
  bytes: number;
  truncated: boolean;
}

function envBoolean(name: string): boolean {
  return process.env[name]?.trim().toLowerCase() === "true";
}

function envNumber(name: string, fallback: number, min?: number, max?: number): number {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) throw new Error(`${name} must be a number`);
  if (min !== undefined && value < min) throw new Error(`${name} must be at least ${min}`);
  if (max !== undefined && value > max) throw new Error(`${name} must be at most ${max}`);
  return value;
}

function envList(name: string): string[] {
  return dedupeStrings((process.env[name] || "").split(/[\n,]/));
}

function protectedUrlsFromEnv(): string[] {
  return dedupeStrings([
    ...envList("MAP_HTTP_LOAD_PROTECTED_URLS"),
    process.env.NEXT_PUBLIC_MAP_API_URL || "",
    process.env.OSRM_BASE_URL || "",
    process.env.GGRAPHHOPPER_BASE_URL || "",
    process.env.PHOTON_BASE_URL || "",
    process.env.NOMINATIM_BASE_URL || "",
  ]);
}

function buildHeaders(spec: RequestSpecLike, apiKey: string | undefined, runNonce: string): Record<string, string> {
  const headers: Record<string, string> = {
    accept: spec.name === "metrics" ? "text/plain, application/json;q=0.5" : "application/json",
    connection: "close",
    "user-agent": "ws1-http-load-harness/1",
    "x-ws1-run-id": runNonce,
  };
  if (spec.method === "POST") headers["content-type"] = "application/json";
  if (apiKey) headers["x-api-key"] = apiKey;

  const serializedBody = spec.body ? JSON.stringify(spec.body) : undefined;
  if (serializedBody) headers["content-length"] = Buffer.byteLength(serializedBody).toString();
  return headers;
}

function resolveRequestUrl(baseUrl: string, specPath: string): URL {
  const base = normalizeHttpUrl(baseUrl, "HTTP load target");
  const prefix = base.pathname.replace(/\/+$/, "");
  return new URL(`${prefix}${specPath}`, base.origin);
}

function issueRequest(
  url: URL,
  spec: RequestSpecLike,
  apiKey: string | undefined,
  timeoutMs: number,
  runNonce: string,
): Promise<RawHttpResponse> {
  return new Promise((resolve, reject) => {
    const serializedBody = spec.body ? JSON.stringify(spec.body) : undefined;
    const headers = buildHeaders(spec, apiKey, runNonce);
    const client = url.protocol === "https:" ? https : http;

    const req = client.request(
      url,
      { method: spec.method, headers, agent: false },
      (res) => {
        const chunks: Buffer[] = [];
        let bytes = 0;
        let truncated = false;

        res.on("data", (chunk: Buffer) => {
          bytes += chunk.length;
          if (bytes <= MAX_RESPONSE_BYTES) chunks.push(chunk);
          else truncated = true;
        });
        res.on("end", () => {
          const responseHeaders: Record<string, string> = {};
          for (const [key, value] of Object.entries(res.headers)) {
            if (typeof value === "string") responseHeaders[key] = value;
            else if (Array.isArray(value)) responseHeaders[key] = value.join(",");
          }
          resolve({
            statusCode: res.statusCode ?? 0,
            headers: responseHeaders,
            bodyText: Buffer.concat(chunks).toString("utf8"),
            bytes,
            truncated,
          });
        });
        res.on("error", reject);
      },
    );

    req.setTimeout(timeoutMs, () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    if (serializedBody) req.write(serializedBody);
    req.end();
  });
}

function errorCodeOf(error: unknown): string {
  if (error && typeof error === "object") {
    const code = String((error as { code?: unknown }).code || "");
    if (code === "ETIMEDOUT" || code === "ECONNABORTED") return "timeout";
    if (code) return "network_error";
  }
  if (error instanceof Error && error.message === "timeout") return "timeout";
  return "network_error";
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function fetchServiceMetrics(
  baseUrl: string,
  metricsPath: string,
  timeoutMs: number,
  runNonce: string,
): Promise<Record<string, number> | null> {
  if (!metricsPath.trim()) return null;
  const spec: RequestSpecLike = { name: "metrics", method: "GET", path: metricsPath };
  try {
    const response = await issueRequest(resolveRequestUrl(baseUrl, metricsPath), spec, undefined, timeoutMs, runNonce);
    if (response.statusCode >= 400) return null;
    const snapshot: Record<string, number> = {};
    for (const name of SERVICE_METRIC_NAMES) {
      const value = parsePrometheusScalar(response.bodyText, name);
      if (value !== null) snapshot[name] = value;
    }
    return Object.keys(snapshot).length > 0 ? snapshot : null;
  } catch {
    return null;
  }
}

interface RunPhaseInput {
  baseUrl: string;
  phase: HttpLoadPhase;
  targetRps: number;
  durationSeconds: number;
  concurrency: number;
  timeoutMs: number;
  apiKeys: string[];
  routeApiKeys: string[];
  runNonce: string;
}

async function runPhase(input: RunPhaseInput) {
  const startedAt = Date.now();
  const plan = buildPacerPlan(startedAt, input.targetRps, input.durationSeconds);
  const samples: RequestSample[] = [];
  const keys = input.phase === "route" ? input.routeApiKeys : input.apiKeys;
  let nextIndex = 0;

  const worker = async (): Promise<void> => {
    for (;;) {
      const index = nextIndex++;
      if (index >= plan.plannedRequests) return;

      const deadline = computeRequestDeadline(startedAt, index, input.targetRps);
      const waitMs = deadline - Date.now();
      if (waitMs > 0) await delay(waitMs);

      const spec = buildRequestSpec(input.phase, index, input.runNonce);
      const requestStartedAt = Date.now();
      try {
        const response = await issueRequest(
          resolveRequestUrl(input.baseUrl, spec.path),
          spec,
          selectRotatedKey(keys, index),
          input.timeoutMs,
          input.runNonce,
        );
        samples.push({
          endpoint: spec.name,
          statusCode: response.statusCode,
          latencyMs: Date.now() - requestStartedAt,
          bytes: response.bytes,
          cacheEvidence: extractCacheEvidence(response, spec.name),
        });
      } catch (error) {
        samples.push({
          endpoint: spec.name,
          statusCode: null,
          latencyMs: Date.now() - requestStartedAt,
          bytes: 0,
          errorCode: errorCodeOf(error),
          cacheEvidence: "unavailable",
        });
      }
    }
  };

  const workerCount = Math.min(input.concurrency, plan.plannedRequests);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  return summarizePhaseSamples({
    phase: input.phase,
    targetRps: input.targetRps,
    plannedRequests: plan.plannedRequests,
    elapsedMs: Date.now() - startedAt,
    samples,
  });
}

function readRunInput(): HttpLoadRunInput {
  return {
    execute: envBoolean("MAP_HTTP_LOAD_EXECUTE"),
    confirmIsolated: envBoolean("MAP_HTTP_LOAD_CONFIRM_ISOLATED"),
    baseUrl: process.env.MAP_HTTP_LOAD_BASE_URL?.trim() || "",
    protectedUrls: protectedUrlsFromEnv(),
    apiKeys: envList("MAP_HTTP_LOAD_API_KEYS"),
    routeApiKeys: envList("MAP_HTTP_LOAD_ROUTE_API_KEYS"),
    targetRps: envNumber("MAP_HTTP_LOAD_TARGET_RPS", DEFAULT_TARGET_RPS),
    durationSeconds: envNumber("MAP_HTTP_LOAD_DURATION_SECONDS", DEFAULT_DURATION_SECONDS),
    concurrency: envNumber("MAP_HTTP_LOAD_CONCURRENCY", DEFAULT_CONCURRENCY),
    routeShare: envNumber("MAP_HTTP_LOAD_ROUTE_SHARE", DEFAULT_ROUTE_SHARE, 0, 1),
    keyRateLimitPerMinute: envNumber(
      "MAP_HTTP_LOAD_KEY_RATE_LIMIT",
      DEFAULT_KEY_RATE_LIMIT_PER_MINUTE,
      1,
    ),
    timeoutMs: envNumber("MAP_HTTP_LOAD_TIMEOUT_MS", DEFAULT_TIMEOUT_MS, 1),
    runMode: process.env.MAP_HTTP_LOAD_RUN?.trim() || "all",
  };
}

async function main(): Promise<void> {
  const input = readRunInput();
  const decision = resolveHttpLoadRun(input);
  const runMode = decision.phases.length === 2 ? "all" : decision.phases[0] as HttpLoadRunMode;
  const runs: HttpLoadReport["runs"] = {};
  let resource: HttpLoadReport["resource"] = null;

  if (decision.shouldExecute) {
    const runNonce = `${Date.now().toString(36)}-${randomBytes(4).toString("hex")}`;
    const metricsPath = process.env.MAP_HTTP_LOAD_METRICS_PATH?.trim() || DEFAULT_METRICS_PATH;
    const cpuBefore = process.cpuUsage();
    const memoryBefore = process.memoryUsage();
    const metricsBefore = await fetchServiceMetrics(input.baseUrl, metricsPath, input.timeoutMs, runNonce);

    if (decision.phases.includes("non-route")) {
      runs.nonRoute = await runPhase({
        baseUrl: input.baseUrl,
        phase: "non-route",
        targetRps: decision.nonRouteTargetRps,
        durationSeconds: input.durationSeconds,
        concurrency: input.concurrency,
        timeoutMs: input.timeoutMs,
        apiKeys: dedupeStrings(input.apiKeys),
        routeApiKeys: dedupeStrings(input.routeApiKeys),
        runNonce,
      });
    }
    if (decision.phases.includes("route")) {
      runs.route = await runPhase({
        baseUrl: input.baseUrl,
        phase: "route",
        targetRps: decision.routeTargetRps,
        durationSeconds: input.durationSeconds,
        concurrency: input.concurrency,
        timeoutMs: input.timeoutMs,
        apiKeys: dedupeStrings(input.apiKeys),
        routeApiKeys: dedupeStrings(input.routeApiKeys),
        runNonce,
      });
    }

    const metricsAfter = await fetchServiceMetrics(input.baseUrl, metricsPath, input.timeoutMs, runNonce);
    resource = buildResourceSummary({
      cpu: process.cpuUsage(),
      cpuBefore,
      memoryBefore,
      memoryAfter: process.memoryUsage(),
      metricsBefore,
      metricsAfter,
    });
  }

  const report = buildHttpLoadReport({
    decision,
    runMode,
    runs,
    resource,
    generatedAt: new Date().toISOString(),
    timeoutMs: input.timeoutMs,
    keyRateLimitPerMinute: input.keyRateLimitPerMinute,
    concurrency: input.concurrency,
  });

  if (decision.shouldExecute) {
    fs.mkdirSync(REPORT_DIR, { recursive: true });
    const stamp = report.generatedAt.replace(/[:.]/g, "-");
    const reportPath = path.join(REPORT_DIR, `ws1-http-load-${stamp}.json`);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ...report, reportPath: path.relative(process.cwd(), reportPath) }, null, 2));
    return;
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((error) => {
  console.error(
    JSON.stringify(
      {
        level: "error",
        context: "ws1-http-load-harness",
        message: error instanceof Error ? error.message : String(error),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
