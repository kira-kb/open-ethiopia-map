import fs from "fs";
import path from "path";
import { Pool } from "pg";

import { config } from "../src/infrastructure/config";
import {
  BENCHMARK_CONCURRENCY_LEVELS,
  BENCHMARK_OPERATIONS_PER_LEVEL,
  buildBenchmarkReport,
  resolveBenchmarkRun,
  summarizeBenchmarkSamples,
  type BenchmarkConcurrencySummary,
} from "../src/infrastructure/database/performance/benchmark";
import { assertWithinRoot, safeSegment } from "../src/infrastructure/geodata/path-utils";

const REPORT_ROOT = path.resolve(process.cwd(), "var", "reports", "performance");
const POSTGRES_PROBE = `SELECT 1 AS ok FROM "Place" WHERE $1::text = $1::text LIMIT 1`;

async function runParallelOperations(
  concurrency: number,
  operation: () => Promise<void>,
): Promise<{ latencyMs: number[]; failures: number; elapsedMs: number }> {
  const latencyMs: number[] = [];
  let failures = 0;
  let completed = 0;
  const startedAt = performance.now();

  const worker = async (): Promise<void> => {
    while (completed < BENCHMARK_OPERATIONS_PER_LEVEL) {
      const index = completed++;
      const operationStartedAt = performance.now();
      try {
        await operation();
        latencyMs.push(performance.now() - operationStartedAt);
      } catch {
        failures++;
      }
      if (index >= BENCHMARK_OPERATIONS_PER_LEVEL) break;
    }
  };

  await Promise.all(Array.from({ length: concurrency }, () => worker()));
  return { latencyMs, failures, elapsedMs: performance.now() - startedAt };
}

async function main(): Promise<void> {
  const decision = resolveBenchmarkRun({
    execute: process.env.MAP_PERF_BENCH_EXECUTE === "true",
    confirmIsolated: process.env.MAP_PERF_BENCH_CONFIRM_ISOLATED === "true",
    databaseUrl: process.env.MAP_PERF_BENCH_DATABASE_URL?.trim() || "",
    redisUrl: process.env.MAP_PERF_BENCH_REDIS_URL?.trim() || "",
    protectedDatabaseUrl: config.database.url,
    protectedRedisUrl: config.redis.url,
  });

  const database: BenchmarkConcurrencySummary[] = [];
  const redis: BenchmarkConcurrencySummary[] = [];

  if (decision.shouldExecute) {
    const targetDatabaseUrl = process.env.MAP_PERF_BENCH_DATABASE_URL!.trim();
    const targetRedisUrl = process.env.MAP_PERF_BENCH_REDIS_URL!.trim();
    const pool = new Pool({
      connectionString: targetDatabaseUrl,
      max: Math.max(...BENCHMARK_CONCURRENCY_LEVELS),
      connectionTimeoutMillis: 5000,
      statement_timeout: config.database.statementTimeoutMs,
    });
    const Redis = require("ioredis").default;
    const client = new Redis(targetRedisUrl, {
      lazyConnect: true,
      connectTimeout: config.redis.connectTimeoutMs,
      commandTimeout: config.redis.commandTimeoutMs,
      maxRetriesPerRequest: 1,
    });

    try {
      await client.connect();
      for (const concurrency of BENCHMARK_CONCURRENCY_LEVELS) {
        const dbSample = await runParallelOperations(concurrency, async () => {
          await pool.query(POSTGRES_PROBE, ["isolated-probe"]);
        });
        database.push(summarizeBenchmarkSamples({ concurrency, ...dbSample }));

        const benchmarkKey = `map:perf:bench:${Date.now()}:${concurrency}`;
        await client.set(benchmarkKey, "1", "EX", 60);
        try {
          const redisSample = await runParallelOperations(concurrency, async () => {
            await client.get(benchmarkKey);
          });
          redis.push(summarizeBenchmarkSamples({ concurrency, ...redisSample }));
        } finally {
          await client.del(benchmarkKey);
        }
      }
    } finally {
      await client.quit().catch(() => undefined);
      await pool.end();
    }
  }

  const report = buildBenchmarkReport(
    decision,
    database,
    redis,
    new Date().toISOString(),
  );

  if (decision.shouldExecute) {
    fs.mkdirSync(REPORT_ROOT, { recursive: true });
    const reportPath = path.join(
      REPORT_ROOT,
      `benchmark-${safeSegment(String(Date.now()), "timestamp")}.json`,
    );
    assertWithinRoot(REPORT_ROOT, reportPath);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({ ...report, reportPath: path.relative(process.cwd(), reportPath) }, null, 2));
    return;
  }

  console.log(JSON.stringify(report, null, 2));
}

main().catch((err) => {
  console.error(
    JSON.stringify(
      {
        level: "error",
        context: "geo-performance-benchmark",
        message: err instanceof Error ? err.message : String(err),
      },
      null,
      2,
    ),
  );
  process.exitCode = 1;
});
