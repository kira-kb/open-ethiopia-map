import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { PlanRouteUseCase } from "../../src/application/use-cases/plan-route.use-case";
import { SearchPipeline } from "../../src/application/use-cases/search-pipeline";
import { PackManRoute } from "../../src/domain/entities";
import type {
  ICache,
  IEventBus,
  IMetricsRegistry,
  IRouteProvider,
  ISearchSource,
  Logger,
  RouteRequest,
  SearchSourceQuery,
} from "../../src/domain/interfaces";
import { Coordinates, Distance, Duration } from "../../src/domain/value-objects";
import {
  buildQueryPlanReport,
  QUERY_PLANS,
  resolveQueryPlanRun,
  summarizeExplainPlan,
} from "../../src/infrastructure/database/performance/query-plan";
import {
  buildBenchmarkReport,
  resolveBenchmarkRun,
  summarizeBenchmarkSamples,
} from "../../src/infrastructure/database/performance/benchmark";

const PROTECTED_POSTGRES = "postgresql://user:pass@localhost:5432/packman_maps";
const ISOLATED_POSTGRES = "postgresql://user:pass@127.0.0.1:5433/plan_rehearsal";
const PROTECTED_REDIS = "redis://localhost:6379/0";
const ISOLATED_REDIS = "redis://127.0.0.1:6380/1";

describe("Gazetteer Phase 6 — opt-in query-plan harness", () => {
  it("defaults to dry-run without validating or connecting", () => {
    const decision = resolveQueryPlanRun({
      execute: false,
      confirmIsolated: false,
      targetUrl: "",
      protectedUrl: "",
    });
    const report = buildQueryPlanReport(decision, [], "2026-11-27T12:00:00.000Z");

    expect(decision.shouldExecute).toBe(false);
    expect(report.status).toBe("dry_run");
    expect(report.queries.map((query) => query.name)).toEqual(
      QUERY_PLANS.map((query) => query.name),
    );
    expect(JSON.stringify(report)).not.toContain("postgresql://");
    expect(JSON.stringify(report)).not.toContain("MAP_QUERY_PLAN_DATABASE_URL");
  });

  it("refuses a production endpoint even with explicit confirmation", () => {
    expect(() => resolveQueryPlanRun({
      execute: true,
      confirmIsolated: true,
      targetUrl: PROTECTED_POSTGRES,
      protectedUrl: PROTECTED_POSTGRES,
    })).toThrow(/isolated/i);
  });

  it("allows execution only with a confirmed isolated target", () => {
    const decision = resolveQueryPlanRun({
      execute: true,
      confirmIsolated: true,
      targetUrl: ISOLATED_POSTGRES,
      protectedUrl: PROTECTED_POSTGRES,
    });
    expect(decision.shouldExecute).toBe(true);
  });

  it("summarizes bounded EXPLAIN evidence without retaining raw rows", () => {
    const summary = summarizeExplainPlan([{
      Plan: {
        "Node Type": "Index Scan",
        "Index Name": "Place_lower_displayName_trgm_idx",
        "Plan Rows": 12,
        "Total Cost": 34.5,
        Plans: [{
          "Node Type": "Bitmap Heap Scan",
          "Index Name": "Place_fts_idx",
        }],
      },
    }]);

    expect(summary.nodeTypes).toEqual(["Bitmap Heap Scan", "Index Scan"]);
    expect(summary.indexNames).toEqual(["Place_fts_idx", "Place_lower_displayName_trgm_idx"]);
    expect(summary.estimatedRows).toBe(12);
    expect(summary.totalCost).toBe(34.5);
  });
});

describe("Gazetteer Phase 6 — opt-in benchmark harness", () => {
  const isolatedInput = {
    execute: true,
    confirmIsolated: true,
    databaseUrl: ISOLATED_POSTGRES,
    redisUrl: ISOLATED_REDIS,
    protectedDatabaseUrl: PROTECTED_POSTGRES,
    protectedRedisUrl: PROTECTED_REDIS,
  };

  it("defaults to dry-run and never reports a throughput target as met", () => {
    const decision = resolveBenchmarkRun({
      ...isolatedInput,
      execute: false,
    });
    const report = buildBenchmarkReport(decision, [], [], "2026-11-27T12:00:00.000Z");

    expect(report.status).toBe("dry_run");
    expect(report.concurrencyLevels).toEqual([1, 4, 16, 32]);
    expect(report.notes.join(" ")).toMatch(/150 RPS remains unvalidated/i);
    expect(JSON.stringify(report)).not.toContain("redis://");
    expect(JSON.stringify(report)).not.toContain("postgresql://");
  });

  it("refuses a target that matches the protected database or cache", () => {
    expect(() => resolveBenchmarkRun({
      ...isolatedInput,
      databaseUrl: PROTECTED_POSTGRES,
    })).toThrow(/isolated/i);
    expect(() => resolveBenchmarkRun({
      ...isolatedInput,
      redisUrl: PROTECTED_REDIS,
    })).toThrow(/isolated/i);
  });

  it("requires explicit confirmation for isolated database and cache targets", () => {
    expect(() => resolveBenchmarkRun({
      ...isolatedInput,
      confirmIsolated: false,
    })).toThrow(/confirmation/i);
    expect(resolveBenchmarkRun(isolatedInput).shouldExecute).toBe(true);
  });

  it("summarizes latency samples with a bounded p95 and operation rate", () => {
    const summary = summarizeBenchmarkSamples({
      concurrency: 4,
      elapsedMs: 100,
      latencyMs: [10, 20, 30, 40],
      failures: 0,
    });
    expect(summary).toEqual({
      concurrency: 4,
      operations: 4,
      failures: 0,
      elapsedMs: 100,
      avgLatencyMs: 25,
      p95LatencyMs: 40,
      operationsPerSecond: 40,
    });
  });

  it("declares the harness commands and gates in package.json and .env.example", () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts["geo:query-plan"]).toContain("scripts/geo-query-plan.ts");
    expect(packageJson.scripts["geo:perf:benchmark"]).toContain("scripts/geo-performance-benchmark.ts");

    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    for (const key of [
      "MAP_DATABASE_STATEMENT_TIMEOUT_MS",
      "MAP_IMPORT_MAX_CONCURRENCY",
      "MAP_QUERY_PLAN_EXECUTE",
      "MAP_QUERY_PLAN_CONFIRM_ISOLATED",
      "MAP_QUERY_PLAN_DATABASE_URL",
      "MAP_PERF_BENCH_EXECUTE",
      "MAP_PERF_BENCH_CONFIRM_ISOLATED",
      "MAP_PERF_BENCH_DATABASE_URL",
      "MAP_PERF_BENCH_REDIS_URL",
    ]) {
      expect(envExample).toContain(`${key}=`);
    }
  });
});

