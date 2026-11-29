import { describe, expect, it } from "vitest";

import { NearbySearchUseCase } from "../../src/application/use-cases/nearby-search.use-case";
import { ReverseGeocodeUseCase } from "../../src/application/use-cases/reverse-geocode.use-case";
import { SearchPipeline } from "../../src/application/use-cases/search-pipeline";
import {
  NearbyController,
  ReverseGeocodeController,
} from "../../src/presentation/controllers";
import { NearbyQuerySchema } from "../../src/presentation/dto/nearby.dto";
import { ReverseGeocodeQuerySchema } from "../../src/presentation/dto/reverse-geocode.dto";
import { PrismaGazetteerHierarchyReader } from "../../src/infrastructure/database/prisma-gazetteer-hierarchy.reader";
import { PrismaPlaceRepository } from "../../src/infrastructure/database/prisma-place.repository";
import { PhotonGeocodeMapper } from "../../src/infrastructure/providers/geocode/mappers/photon-geocode.mapper";
import { config } from "../../src/infrastructure/config";
import {
  HIERARCHY_EVIDENCE_META,
  LocationType,
  PackManAddress,
  Place,
  PlaceSource,
  type SearchResult,
  type VerifiedAdminLevel,
} from "../../src/domain/entities";
import type {
  ICache,
  IEventBus,
  IGeocodeProvider,
  IHierarchyReader,
  IPlaceRepository,
  ISearchSource,
  IMetricsRegistry,
  Logger,
  SearchSourceQuery,
} from "../../src/domain/interfaces";
import { RankingPipeline } from "../../src/domain/services/ranking/ranking-pipeline";

const context = { query: "bole", normalizedQuery: "bole" };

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

function makePlace(overrides: Partial<{
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  locationId: string;
  category: string;
  locationType: LocationType;
}> = {}): Place {
  const name = overrides.name || "Bole Medical Center";
  return new Place({
    id: overrides.id || "place-1",
    name,
    normalizedName: name.toLowerCase(),
    latitude: overrides.latitude ?? 9.005,
    longitude: overrides.longitude ?? 38.76,
    source: PlaceSource.PACKMAN,
    locationId: overrides.locationId,
    category: overrides.category,
    locationType: overrides.locationType,
  } as never);
}

function memoryCache() {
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
    store,
  };
  return cache as typeof cache & ICache;
}

class StaticSource {
  readonly priority = 10;
  readonly calls: SearchSourceQuery[] = [];

  constructor(private readonly results: SearchResult[]) {}

  async search(query: SearchSourceQuery): Promise<SearchResult[]> {
    this.calls.push(query);
    return this.results;
  }
}

function responseRecorder() {
  const captured: { body?: unknown; status?: number } = {};
  const res = {
    json(body: unknown) {
      captured.body = body;
      return this;
    },
    status(code: number) {
      captured.status = code;
      return this;
    },
  };
  return { res: res as never, captured };
}

