import { describe, expect, it } from "vitest";

import { SearchPipeline } from "../../src/application/use-cases/search-pipeline";
import type { SearchResult } from "../../src/domain/entities";
import type {
  GazetteerLocationRecord,
  ICache,
  IGazetteerLocationReader,
  Logger,
  SearchSourceQuery,
} from "../../src/domain/interfaces";
import { RankingPipeline } from "../../src/domain/services/ranking/ranking-pipeline";
import { GazetteerLocationsSource } from "../../src/infrastructure/search-sources/gazetteer-locations.source";

const logger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
} as unknown as Logger;

const record: GazetteerLocationRecord = {
  id: "loc-addis",
  name: "Addis Ababa",
  aliases: ["አዲስ አበባ", "Addis"],
  matchedAlias: "Addis",
  latitude: 9.0155524,
  longitude: 38.7925776,
  language: "am",
  locationType: "city",
  category: "settlement",
  city: "Addis Ababa",
  region: "Addis Ababa",
  address: "Addis Ababa, Ethiopia",
  verified: true,
  relevance: 0.95,
};

describe("Gazetteer autocomplete source", () => {
  it("maps canonical Location evidence into a local autocomplete result", async () => {
    let captured: SearchSourceQuery | undefined;
    const reader: IGazetteerLocationReader = {
      async searchLocations(query) {
        captured = query;
        return [record];
      },
    };

    const source = new GazetteerLocationsSource(reader, logger);
    const results = await source.search({ query: "Addis", limit: 5, language: "am" });

    expect(source.priority).toBe(85);
    expect(captured).toMatchObject({ query: "Addis", limit: 5, language: "am" });
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: "loc-addis",
      title: "Addis Ababa",
      matchedName: "Addis",
      source: "GAZETTEER",
      language: "am",
      locationType: "city",
      category: "settlement",
      verified: true,
      score: 0.95,
      aliases: ["አዲስ አበባ", "Addis"],
    });
  });

  it("uses the matched English alias for an Amharic-primary Gondar result", async () => {
    const gondarRecord: GazetteerLocationRecord = {
      id: "loc-gondar-meskel",
      name: "መስቀል አደባባይ",
      aliases: ["Meskel Square", "መስቀል አደባባይ"],
      matchedAlias: "Meskel Square",
      latitude: 12.6102971,
      longitude: 37.4701111,
      language: "en",
      verified: false,
      relevance: 0.75,
    };
    const reader: IGazetteerLocationReader = {
      async searchLocations() {
        return [gondarRecord];
      },
    };

    const results = await new GazetteerLocationsSource(reader, logger).search({
      query: "Meskel Square",
      limit: 5,
      language: "en",
      bbox: { minLatitude: 12.48, minLongitude: 37.38, maxLatitude: 12.68, maxLongitude: 37.56 },
    });

    expect(results[0]).toMatchObject({
      title: "መስቀል አደባባይ",
      matchedName: "Meskel Square",
      language: "en",
      aliases: ["Meskel Square", "መስቀል አደባባይ"],
    });
  });

  it("lets local gazetteer evidence override an external duplicate", () => {
    const local: SearchResult = {
      id: "loc-addis",
      title: "Addis Ababa",
      latitude: record.latitude,
      longitude: record.longitude,
      source: "GAZETTEER",
      score: 0.95,
    };
    const external: SearchResult = {
      id: "photon-addis",
      title: "Addis Ababa",
      latitude: record.latitude,
      longitude: record.longitude,
      source: "PROVIDER",
      score: 0.8,
    };

    const merged = new RankingPipeline().merge([[local], [external]]);
    expect(merged).toHaveLength(1);
    expect(merged[0]?.source).toBe("GAZETTEER");
  });

  it("reports the source in pipeline metadata", async () => {
    const reader: IGazetteerLocationReader = { async searchLocations() { return [record]; } };
    const cache = {
      async get() { return null; },
      async set() {},
    } as unknown as ICache;
    const pipeline = new SearchPipeline(
      [new GazetteerLocationsSource(reader, logger)],
      cache,
      logger,
    );

    const result = await pipeline.execute({ query: "Addis", limit: 5 });
    expect(result.results[0]?.source).toBe("GAZETTEER");
    expect(result.meta.sources).toContain("GAZETTEER_LOCATIONS");
    expect(result.meta.degraded).toBe(false);
  });
});