describe("Gazetteer Phase 8 — synthetic coexistence check", () => {
  it("runs autocomplete and route planning together with injected fakes only", async () => {
    const store = new Map<string, unknown>();
    const cache = {
      async get<T>(key: string): Promise<T | null> {
        return store.has(key) ? (store.get(key) as T) : null;
      },
      async mget<T>(keys: string[]): Promise<Array<T | null>> {
        return keys.map((key) => (store.has(key) ? (store.get(key) as T) : null));
      },
      async set<T>(key: string, value: T): Promise<void> {
        store.set(key, value);
      },
      async del(key: string): Promise<void> {
        store.delete(key);
      },
      async delPattern(): Promise<number> {
        return 0;
      },
      async exists(key: string): Promise<boolean> {
        return store.has(key);
      },
      async increment(key: string): Promise<number> {
        const next = Number(store.get(key) || 0) + 1;
        store.set(key, next);
        return next;
      },
      async getAndSet<T>(key: string, factory: () => Promise<T>): Promise<T> {
        const cached = await cache.get<T>(key);
        if (cached) return cached;
        const value = await factory();
        await cache.set(key, value);
        return value;
      },
    } as unknown as ICache;
    const logger = {
      info() {},
      warn() {},
      error() {},
      debug() {},
    } as unknown as Logger;
    const metrics = {
      incrementCounter() {},
      observeHistogram() {},
      setGauge() {},
      async timing<T>(_name: string, fn: () => Promise<T>): Promise<T> {
        return fn();
      },
    } as unknown as IMetricsRegistry;
    const eventBus = {
      async publish() {},
      subscribe() {},
      unsubscribe() {},
    } as unknown as IEventBus;

    class FakeSearchSource implements ISearchSource {
      readonly priority = 10;
      readonly calls: SearchSourceQuery[] = [];

      async search(query: SearchSourceQuery) {
        this.calls.push(query);
        return [{
          id: "bole",
          title: "Bole",
          latitude: 9.005,
          longitude: 38.76,
          source: "PACKMAN",
          score: 0.9,
        }];
      }
    }

    class FakeRouteProvider implements IRouteProvider {
      readonly name = "in-process-fake";
      readonly profiles: string[] = [];

      async route(request: RouteRequest) {
        this.profiles.push(request.profile);
        return {
          provider: this.name,
          routes: [new PackManRoute(
            "fake-route",
            {
              type: "LineString" as const,
              coordinates: [[38.76, 9.005], [38.761, 9.006]],
            },
            new Distance(500, "m"),
            new Duration(120, "s"),
            [{
              index: 0,
              coordinates: new Coordinates(9.005, 38.76),
              snapDistance: 0,
            }],
            this.name,
          )],
        };
      }
    }

    const source = new FakeSearchSource();
    const provider = new FakeRouteProvider();
    const pipeline = new SearchPipeline([source], cache, logger);
    const planRoute = new PlanRouteUseCase(
      provider,
      cache,
      logger,
      metrics,
      eventBus,
      { enhance: (route: PackManRoute) => ({ route }) } as never,
      { validateProfileForRegion: () => ({ isLegalProfile: true, city: "Addis Ababa" }) } as never,
      {
        checkRouteRestrictions: () => ({
          isBlocked: false,
          hasRestrictions: false,
          violatingZones: [],
        }),
      } as never,
    );

    const [search, route] = await Promise.all([
      pipeline.executeCached({ query: "bole", limit: 5, tenantId: "tenant-1" }),
      planRoute.execute({
        origin: { lat: 9.005, lng: 38.76 },
        destination: { lat: 9.006, lng: 38.761 },
        profile: "driving",
        tenantId: "tenant-1",
      }),
    ]);

    expect(search.results.map((result) => result.id)).toContain("bole");
    expect(route.routes).toHaveLength(1);
    expect(route.cached).toBe(false);
    expect(source.calls).toHaveLength(1);
    expect(provider.profiles).toEqual(["driving"]);
    expect(store.size).toBeGreaterThan(0);
    expect(JSON.stringify({ search, route })).not.toMatch(/postgres(ql)?:\/\/|redis:\/\/|https?:\/\//);
  });
});
