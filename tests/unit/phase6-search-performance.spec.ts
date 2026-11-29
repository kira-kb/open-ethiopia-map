import fs from "fs";
import path from "path";
import { describe, expect, it, vi } from "vitest";
import { NearbySearchUseCase } from "../../src/application/use-cases/nearby-search.use-case";
import { SearchPipeline } from "../../src/application/use-cases/search-pipeline";
import { RecommendationCache } from "../../src/infrastructure/cache/recommendation.cache";
import { ScraperService } from "../../src/infrastructure/scrapers/scraper.service";
import { boundingBox, coordinateCacheKey } from "../../src/infrastructure/utils/geo";
import { CachedRecommendation } from "../../src/domain/interfaces/recommendation-cache.interface";
import { ISearchSource, SearchSourceQuery } from "../../src/domain/interfaces/search-source.interface";
import { SearchResult } from "../../src/domain/entities/search-result.entity";
import { Place, PlaceSource } from "../../src/domain/entities";

const logger = {
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
  debug: vi.fn(),
};

function memoryCache() {
  const values = new Map<string, unknown>();
  const keys: string[] = [];
  return {
    values,
    keys,
    get: vi.fn(async <T>(key: string): Promise<T | null> => {
      keys.push(key);
      return (values.get(key) as T | undefined) ?? null;
    }),
    mget: vi.fn(async <T>(cacheKeys: string[]): Promise<Array<T | null>> => {
      keys.push(...cacheKeys);
      return cacheKeys.map((key) => (values.get(key) as T | undefined) ?? null);
    }),
    set: vi.fn(async <T>(key: string, value: T): Promise<void> => {
      keys.push(key);
      values.set(key, value);
    }),
  };
}

function makeResult(title: string): SearchResult {
  return {
    id: title,
    title,
    subtitle: "Addis Ababa",
    latitude: 9.01,
    longitude: 38.76,
    source: "PACKMAN",
    score: 0.8,
  };
}

class StaticSource implements ISearchSource {
  readonly priority = 10;
  constructor(private readonly results: SearchResult[]) {}
  async search(): Promise<SearchResult[]> {
    return this.results;
  }
}

class FailingSource implements ISearchSource {
  readonly priority = 9;
  async search(): Promise<SearchResult[]> {
    throw new Error("provider unavailable");
  }
}

describe("Phase 6 — location-sensitive cache keys", () => {
  it("keeps nearby cache entries separate for coordinates that differ beyond centimetres", async () => {
    const cache = memoryCache();
    const findNearby = vi.fn(async () => []);
    const useCase = new NearbySearchUseCase(
      { findNearby } as any,
      cache as any,
      logger,
    );

    await useCase.execute({ lat: 9.0108001, lng: 38.7600001, radius: 500, limit: 10 });
    await useCase.execute({ lat: 9.0108002, lng: 38.7600002, radius: 500, limit: 10 });
    await useCase.execute({ lat: 9.0108001, lng: 38.7600001, radius: 500, limit: 10 });
    await useCase.execute({ lat: 9.0108001, lng: 38.7600001, radius: 500, limit: 20 });

    expect(findNearby).toHaveBeenCalledTimes(3);
    expect(coordinateCacheKey(9.0108001, 38.7600001)).not.toBe(
      coordinateCacheKey(9.0108002, 38.7600002),
    );
    expect(cache.keys.some((key) => key.includes("9.0108001:38.7600001"))).toBe(true);
    expect(() => coordinateCacheKey(Number.NaN, 38.76)).toThrow(RangeError);
  });

  it("includes exact coordinates in autocomplete cache keys", async () => {
    const cache = memoryCache();
    const search = vi.fn(async (_query: SearchSourceQuery) => [makeResult("Bole")]);
    const pipeline = new SearchPipeline(
      [{ priority: 10, search } as ISearchSource],
      cache as any,
      logger,
    );

    await pipeline.executeCached({ query: "Bole", limit: 8, lat: 9.0108001, lng: 38.7600001, tenantId: "a" });
    await pipeline.executeCached({ query: "Bole", limit: 8, lat: 9.0108002, lng: 38.7600002, tenantId: "a" });
    await pipeline.executeCached({ query: "Bole", limit: 8, lat: 9.0108001, lng: 38.7600001, tenantId: "a" });

    expect(search).toHaveBeenCalledTimes(2);
    expect(cache.keys.filter((key) => key.startsWith("search:")).length).toBeGreaterThanOrEqual(4);
  });
});

