import { describe, expect, it, vi } from "vitest";
import { NearbySearchUseCase } from "../../src/application/use-cases/nearby-search.use-case";
import { SearchPipeline } from "../../src/application/use-cases/search-pipeline";
import { boundingBox, haversine } from "../../src/infrastructure/utils/geo";
import { SearchResult } from "../../src/domain/entities/search-result.entity";

const logger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
};

function memoryCache() {
  const values = new Map<string, unknown>();
  return {
    get: async <T>(key: string): Promise<T | null> => (values.get(key) as T | undefined) ?? null,
    mget: async <T>(keys: string[]): Promise<Array<T | null>> =>
      keys.map((key) => (values.get(key) as T | undefined) ?? null),
    set: async <T>(key: string, value: T): Promise<void> => { values.set(key, value); },
  };
}

function placeRecord(index: number) {
  // Spread 50k POIs across Ethiopia; only a small fraction can fall in the
  // Addis nearby radius.
  const lat = 3.4 + ((index * 37) % 1150) / 100;
  const lng = 33.0 + ((index * 53) % 1450) / 100;
  return {
    id: `poi-${index}`,
    latitude: lat,
    longitude: lng,
    name: `POI ${index}`,
  };
}

function makeSource(results: SearchResult[]) {
  return {
    priority: 10,
    search: async () => results,
  };
}

function autocompleteResult(index: number): SearchResult {
  const isMatch = index % 500 === 0;
  return {
    id: `result-${index}`,
    title: isMatch ? `Bole Branch ${index}` : `Location ${index}`,
    subtitle: "Addis Ababa, Ethiopia",
    latitude: 8.9 + (index % 100) / 1000,
    longitude: 38.7 + (index % 100) / 1000,
    source: "PACKMAN",
    score: 0.6,
  };
}

describe("Phase 6 — search and geospatial benchmark evidence", () => {
  it("nearby: bounding-box filtering over 50,000 POIs", async () => {
    const pois = Array.from({ length: 50_000 }, (_, index) => placeRecord(index));
    let scanned = 0;
    let boxCandidates = 0;
    const repo = {
      findNearby: async ({ latitude, longitude, radiusMeters, limit }: any) => {
        const box = boundingBox(latitude, longitude, radiusMeters);
        return pois
          .filter((poi) => {
            scanned++;
            const inBox =
              poi.latitude >= box.minLat &&
              poi.latitude <= box.maxLat &&
              poi.longitude >= box.minLng &&
              poi.longitude <= box.maxLng;
            if (inBox) boxCandidates++;
            return (
              inBox &&
              haversine(latitude, longitude, poi.latitude, poi.longitude) <= radiusMeters
            );
          })
          .slice(0, limit);
      },
    };
    const useCase = new NearbySearchUseCase(repo as any, memoryCache() as any, logger);

    const startedAt = performance.now();
    const results = await useCase.execute({
      lat: 9.01,
      lng: 38.76,
      radius: 1000,
      limit: 20,
    });
    const elapsedMs = performance.now() - startedAt;

    console.info(`benchmark nearby_50k=${JSON.stringify({ elapsedMs: +elapsedMs.toFixed(2), scanned, boxCandidates, results: results.length })}`);
    expect(scanned).toBe(50_000);
    expect(boxCandidates).toBeLessThan(500);
    expect(results.length).toBeLessThanOrEqual(20);
    expect(elapsedMs).toBeLessThan(5000);
  });

  it("autocomplete: ranking 20,000 candidate results", async () => {
    const candidates = Array.from({ length: 20_000 }, (_, index) => autocompleteResult(index));
    const pipeline = new SearchPipeline([makeSource(candidates) as any], memoryCache() as any, logger);

    const startedAt = performance.now();
    const result = await pipeline.executeCached({ query: "Bole", limit: 20, tenantId: "bench" });
    const elapsedMs = performance.now() - startedAt;

    console.info(`benchmark autocomplete_20k=${JSON.stringify({ elapsedMs: +elapsedMs.toFixed(2), results: result.results.length })}`);
    expect(result.results.length).toBe(20);
    expect(result.results.every((r) => r.title.toLowerCase().startsWith("bole"))).toBe(true);
    expect(elapsedMs).toBeLessThan(5000);
  });

  it("Amharic place-name query: alias matching remains in the map service", async () => {
    const result: SearchResult = {
      id: "black-lion",
      title: "Tikur Anbessa Specialized Hospital",
      subtitle: "ጥቁር አንበሳ ስፔሻላይዝድ ሆስፒታል",
      latitude: 9.0194,
      longitude: 38.7516,
      source: "PACKMAN",
      score: 0.8,
    };
    const pipeline = new SearchPipeline([makeSource([result]) as any], memoryCache() as any, logger);

    const startedAt = performance.now();
    const output = await pipeline.execute({ query: "ጥቁር", limit: 5 });
    const elapsedMs = performance.now() - startedAt;

    console.info(`benchmark amharic_query=${JSON.stringify({ elapsedMs: +elapsedMs.toFixed(2), results: output.results.length })}`);
    expect(output.results).toHaveLength(1);
    expect(elapsedMs).toBeLessThan(1000);
  });

  it("concurrent autocomplete: 24 parallel requests complete with consistent results", async () => {
    const pipeline = new SearchPipeline(
      [makeSource([autocompleteResult(0)]) as any],
      memoryCache() as any,
      logger,
    );

    const startedAt = performance.now();
    const outputs = await Promise.all(
      Array.from({ length: 24 }, () =>
        pipeline.executeCached({ query: "Bole", limit: 8, tenantId: "bench" }),
      ),
    );
    const elapsedMs = performance.now() - startedAt;

    console.info(`benchmark concurrent_24=${JSON.stringify({ elapsedMs: +elapsedMs.toFixed(2), requests: outputs.length })}`);
    expect(outputs.every((output) => output.results.length === 1)).toBe(true);
    expect(elapsedMs).toBeLessThan(5000);
  });

  it("cache hit/miss: exact coordinates hit, nearby coordinates miss", async () => {
    const cache = memoryCache();
    const search = vi.fn(async () => [autocompleteResult(0)]);
    const pipeline = new SearchPipeline(
      [{ priority: 10, search } as any],
      cache as any,
      logger,
    );

    const first = await pipeline.executeCached({
      query: "Bole",
      limit: 8,
      lat: 9.0108001,
      lng: 38.7600001,
      tenantId: "bench",
    });
    const hit = await pipeline.executeCached({
      query: "Bole",
      limit: 8,
      lat: 9.0108001,
      lng: 38.7600001,
      tenantId: "bench",
    });
    const miss = await pipeline.executeCached({
      query: "Bole",
      limit: 8,
      lat: 9.0108002,
      lng: 38.7600002,
      tenantId: "bench",
    });

    console.info(`benchmark cache=${JSON.stringify({ initialCached: first.meta.cached, hitCached: hit.meta.cached, nearbyCached: miss.meta.cached, sourceCalls: search.mock.calls.length })}`);
    expect(first.meta.cached).toBe(false);
    expect(hit.meta.cached).toBe(true);
    expect(miss.meta.cached).toBe(false);
    expect(search).toHaveBeenCalledTimes(2);
  });
});
