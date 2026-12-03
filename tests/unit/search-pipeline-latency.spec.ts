import { describe, expect, it, vi } from "vitest";

import { SearchPipeline } from "../../src/application/use-cases/search-pipeline";
import type { SearchResult } from "../../src/domain/entities";
import type { ICache, Logger } from "../../src/domain/interfaces";
import type { ISearchSource } from "../../src/domain/interfaces/search-source.interface";

const logger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
} as unknown as Logger;

function memoryCache(): ICache {
  const store = new Map<string, unknown>();
  return {
    async get<T>(key: string): Promise<T | null> {
      return (store.get(key) as T | undefined) ?? null;
    },
    async set<T>(key: string, value: T): Promise<void> {
      store.set(key, value);
    },
    async del(): Promise<void> {},
    async delPattern(): Promise<void> {},
  } as ICache;
}

function result(id: string): SearchResult {
  return {
    id,
    title: `Bole ${id}`,
    latitude: 9.0,
    longitude: 38.75,
    source: "GAZETTEER",
    score: 0.9,
  };
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("autocomplete source latency controls", () => {
  it("runs local sources concurrently instead of adding their latencies", async () => {
    const slowSource = (id: string): ISearchSource => ({
      priority: 50,
      timeoutMs: 1000,
      search: async () => {
        await delay(120);
        return [result(id)];
      },
    });

    const pipeline = new SearchPipeline(
      [slowSource("a"), slowSource("b")],
      memoryCache(),
      logger,
    );

    const startedAt = Date.now();
    const output = await pipeline.execute({ query: "Bole", limit: 8 });
    const elapsedMs = Date.now() - startedAt;

    expect(output.results).toHaveLength(2);
    // Sequential execution would take >=240ms.
    expect(elapsedMs).toBeLessThan(240);
  });

  it("returns partial results and marks the slow source as degraded", async () => {
    const hangingSource: ISearchSource = {
      priority: 100,
      timeoutMs: 25,
      search: () => new Promise(() => undefined),
    };
    const fastSource: ISearchSource = {
      priority: 90,
      timeoutMs: 25,
      search: async () => [result("fast")],
    };

    const pipeline = new SearchPipeline(
      [hangingSource, fastSource],
      memoryCache(),
      logger,
    );

    const startedAt = Date.now();
    const output = await pipeline.execute({ query: "Bole", limit: 8 });
    const elapsedMs = Date.now() - startedAt;

    expect(output.results).toHaveLength(1);
    expect(output.meta.degraded).toBe(true);
    expect(output.meta.degradedSources).toHaveLength(1);
    expect(elapsedMs).toBeLessThan(200);
  });

  it("skips the fallback source when local sources already fill the page", async () => {
    const localSource: ISearchSource = {
      priority: 80,
      search: async () => [result("1"), result("2"), result("3"), result("4")],
    };
    const fallbackSearch = vi.fn(async () => [result("provider")]);
    const fallbackSource: ISearchSource = {
      priority: 25,
      fallback: true,
      search: fallbackSearch,
    };

    const pipeline = new SearchPipeline(
      [localSource, fallbackSource],
      memoryCache(),
      logger,
    );

    const output = await pipeline.execute({ query: "Bole", limit: 8 });

    expect(fallbackSearch).not.toHaveBeenCalled();
    expect(output.meta.degraded).toBe(false);
    expect(output.meta.sources).not.toContain("PROVIDER");
  });

  it("uses the fallback source when local results are thin", async () => {
    const localSource: ISearchSource = {
      priority: 80,
      search: async () => [result("1")],
    };
    const fallbackSearch = vi.fn(async () => [result("provider")]);
    const fallbackSource: ISearchSource = {
      priority: 25,
      fallback: true,
      search: fallbackSearch,
    };

    const pipeline = new SearchPipeline(
      [localSource, fallbackSource],
      memoryCache(),
      logger,
    );

    const output = await pipeline.execute({ query: "Bole", limit: 8 });

    expect(output.results).toHaveLength(2);
    expect(fallbackSearch).toHaveBeenCalledTimes(1);
  });
});