describe("Phase 6 — geospatial indexing helpers", () => {
  it("separates autocomplete cache entries by tenant and user", async () => {
    const cache = memoryCache();
    const search = vi.fn(async (_query: SearchSourceQuery) => [makeResult("Bole")]);
    const pipeline = new SearchPipeline(
      [{ priority: 10, search } as ISearchSource],
      cache as any,
      logger,
    );

    const base = { query: "Bole", limit: 8 };
    await pipeline.executeCached({ ...base, tenantId: "tenant-a" });
    await pipeline.executeCached({ ...base, tenantId: "tenant-a" });
    await pipeline.executeCached({ ...base, tenantId: "tenant-b" });
    await pipeline.executeCached({ ...base, tenantId: "tenant-a", userId: "user-1" });

    expect(search).toHaveBeenCalledTimes(3);
    expect(cache.keys.some((key) => key.startsWith("search:tenant-a:"))).toBe(true);
    expect(cache.keys.some((key) => key.startsWith("search:tenant-b:"))).toBe(true);
    expect(cache.keys.some((key) => key.includes("user:user-1:"))).toBe(true);
  });

  it("scopes cache invalidation to one tenant and escapes glob characters", async () => {
    const cache = memoryCache();
    const delPattern = vi.fn(async () => 1);
    const pipeline = new SearchPipeline([], { ...cache, delPattern } as any, logger);

    const deleted = await pipeline.invalidateUserCachePattern("tenant-*", "user-*");

    expect(deleted).toBe(1);
    expect(delPattern).toHaveBeenCalledWith("search:tenant-%2A:user:user-%2A:autocomplete:*");
  });

  it("derives a bounded search box and rejects invalid input", () => {
    const box = boundingBox(9.01, 38.76, 500);
    expect(box.minLat).toBeLessThan(9.01);
    expect(box.maxLat).toBeGreaterThan(9.01);
    expect(box.minLng).toBeLessThan(38.76);
    expect(box.maxLng).toBeGreaterThan(38.76);

    const polar = boundingBox(89.999, 38.76, 5000);
    expect(polar.maxLat).toBeLessThanOrEqual(90);
    expect(() => boundingBox(Number.NaN, 38.76, 500)).toThrow(RangeError);
  });

  it("ships the migration for trigram, full-text, and bounding-box indexes", () => {
    const migrationPath = path.join(
      process.cwd(),
      "prisma/migrations/202611260003_phase6_search_indexes/migration.sql",
    );
    const sql = fs.readFileSync(migrationPath, "utf8");

    expect(sql).toContain("CREATE EXTENSION IF NOT EXISTS pg_trgm");
    expect(sql).toContain('CREATE INDEX "Place_search_text_trgm_idx"');
    expect(sql).toContain('CREATE INDEX "Place_search_text_tsv_idx"');
    expect(sql).toContain('CREATE INDEX "Place_category_latitude_longitude_idx"');
    expect(sql).toContain("CREATE OR REPLACE FUNCTION map_concat_ws");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION map_array_to_string");

    const indexSql = sql.split("CREATE INDEX").slice(1).join("CREATE INDEX");
    expect(indexSql).toContain("map_concat_ws(");
    expect(indexSql).toContain("map_array_to_string(");
    expect(indexSql).not.toMatch(/(?<!map_)concat_ws\(/);
    expect(indexSql).not.toMatch(/(?<!map_)array_to_string\(/);
  });
});

describe("Phase 6 — recommendation cache without grid scans", () => {
  it("uses one GEOSEARCH and one batched read for nearby recommendations", async () => {
    const entries = new Map<string, CachedRecommendation>();
    const calls = { geoadd: 0, geosearch: 0, zrem: 0, mget: 0 };
    const rec: CachedRecommendation = {
      coordHash: "9.0100:38.7600",
      latitude: 9.01,
      longitude: 38.76,
      recommendedName: "Meskel Square",
      acceptedNames: [],
      enrichmentCount: 1,
      deliveryCount: 0,
      providerScore: 0,
    };

    const rawClient = {
      geoadd: vi.fn(async () => { calls.geoadd++; return 1; }),
      geosearch: vi.fn(async () => { calls.geosearch++; return [rec.coordHash]; }),
      zrem: vi.fn(async () => { calls.zrem++; return 0; }),
      expire: vi.fn(async () => 1),
    };
    const cache = {
      get: vi.fn(async <T>(key: string): Promise<T | null> => (entries.get(key) as T | undefined) ?? null),
      mget: vi.fn(async <T>(keys: string[]): Promise<Array<T | null>> => {
        calls.mget++;
        return keys.map((key) => (entries.get(key) as T | undefined) ?? null);
      }),
      set: vi.fn(async <T>(key: string, value: T): Promise<void> => {
        entries.set(key, value as unknown as CachedRecommendation);
      }),
      getRawClient: () => rawClient,
    };
    const recommendationCache = new RecommendationCache(cache as any, logger);

    await recommendationCache.set(rec, "tenant-a");
    await recommendationCache.set(rec, "tenant-b");
    const nearby = await recommendationCache.findNearby(9.01, 38.76, 100, "tenant-a");

    expect(nearby).toHaveLength(1);
    expect(calls).toEqual({ geoadd: 2, geosearch: 1, zrem: 0, mget: 1 });
    expect(rawClient.geosearch.mock.calls[0][0]).toBe("recommendation:geo:tenant-a");
  });

  it("falls back to a bounded process-local hash set without grid scans", async () => {
    const values = new Map<string, unknown>();
    const cache = {
      get: vi.fn(async <T>(key: string): Promise<T | null> => (values.get(key) as T | undefined) ?? null),
      set: vi.fn(async <T>(key: string, value: T): Promise<void> => { values.set(key, value); }),
    };
    const recommendationCache = new RecommendationCache(cache as any, logger);
    const rec: CachedRecommendation = {
      coordHash: "9.0200:38.7700",
      latitude: 9.02,
      longitude: 38.77,
      recommendedName: "Bole",
      acceptedNames: ["ቦሌ"],
      enrichmentCount: 1,
      deliveryCount: 0,
      providerScore: 0,
    };

    await recommendationCache.set(rec, "tenant-a");
    const nearby = await recommendationCache.findNearby(9.02, 38.77, 50, "tenant-a");

    expect(nearby).toHaveLength(1);
    expect(cache.set.mock.calls).toHaveLength(2);
  });
});

describe("Phase 6 — degraded search states", () => {
  it("reports failed sources while keeping ranking in the map service", async () => {
    const cache = memoryCache();
    const pipeline = new SearchPipeline(
      [new StaticSource([makeResult("Bole")]), new FailingSource()],
      cache as any,
      logger,
    );

    const first = await pipeline.executeCached({
      query: "Bole",
      limit: 8,
      tenantId: "tenant-a",
    });
    const second = await pipeline.executeCached({
      query: "Bole",
      limit: 8,
      tenantId: "tenant-a",
    });

    expect(first.results.map((r) => r.title)).toEqual(["Bole"]);
    expect(first.meta.degraded).toBe(true);
    expect(first.meta.degradedSources).toEqual(["FAILING"]);
    expect(second.meta.cached).toBe(true);
    expect(second.meta.degraded).toBe(true);
    expect(second.meta.degradedSources).toEqual(["FAILING"]);
    expect(logger.warn).toHaveBeenCalled();
  });
});

describe("Phase 6 — restricted POI ingestion", () => {
  function makePlace(overrides: Partial<Record<string, unknown>> = {}): Place {
    return new Place({
      name: "Test Clinic",
      normalizedName: "test clinic",
      latitude: 9.01,
      longitude: 38.76,
      country: "Ethiopia",
      source: PlaceSource.SCRAPER,
      confidence: 0.7,
      ...overrides,
    } as any);
  }

  function makeRepo() {
    return {
      findByCoordinates: vi.fn(async () => null),
      save: vi.fn(async (place: Place) => place),
    };
  }

  it("rejects non-Ethiopian, out-of-bounds, unnamed, and disallowed-source POIs", async () => {
    const repo = makeRepo();
    const service = new ScraperService(repo as any, logger);
    const invalid = [
      makePlace({ country: "Kenya" }),
      makePlace({ latitude: -1.5, longitude: 36.8 }),
      makePlace({ name: "", displayName: "" }),
      makePlace({ source: PlaceSource.GOOGLE_PLACES }),
    ];
    service.register({
      name: "invalid-poi",
      description: "invalid fixtures",
      canScrape: async () => true,
      scrape: async function* () {
        for (const place of invalid) yield place;
      },
    });

    const result = await service.run({ scraper: "invalid-poi" });

    expect(result.placesFound).toBe(4);
    expect(result.placesSaved).toBe(0);
    expect(repo.save).not.toHaveBeenCalled();
    expect(logger.warn).toHaveBeenCalled();
  });

  it("stamps source metadata on accepted Ethiopian POIs", async () => {
    const repo = makeRepo();
    const service = new ScraperService(repo as any, logger);
    service.register({
      name: "curated-poi",
      description: "valid fixtures",
      canScrape: async () => true,
      scrape: async function* () {
        yield makePlace();
      },
    });

    const result = await service.run({ scraper: "curated-poi" });
    const saved = repo.save.mock.calls[0][0] as Place;

    expect(result.placesSaved).toBe(1);
    expect(saved.sourceProvider).toBe("curated-poi");
    expect(saved.metadata).toMatchObject({
      source: "scraper",
      scraper: "curated-poi",
      country: "Ethiopia",
    });
    expect(saved.metadata.importRunId).toBe(result.id);
  });
});
