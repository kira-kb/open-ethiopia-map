import { afterEach, describe, expect, it, vi } from "vitest";

import { SearchPipeline } from "../../src/application/use-cases/search-pipeline";
import type { SearchResult } from "../../src/domain/entities";
import type { ICache, Logger } from "../../src/domain/interfaces";
import type { CoordinateBoundingBox } from "../../src/domain/value-objects";
import { parseCoordinateBoundingBox } from "../../src/domain/value-objects";
import { PgGazetteerLocationReader } from "../../src/infrastructure/database/pg-gazetteer-location-reader";
import { PhotonGeocodeProvider } from "../../src/infrastructure/providers/geocode/photon.provider";
import { ProviderSource } from "../../src/infrastructure/search-sources/provider.source";
import { AutocompleteQuerySchema } from "../../src/presentation/dto/autocomplete.dto";

const logger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
} as unknown as Logger;

const gondarBbox: CoordinateBoundingBox = {
  minLatitude: 12.2,
  minLongitude: 37.2,
  maxLatitude: 13.1,
  maxLongitude: 38.2,
};

const addisBbox: CoordinateBoundingBox = {
  minLatitude: 9,
  minLongitude: 38.7,
  maxLatitude: 9.02,
  maxLongitude: 38.78,
};

function result(id: string, latitude: number, longitude: number): SearchResult {
  return {
    id,
    title: id,
    latitude,
    longitude,
    source: "GAZETTEER",
    score: 0.9,
  };
}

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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("autocomplete bounding box", () => {
  it("parses the explicit minLatitude,minLongitude,maxLatitude,maxLongitude parameter", () => {
    const parsed = AutocompleteQuerySchema.parse({
      q: "Bole",
      bbox: "12.2,37.2,13.1,38.2",
    });
    expect(parsed.bbox).toEqual(gondarBbox);
    expect(parseCoordinateBoundingBox(" ")).toBeUndefined();
  });

  it("rejects malformed, reversed, and out-of-range bounding boxes", () => {
    expect(() => AutocompleteQuerySchema.parse({ q: "Bole", bbox: "12.2,37.2,13.1" })).toThrow();
    expect(() => AutocompleteQuerySchema.parse({ q: "Bole", bbox: "13.1,37.2,12.2,38.2" })).toThrow();
    expect(() => AutocompleteQuerySchema.parse({ q: "Bole", bbox: "12.2,37.2,91,38.2" })).toThrow();
    expect(() => AutocompleteQuerySchema.parse({ q: "Bole", bbox: "12.2,37.2,abc,38.2" })).toThrow();
  });

  it("filters out-of-area results even when a source ignores the bbox", async () => {
    const pipeline = new SearchPipeline(
      [
        {
          priority: 100,
          async search() {
            return [
              result("addis", 9.01, 38.75),
              result("gondar", 12.6, 37.45),
            ];
          },
        } as never,
      ],
      memoryCache(),
      logger,
    );

    const response = await pipeline.executeCached({
      query: "Bole",
      limit: 5,
      bbox: gondarBbox,
    });

    expect(response.results.map((entry) => entry.id)).toEqual(["gondar"]);
    expect(response.meta.sources).toContain("OBJECT");
    expect(response.meta.filters?.bbox).toBe("12.2,37.2,13.1,38.2");
  });

  it("keeps bounding boxes in the cache key so Gondar cannot reuse Addis results", async () => {
    let searches = 0;
    const pipeline = new SearchPipeline(
      [
        {
          priority: 100,
          async search() {
            searches += 1;
            return [
              result("addis", 9.01, 38.75),
              result("gondar", 12.6, 37.45),
            ];
          },
        } as never,
      ],
      memoryCache(),
      logger,
    );

    const gondar = await pipeline.executeCached({ query: "Bole", limit: 5, bbox: gondarBbox });
    const addis = await pipeline.executeCached({ query: "Bole", limit: 5, bbox: addisBbox });

    expect(gondar.results.map((entry) => entry.id)).toEqual(["gondar"]);
    expect(addis.results.map((entry) => entry.id)).toEqual(["addis"]);
    expect(searches).toBe(2);

    const repeated = await pipeline.executeCached({ query: "Bole", limit: 5, bbox: gondarBbox });
    expect(repeated.meta.cached).toBe(true);
    expect(searches).toBe(2);
  });

  it("versions autocomplete cache keys after deduplication changes", async () => {
    const keys: string[] = [];
    const cache = {
      async get<T>(): Promise<T | null> { return null; },
      async set<T>(key: string, _value: T): Promise<void> { keys.push(key); },
      async del(): Promise<void> {},
      async delPattern(): Promise<void> {},
    } as ICache;
    const pipeline = new SearchPipeline([], cache, logger);

    await pipeline.executeCached({ query: "dawitt", limit: 5, bbox: gondarBbox });

    expect(keys[0]).toContain("autocomplete:v3:dawitt:");
  });

  it("pushes the bbox into canonical gazetteer SQL before the result limit", async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const pool = {
      async query(config: { text: string; values: unknown[] }) {
        calls.push({ sql: config.text, params: config.values });
        return { rows: [] };
      },
    } as never;
    const reader = new PgGazetteerLocationReader(pool);

    await reader.searchLocations({ query: "Bole", limit: 5, bbox: gondarBbox });

    const sqlCall = calls[0];
    expect(sqlCall?.sql).toContain('l."latitude" BETWEEN');
    expect(sqlCall?.sql).toContain('l."longitude" BETWEEN');
    expect(sqlCall?.params).toContain(12.2);
    expect(sqlCall?.params).toContain(37.2);
    expect(sqlCall?.params).toContain(13.1);
    expect(sqlCall?.params).toContain(38.2);
  });

  it("selects source-provided aliases so English queries can label Amharic names", async () => {
    const calls: Array<{ sql: string; params: unknown[] }> = [];
    const pool = {
      async query(config: { text: string; values: unknown[] }) {
        calls.push({ sql: config.text, params: config.values });
        return {
          rows: [
            {
              id: "loc-gondar-meskel",
              name: "መስቀል አደባባይ",
              aliases: ["Meskel Square", "መስቀል አደባባይ"],
              matched_alias: "Meskel Square",
              provider_identity: "osm:13995467745",
              latitude: "12.6102971",
              longitude: "37.4701111",
              language: "am",
              alias_language: "en",
              location_type: "LANDMARK",
              category: null,
              city: "Gondar",
              region: "Amhara",
              formatted_address: "Gondar, Amhara, Ethiopia",
              verified: false,
              relevance: "0.75",
            },
          ],
        };
      },
    } as never;
    const reader = new PgGazetteerLocationReader(pool);

    const results = await reader.searchLocations({
      query: "Meskel Square",
      limit: 5,
      language: "en",
      bbox: {
        minLatitude: 12.48,
        minLongitude: 37.38,
        maxLatitude: 12.68,
        maxLongitude: 37.56,
      },
    });

    const sqlCall = calls[0];
    expect(sqlCall?.sql).toContain('matched."alias" AS matched_alias');
    expect(sqlCall?.sql).toContain("'osm:' || pr.\"providerPlaceId\"");
    expect(sqlCall?.sql).toContain('lower(a."alias") LIKE');
    expect(sqlCall?.sql).toContain('lower(a."alias") LIKE $');
    expect(results[0]).toMatchObject({
      matchedAlias: "Meskel Square",
      providerIdentity: "osm:13995467745",
      language: "en",
      name: "መስቀል አደባባይ",
    });
  });

  it("passes the bbox to the geocode provider and filters provider results", async () => {
    let captured: { bbox?: CoordinateBoundingBox } | undefined;
    const provider = {
      name: "test-provider",
      async autocomplete(request: { bbox?: CoordinateBoundingBox }) {
        captured = request;
        return [
          {
            id: "addis",
            name: "Bole Addis",
            latitude: 9.01,
            longitude: 38.75,
          },
          {
            id: "gondar",
            name: "Bole Gondar",
            latitude: 12.6,
            longitude: 37.45,
          },
        ];
      },
      async reverseGeocode() {
        return { address: {} };
      },
    } as never;

    const results = await new ProviderSource(provider, logger).search({
      query: "Bole",
      limit: 5,
      bbox: gondarBbox,
    });

    expect(captured?.bbox).toEqual(gondarBbox);
    expect(results.map((entry) => entry.id)).toEqual(["gondar"]);
  });

  it("converts our lat/lng bbox order to Photon's lon/lat bbox order", async () => {
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({ features: [] }),
    }));
    vi.stubGlobal("fetch", fetchMock);

    await new PhotonGeocodeProvider().autocomplete({
      query: "Bole",
      limit: 5,
      bbox: gondarBbox,
    });

    const url = String(fetchMock.mock.calls[0]?.[0]);
    expect(url).toContain("bbox=37.2%2C12.2%2C38.2%2C13.1");
  });
});