describe("Gazetteer Phase 5 — existing search API correctness", () => {
  it("breaks equal-score ties by descending popularity, not input order", () => {
    const results: SearchResult[] = [1, 2, 3].map((rawScore) => ({
      id: `place-${rawScore}`,
      title: "Bole Medical Center",
      latitude: 9.005,
      longitude: 38.76,
      source: "PACKMAN",
      // Compensate the 0.1 popularity weight so all weighted scores tie.
      score: 10 - rawScore * 0.1,
      rawScore,
    }));

    expect(new RankingPipeline().rank(results, context).map((r) => r.id)).toEqual([
      "place-3",
      "place-2",
      "place-1",
    ]);
  });

  it("uses source aliases and declared language without translating the source name", () => {
    const results: SearchResult[] = [
      {
        id: "alias-match",
        title: "Health Center",
        aliases: ["near bole"],
        language: "am",
        latitude: 9.005,
        longitude: 38.76,
        source: "PACKMAN",
        score: 0.5,
      },
      {
        id: "plain-result",
        title: "Health Center",
        language: "en",
        latitude: 9.005,
        longitude: 38.76,
        source: "PROVIDER",
        score: 0.5,
      },
    ];

    const ranked = new RankingPipeline().rank(results, {
      query: "near bole",
      normalizedQuery: "near bole",
      language: "am",
    });
    expect(ranked[0].id).toBe("alias-match");
  });

  it("ranks Amharic, Afaan Oromo, Somali and Tigrinya evidence without translating names", () => {
    const cases = [
      {
        id: "amharic",
        query: "አዲስ አበባ",
        language: "am",
        title: "Addis Ababa",
        aliases: ["አዲስ አበባ"],
      },
      {
        id: "afaan-oromo",
        query: "Finfinnee",
        language: "om",
        title: "Addis Ababa",
        aliases: ["Finfinnee"],
      },
      {
        id: "somali",
        query: "Jijiga",
        language: "so",
        title: "Jijiga",
        aliases: [],
      },
      {
        id: "tigrinya",
        query: "ኣዲስ ኣበባ",
        language: "ti",
        title: "Addis Ababa",
        aliases: ["ኣዲስ ኣበባ"],
      },
    ];

    for (const item of cases) {
      const local: SearchResult = {
        id: item.id,
        title: item.title,
        aliases: item.aliases,
        language: item.language,
        latitude: 9.005,
        longitude: 38.76,
        source: "PACKMAN",
        score: 0.5,
      };
      const competing: SearchResult = {
        id: `${item.id}-other`,
        title: "Unrelated place",
        latitude: 9.1,
        longitude: 38.9,
        source: "PROVIDER",
        score: 0.5,
      };

      const ranked = new RankingPipeline().rank([competing, local], {
        query: item.query,
        normalizedQuery: item.query.toLowerCase(),
        language: item.language,
      });

      expect(ranked[0].id).toBe(item.id);
      expect(ranked[0].title).toBe(item.title);
      expect(ranked[0].aliases).toEqual(item.aliases);
    }
  });

  it("honors category and coarse type filters with neutral handling of missing evidence", () => {
    const results: SearchResult[] = [
      {
        id: "hospital",
        title: "Bole Hospital",
        category: "health",
        locationType: "HOSPITAL",
        latitude: 9.005,
        longitude: 38.76,
        source: "PACKMAN",
        score: 0.5,
      },
      {
        id: "restaurant",
        title: "Bole Restaurant",
        category: "food",
        locationType: "RESTAURANT",
        latitude: 9.005,
        longitude: 38.76,
        source: "PACKMAN",
        score: 0.5,
      },
      {
        id: "unknown",
        title: "Bole Landmark",
        latitude: 9.005,
        longitude: 38.76,
        source: "PROVIDER",
        score: 0.5,
      },
    ];

    const filtered = new RankingPipeline().filter(results, {
      ...context,
      categories: ["health"],
      type: "place",
    });
    expect(filtered.map((r) => r.id)).toEqual(["hospital"]);

    const typeOnly = new RankingPipeline().filter(results, {
      ...context,
      type: "place",
    });
    expect(typeOnly.map((r) => r.id)).toEqual(["hospital", "restaurant", "unknown"]);
  });

  it("isolates autocomplete cache entries by category, type and language", async () => {
    const source = new StaticSource([]);
    const cache = memoryCache();
    const pipeline = new SearchPipeline([source as unknown as ISearchSource], cache.store as never, logger);

    const base = { query: "bole", limit: 8 } as const;
    await pipeline.executeCached({ ...base, categories: ["health"], type: "place", language: "am" });
    await pipeline.executeCached({ ...base, categories: ["food"], type: "place", language: "am" });
    await pipeline.executeCached({ ...base, categories: ["health"], type: "address", language: "am" });
    await pipeline.executeCached({ ...base, categories: ["health"], type: "place", language: "en" });
    await pipeline.executeCached({ ...base, categories: ["health"], type: "place", language: "am" });

    expect(source.calls).toHaveLength(4);
    expect(cache.store.size).toBe(4);
  });

  it("isolates local-language autocomplete cache entries", async () => {
    const source = new StaticSource([]);
    const cache = memoryCache();
    const pipeline = new SearchPipeline([source as unknown as ISearchSource], cache.store as never, logger);

    await pipeline.executeCached({ query: "Finfinnee", limit: 8, language: "om", categories: ["place"] });
    await pipeline.executeCached({ query: "Finfinnee", limit: 8, language: "so", categories: ["place"] });
    await pipeline.executeCached({ query: "አዲስ አበባ", limit: 8, language: "am", categories: ["place"] });
    await pipeline.executeCached({ query: "አዲስ አበባ", limit: 8, language: "am", categories: ["place"] });

    expect(source.calls).toHaveLength(3);
    expect(cache.store.size).toBe(3);
  });

  it("does not fabricate autocomplete results when cache access fails", async () => {
    const source = new StaticSource([{
      id: "bole",
      title: "Bole",
      latitude: 9.005,
      longitude: 38.76,
      source: "PACKMAN",
      score: 0.9,
    }]);
    const failingCache = {
      async get() { throw new Error("cache unavailable"); },
      async mget() { throw new Error("cache unavailable"); },
      async set() { throw new Error("cache unavailable"); },
      async del() { throw new Error("cache unavailable"); },
      async delPattern() { throw new Error("cache unavailable"); },
      async exists() { throw new Error("cache unavailable"); },
      async increment() { throw new Error("cache unavailable"); },
      async getAndSet() { throw new Error("cache unavailable"); },
    } as unknown as ICache;
    const pipeline = new SearchPipeline([source as unknown as ISearchSource], failingCache, logger);

    await expect(pipeline.executeCached({ query: "bole", limit: 8 })).rejects.toThrow(
      /cache unavailable/,
    );
    expect(source.calls).toHaveLength(0);
  });

  it("adds parameterized category, city and type filters to the existing place search SQL", async () => {
    let capturedSql = "";
    let capturedParams: unknown[] = [];
    const prisma = {
      async $queryRawUnsafe(sql: string, ...params: unknown[]) {
        capturedSql = sql;
        capturedParams = params;
        return [];
      },
    } as never;
    const repo = new PrismaPlaceRepository(logger, prisma);

    await repo.search({
      query: "bole",
      city: "Addis Ababa",
      categories: ["health"],
      locationTypes: [LocationType.HOSPITAL],
    });

    expect(capturedSql).toContain('lower(COALESCE("city", \'\')) = $7');
    expect(capturedSql).toContain('lower(COALESCE("category", \'\')) = ANY($8::text[])');
    expect(capturedSql).toContain('"locationType" = ANY($9::"LocationType"[])');
    expect(capturedSql).toContain("LIMIT $10");
    expect(capturedParams.slice(6, 9)).toEqual([
      "addis ababa",
      ["health"],
      [LocationType.HOSPITAL],
    ]);
    expect(capturedParams[9]).toBe(8);
  });

  it("bounds nearby radius in the DTO and use case and exposes computed distance", async () => {
    expect(() => NearbyQuerySchema.parse({
      lat: 9.005,
      lng: 38.76,
      radius: config.search.maxNearbyRadius + 1,
    })).toThrow();

    const cache = memoryCache();
    let seenRadius = 0;
    const placeRepo = {
      async findNearby(options: { radiusMeters: number }) {
        seenRadius = options.radiusMeters;
        return [makePlace({ latitude: 9.006, longitude: 38.76 })];
      },
    } as unknown as IPlaceRepository;
    const useCase = new NearbySearchUseCase(placeRepo, cache.store as never, logger);
    await useCase.execute({
      lat: 9.005,
      lng: 38.76,
      radius: config.search.maxNearbyRadius + 5000,
    });
    expect(seenRadius).toBe(config.search.maxNearbyRadius);

    const nearbyController = new NearbyController({
      async execute() {
        return [makePlace({ latitude: 9.006, longitude: 38.76 })];
      },
    } as never);
    const { res, captured } = responseRecorder();
    await nearbyController.search({ query: { lat: 9.005, lng: 38.76 } } as never, res, () => {});
    const body = captured.body as {
      data: { places: Array<{ distance: { value: number; unit: string } }> };
    };
    expect(body.data.places[0].distance.unit).toBe("m");
    expect(body.data.places[0].distance.value).toBeGreaterThan(0);
  });

  it("reads only verified admin evidence through the Place.locationId bridge", async () => {
    const placeRepo = {
      async findNearby() {
        return [makePlace({ locationId: "loc-1" })];
      },
    } as unknown as IPlaceRepository;
    const prisma = {
      async $queryRawUnsafe(sql: string) {
        if (sql.includes('FROM "LocationHierarchy"')) return [];
        return [{
          id: "loc-1",
          verified: true,
          isActive: true,
          name: "Bole",
          city: "Addis Ababa",
          region: "Addis Ababa",
          verificationSource: "test-gazetteer",
          adminLevel: "city",
        }];
      },
    } as never;
    const reader = new PrismaGazetteerHierarchyReader(placeRepo, prisma);
    const levels = await reader.findVerifiedAdminLevels(9.005, 38.76, 100);

    expect(levels.some((level) => level.level === "city" && level.name === "Addis Ababa")).toBe(true);
    expect(levels.every((level) => level.verified && level.source === "test-gazetteer")).toBe(true);
  });

  it("returns no admin evidence when point-to-record links are absent", async () => {
    let queried = false;
    const placeRepo = {
      async findNearby() {
        return [makePlace()];
      },
    } as unknown as IPlaceRepository;
    const prisma = {
      async $queryRawUnsafe() {
        queried = true;
        return [];
      },
    } as never;
    const reader = new PrismaGazetteerHierarchyReader(placeRepo, prisma);

    const levels = await reader.findVerifiedAdminLevels(9.005, 38.76, 100);

    expect(levels).toEqual([]);
    expect(queried).toBe(false);
    expect(JSON.stringify(levels)).not.toContain("polygon");
  });

  it("omits admin levels when the verified record has no provenance", async () => {
    const placeRepo = {
      async findNearby() {
        return [makePlace({ locationId: "loc-1" })];
      },
    } as unknown as IPlaceRepository;
    const prisma = {
      async $queryRawUnsafe(sql: string) {
        if (sql.includes('FROM "LocationHierarchy"')) return [];
        return [{
          id: "loc-1",
          verified: true,
          isActive: true,
          latitude: 9.005,
          longitude: 38.76,
          name: "Bole",
          city: "Addis Ababa",
          verificationSource: null,
          sourceDataset: null,
          adminLevel: "city",
        }];
      },
    } as never;
    const reader = new PrismaGazetteerHierarchyReader(placeRepo, prisma);

    const levels = await reader.findVerifiedAdminLevels(9.005, 38.76, 100);

    expect(levels).toEqual([]);
  });

  it("never promotes a place name to an admin name and preserves source-provided levels", async () => {
    const placeRepo = {
      async findNearby() {
        return [makePlace({ locationId: "loc-1" }), makePlace({ locationId: "loc-2" })];
      },
    } as unknown as IPlaceRepository;
    const locations: Record<string, Record<string, unknown>> = {
      "loc-1": {
        id: "loc-1",
        verified: true,
        isActive: true,
        latitude: 9.005,
        longitude: 38.76,
        name: "Bole",
        verificationSource: "test-gazetteer",
        adminLevel: "city",
      },
      "loc-2": {
        id: "loc-2",
        verified: true,
        isActive: true,
        latitude: 9.006,
        longitude: 38.761,
        name: "Bole Town",
        verificationSource: "test-gazetteer",
        adminLevel: "town",
        city: "Bole Town",
      },
      "loc-parent": {
        id: "loc-parent",
        verified: true,
        isActive: true,
        latitude: 9.0,
        longitude: 38.7,
        name: "Bole Woreda",
        verificationSource: "test-gazetteer",
        adminLevel: "woreda",
      },
    };
    const prisma = {
      async $queryRawUnsafe(sql: string, id?: unknown) {
        if (sql.includes('FROM "LocationHierarchy"')) {
          return id === "loc-2"
            ? [{ parentId: "loc-parent", levelType: "woreda", isAuthoritative: true }]
            : [];
        }
        const row = locations[String(id)];
        return row ? [row] : [];
      },
    } as never;
    const reader = new PrismaGazetteerHierarchyReader(placeRepo, prisma);

    const levels = await reader.findVerifiedAdminLevels(9.005, 38.76, 100);

    expect(levels.map(({ level, name }) => ({ level, name }))).toEqual([
      { level: "city", name: "Bole Town" },
      { level: "woreda", name: "Bole Woreda" },
    ]);
    expect(levels.some((level) => level.name === "Bole")).toBe(false);
  });

  it("only reads current authoritative hierarchy edges", async () => {
    let edgeSql = "";
    const placeRepo = {
      async findNearby() {
        return [makePlace({ locationId: "loc-1" })];
      },
    } as unknown as IPlaceRepository;
    const prisma = {
      async $queryRawUnsafe(sql: string) {
        if (sql.includes('FROM "LocationHierarchy"')) {
          edgeSql = sql;
          return [];
        }
        return [{
          id: "loc-1",
          verified: true,
          isActive: true,
          latitude: 9.005,
          longitude: 38.76,
          verificationSource: "test-gazetteer",
          adminLevel: "city",
          city: "Addis Ababa",
        }];
      },
    } as never;
    const reader = new PrismaGazetteerHierarchyReader(placeRepo, prisma);

    await reader.findVerifiedAdminLevels(9.005, 38.76, 100);

    expect(edgeSql).toContain('"isAuthoritative" = true');
    expect(edgeSql).toContain('"validFrom" <= NOW()');
    expect(edgeSql).toContain('"validTo" > NOW()');
  });

  it("reads an exact locationId bridge without inferring a nearby place", async () => {
    const placeRepo = {
      async findNearby() {
        throw new Error("nearby scan should not run for an exact bridge");
      },
    } as unknown as IPlaceRepository;
    const prisma = {
      async $queryRawUnsafe(sql: string) {
        if (sql.includes('FROM "LocationHierarchy"')) return [];
        return [{
          id: "loc-exact",
          verified: true,
          isActive: true,
          latitude: 9.005,
          longitude: 38.76,
          verificationSource: "test-gazetteer",
          adminLevel: "city",
          city: "Addis Ababa",
        }];
      },
    } as never;
    const reader = new PrismaGazetteerHierarchyReader(placeRepo, prisma);

    const levels = await reader.findVerifiedAdminLevels(9.005, 38.76, 100, {
      locationId: "loc-exact",
    });

    expect(levels).toHaveLength(1);
    expect(levels[0].locationId).toBe("loc-exact");
  });

  it("omits hierarchy evidence on lookup failure instead of inventing admin levels", async () => {
    const placeRepo = {
      async findByCoordinates() {
        return makePlace();
      },
    } as unknown as IPlaceRepository;
    const hierarchyReader = {
      async findVerifiedAdminLevels() {
        throw new Error("hierarchy unavailable");
      },
    } as unknown as IHierarchyReader;
    const useCase = new ReverseGeocodeUseCase(
      placeRepo,
      {} as IGeocodeProvider,
      memoryCache().store as never,
      logger,
      metrics,
      eventBus,
      hierarchyReader,
    );

    const result = await useCase.execute({ lat: 9.005, lng: 38.76 });

    expect(result.adminLevels).toEqual([]);
    expect(result.hierarchy).toMatchObject({ evidence: "none", status: "unavailable" });
    expect(result.source).toBe("database");
    expect(JSON.stringify(result.adminLevels)).not.toContain("polygon");
  });

  it("surfaces place repository failure instead of returning a fallback address", async () => {
    let providerCalled = false;
    const placeRepo = {
      async findByCoordinates() {
        throw new Error("database unavailable");
      },
    } as unknown as IPlaceRepository;
    const provider = {
      async reverseGeocode() {
        providerCalled = true;
        return { address: PackManAddress.fromComponents({ country: "Ethiopia" }) };
      },
    } as unknown as IGeocodeProvider;
    const useCase = new ReverseGeocodeUseCase(
      placeRepo,
      provider,
      memoryCache().store as never,
      logger,
      metrics,
      eventBus,
    );

    await expect(useCase.execute({ lat: 9.005, lng: 38.76 })).rejects.toThrow(
      /database unavailable/,
    );
    expect(providerCalled).toBe(false);
  });

  it("bounds reverse radius and marks fallback results as degraded", async () => {
    expect(() => ReverseGeocodeQuerySchema.parse({
      lat: 9.005,
      lng: 38.76,
      radius: config.search.maxReverseRadius + 1,
    })).toThrow();

    let seenRadius = 0;
    const provider = {
      name: "test-provider",
      async autocomplete() {
        return [];
      },
      async reverseGeocode(request: { radius?: number }) {
        seenRadius = request.radius || 0;
        throw new Error("provider down");
      },
    } as unknown as IGeocodeProvider;
    const placeRepo = {
      async findByCoordinates() {
        return null;
      },
    } as unknown as IPlaceRepository;
    const cache = memoryCache();
    let hierarchyReads = 0;
    const useCase = new ReverseGeocodeUseCase(
      placeRepo,
      provider,
      cache.store as never,
      logger,
      metrics,
      eventBus,
      {
        async findVerifiedAdminLevels() {
          hierarchyReads += 1;
          return [];
        },
      } as unknown as IHierarchyReader,
    );

    const result = await useCase.execute({
      lat: 9.005,
      lng: 38.76,
      radius: config.search.maxReverseRadius + 9000,
    });
    expect(seenRadius).toBe(config.search.maxReverseRadius);
    expect(result.degraded).toBe(true);
    expect(result.adminLevels).toEqual([]);
    expect(result.hierarchy).toMatchObject({ evidence: "none", status: "none" });
    expect(hierarchyReads).toBe(1);
  });

  it("keeps verified hierarchy evidence on the degraded fallback path", async () => {
    const levels: VerifiedAdminLevel[] = [{
      level: "region",
      name: "Oromia",
      source: "test-gazetteer",
      verified: true,
      locationId: "loc-region",
    }];
    const placeRepo = {
      async findByCoordinates() {
        return null;
      },
    } as unknown as IPlaceRepository;
    const provider = {
      name: "test-provider",
      async autocomplete() {
        return [];
      },
      async reverseGeocode() {
        throw new Error("provider down");
      },
    } as unknown as IGeocodeProvider;
    const useCase = new ReverseGeocodeUseCase(
      placeRepo,
      provider,
      memoryCache().store as never,
      logger,
      metrics,
      eventBus,
      { async findVerifiedAdminLevels() { return levels; } } as unknown as IHierarchyReader,
    );

    const result = await useCase.execute({ lat: 9.005, lng: 38.76 });

    expect(result.source).toBe("fallback");
    expect(result.degraded).toBe(true);
    expect(result.adminLevels).toEqual(levels);
    expect(result.hierarchy).toMatchObject({
      evidence: "verified_point_to_record",
      status: "verified",
    });
  });

  it("returns verified hierarchy on a truthful reverse-geocode success path", async () => {
    const levels: VerifiedAdminLevel[] = [{
      level: "region",
      name: "Addis Ababa",
      source: "test-gazetteer",
      verified: true,
      locationId: "loc-region",
    }];
    const placeRepo = {
      async findByCoordinates() {
        return makePlace();
      },
    } as unknown as IPlaceRepository;
    const cache = memoryCache();
    const useCase = new ReverseGeocodeUseCase(
      placeRepo,
      {} as IGeocodeProvider,
      cache.store as never,
      logger,
      metrics,
      eventBus,
      { async findVerifiedAdminLevels() { return levels; } } as unknown as IHierarchyReader,
    );

    const result = await useCase.execute({ lat: 9.005, lng: 38.76 });
    expect(result.degraded).toBe(false);
    expect(result.adminLevels).toEqual(levels);
    expect(result.hierarchy).toMatchObject({
      evidence: "verified_point_to_record",
      status: "verified",
    });
  });

  it("passes verified hierarchy evidence metadata through the reverse controller", async () => {
    const reverseGeocode = {
      async execute() {
        return {
          address: PackManAddress.fromComponents({ city: "Addis Ababa", country: "Ethiopia" }),
          source: "database",
          adminLevels: [{
            level: "city",
            name: "Addis Ababa",
            source: "test-gazetteer",
            verified: true as const,
            locationId: "loc-city",
          }],
          hierarchy: HIERARCHY_EVIDENCE_META.verified,
          degraded: false,
        };
      },
    } as never;
    const controller = new ReverseGeocodeController(reverseGeocode);
    const { res, captured } = responseRecorder();

    await controller.lookup({ query: { lat: 9.005, lng: 38.76 } } as never, res, () => {});

    const body = captured.body as {
      data: { hierarchy?: { evidence: string; status: string }; adminLevels?: VerifiedAdminLevel[] };
    };
    expect(body.data.hierarchy).toMatchObject({
      evidence: "verified_point_to_record",
      status: "verified",
    });
    expect(body.data.adminLevels?.[0].locationId).toBe("loc-city");
    expect(body.data.address.city).toBe("Addis Ababa");
  });

  it("does not fabricate a city or duplicate Photon state into subcity and region", async () => {
    const reverseGeocode = {
      async execute() {
        return {
          address: PackManAddress.fromComponents({ country: "Ethiopia" }),
          source: "fallback",
          adminLevels: [],
          degraded: true,
        };
      },
    } as never;
    const controller = new ReverseGeocodeController(reverseGeocode);
    const { res, captured } = responseRecorder();
    await controller.lookup({ query: { lat: 9.005, lng: 38.76 } } as never, res, () => {});

    const body = captured.body as {
      data: { address: { city?: string; formatted: string }; degraded: boolean };
    };
    expect(body.data.address.city).toBeUndefined();
    expect(body.data.address.formatted).not.toContain("Addis Ababa");
    expect(body.data.degraded).toBe(true);

    const { res: amRes, captured: amCaptured } = responseRecorder();
    await controller.lookup({
      query: { lang: "am", lat: 9.005, lng: 38.76 },
    } as never, amRes, () => {});
    const amBody = amCaptured.body as {
      data: { address: { city?: string; formatted: string } };
    };
    expect(amBody.data.address.city).toBeUndefined();
    expect(amBody.data.address.formatted.match(/ኢትዮጵያ/g)).toHaveLength(1);

    const mapped = new PhotonGeocodeMapper().mapReverseGeocode({
      features: [{
        geometry: { type: "Point", coordinates: [38.76, 9.005] },
        properties: {
          osm_id: 1,
          osm_type: "N",
          name: "Bole",
          state: "Oromia",
          country: "Ethiopia",
        },
      }],
    });
    expect(mapped.address.subcity).toBeUndefined();
    expect(mapped.address.region).toBe("Oromia");
    expect(mapped.places[0].subcity).toBeUndefined();
    expect(mapped.places[0].providerMetadata?.providerState).toBe("Oromia");
  });

  it("documents the new bounded radius configuration", () => {
    const envExample = require("fs").readFileSync(".env.example", "utf8") as string;
    expect(envExample).toContain("MAP_NEARBY_MAX_RADIUS=");
    expect(envExample).toContain("MAP_REVERSE_MAX_RADIUS=");
  });
});
