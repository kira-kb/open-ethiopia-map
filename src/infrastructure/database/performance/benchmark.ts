import { assertIsolatedPerformanceTarget } from "./isolation";

export const BENCHMARK_CONCURRENCY_LEVELS = [1, 4, 16, 32] as const;
export const BENCHMARK_OPERATIONS_PER_LEVEL = 40;

export interface BenchmarkRunInput {
  execute: boolean;
  confirmIsolated: boolean;
  databaseUrl: string;
  redisUrl: string;
  protectedDatabaseUrl: string;
  protectedRedisUrl: string;
}

export interface BenchmarkRunDecision {
  shouldExecute: boolean;
  reason: string;
}

export function resolveBenchmarkRun(input: BenchmarkRunInput): BenchmarkRunDecision {
  if (!input.execute) {
    return { shouldExecute: false, reason: "dry-run: no database, cache, or provider calls made" };
  }
  assertIsolatedPerformanceTarget({
    kind: "postgres",
    label: "Benchmark harness database",
    targetUrl: input.databaseUrl,
    protectedUrl: input.protectedDatabaseUrl,
    confirmIsolated: input.confirmIsolated,
  });
  assertIsolatedPerformanceTarget({
    kind: "redis",
    label: "Benchmark harness cache",
    targetUrl: input.redisUrl,
    protectedUrl: input.protectedRedisUrl,
    confirmIsolated: input.confirmIsolated,
  });
  return { shouldExecute: true, reason: "explicit isolated execution gates enabled" };
}

export interface BenchmarkSampleInput {
  concurrency: number;
  elapsedMs: number;
  latencyMs: number[];
  failures: number;
}

export interface BenchmarkConcurrencySummary {
  concurrency: number;
  operations: number;
  failures: number;
  elapsedMs: number;
  avgLatencyMs: number;
  p95LatencyMs: number;
  operationsPerSecond: number;
}

function round(value: number): number {
  return Math.round(value * 100) / 100;
}

export function summarizeBenchmarkSamples(input: BenchmarkSampleInput): BenchmarkConcurrencySummary {
  const latencies = input.latencyMs
    .filter((value) => Number.isFinite(value) && value >= 0)
    .sort((a, b) => a - b);
  const operations = latencies.length;
  const total = latencies.reduce((sum, value) => sum + value, 0);
  const p95Index = operations === 0 ? 0 : Math.min(operations - 1, Math.ceil(operations * 0.95) - 1);
  const safeElapsedMs = input.elapsedMs > 0 ? input.elapsedMs : 1;

  return {
    concurrency: input.concurrency,
    operations,
    failures: Math.max(0, Math.floor(input.failures)),
    elapsedMs: round(input.elapsedMs),
    avgLatencyMs: operations === 0 ? 0 : round(total / operations),
    p95LatencyMs: operations === 0 ? 0 : round(latencies[p95Index]),
    operationsPerSecond: round((operations / safeElapsedMs) * 1000),
  };
}

export interface BenchmarkReport {
  schemaVersion: 1;
  status: "dry_run" | "executed";
  decision: BenchmarkRunDecision;
  target: "isolated-only";
  concurrencyLevels: number[];
  operationsPerLevel: number;
  database: BenchmarkConcurrencySummary[];
  redis: BenchmarkConcurrencySummary[];
  notes: string[];
  generatedAt: string;
}

export function buildBenchmarkReport(
  decision: BenchmarkRunDecision,
  database: BenchmarkConcurrencySummary[],
  redis: BenchmarkConcurrencySummary[],
  generatedAt: string,
): BenchmarkReport {
  return {
    schemaVersion: 1,
    status: decision.shouldExecute ? "executed" : "dry_run",
    decision,
    target: "isolated-only",
    concurrencyLevels: [...BENCHMARK_CONCURRENCY_LEVELS],
    operationsPerLevel: BENCHMARK_OPERATIONS_PER_LEVEL,
    database: database.slice(0, BENCHMARK_CONCURRENCY_LEVELS.length),
    redis: redis.slice(0, BENCHMARK_CONCURRENCY_LEVELS.length),
    notes: [
      "No route-provider calls are made by this harness.",
      "Production database and cache URLs are never accepted as targets.",
      "Single-process results are evidence for the isolated target only; 150 RPS remains unvalidated unless executed against a production-representative isolated environment.",
    ],
    generatedAt,
  };
}
