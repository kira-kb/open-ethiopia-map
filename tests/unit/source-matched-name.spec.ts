import { describe, expect, it } from "vitest";

import { Place, PlaceSource } from "../../src/domain/entities";
import type { SearchResult } from "../../src/domain/entities";
import type { IPlaceRepository, Logger } from "../../src/domain/interfaces";
import { RankingPipeline } from "../../src/domain/services/ranking/ranking-pipeline";
import { selectSourceMatchedName } from "../../src/domain/services/search/source-matched-name";
import { PhotonGeocodeMapper } from "../../src/infrastructure/providers/geocode/mappers/photon-geocode.mapper";
import { PackManLocationsSource } from "../../src/infrastructure/search-sources/packman-locations.source";

const logger = {
  info() {},
  warn() {},
  error() {},
  debug() {},
} as unknown as Logger;

describe("source-provided matched names", () => {
  it("selects exact, prefix, and contained aliases without inventing a name", () => {
    expect(selectSourceMatchedName("Meskel Square", "መስቀል አደባባይ", ["Plaza Meskel", "Meskel Square"]))
      .toBe("Meskel Square");
    expect(selectSourceMatchedName("Square", "መስቀል አደባባይ", ["Meskel Square"]))
      .toBe("Meskel Square");
    expect(selectSourceMatchedName("Gonder", "ጎንደር", ["ጎንደር"]))
      .toBe("ጎንደር");
  });

  it("labels a PackMan Amharic-primary result with its source alias and canonical ID", async () => {
    const place = new Place({
      id: "packman-meskel",
      name: "መስቀል አደባባይ",
      displayName: "መስቀል አደባባይ",
      normalizedName: "መስቀል አደባባይ",
      aliases: ["Meskel Square", "Plaza Meskel"],
      latitude: 12.6102971,
      longitude: 37.4701111,
      city: "Gondar",
      country: "Ethiopia",
      source: PlaceSource.PACKMAN,
      locationId: "canonical-meskel",
    });
    const repo = { async search() { return [place]; } } as unknown as IPlaceRepository;

    const results = await new PackManLocationsSource(repo, logger).search({
      query: "Meskel Square",
      limit: 5,
      language: "en",
    });

    expect(results[0]).toMatchObject({
      title: "መስቀል አደባባይ",
      matchedName: "Meskel Square",
      canonicalLocationId: "canonical-meskel",
    });
  });

  it("deduplicates by canonical location ID and provider identity, keeping the canonical source", () => {
    const canonical: SearchResult = {
      id: "canonical-meskel",
      title: "መስቀል አደባባይ",
      matchedName: "Meskel Square",
      canonicalLocationId: "canonical-meskel",
      latitude: 12.6102971,
      longitude: 37.4701111,
      source: "GAZETTEER",
      score: 1,
    };
    const packman: SearchResult = {
      ...canonical,
      id: "packman-meskel",
      canonicalLocationId: "canonical-meskel",
      source: "PACKMAN",
      score: 0.8,
    };
    const osmCanonical: SearchResult = {
      ...canonical,
      id: "osm-meskel",
      title: "Meskel Square - North Entrance",
      matchedName: "Meskel Square - North Entrance",
      canonicalLocationId: "osm-location",
      providerIdentity: "osm:13995467745",
      address: "Gondar, Amhara, Ethiopia",
    };
    const provider: SearchResult = {
      ...osmCanonical,
      id: "photon-meskel",
      canonicalLocationId: undefined,
      source: "PROVIDER",
      score: 0.7,
    };

    const merged = new RankingPipeline().merge([
      [canonical, osmCanonical],
      [packman],
      [provider],
    ]);

    expect(merged.map((result) => result.id)).toEqual(["canonical-meskel", "osm-meskel"]);
    expect(merged.map((result) => result.source)).toEqual(["GAZETTEER", "GAZETTEER"]);
  });

  it("deduplicates the same named place from different gazetteer sources a few metres apart", () => {
    const osm: SearchResult = {
      id: "osm-dawitt",
      title: "Dawitt's Lions cages",
      matchedName: "Dawitt's Lions cages",
      canonicalLocationId: "osm-location",
      latitude: 12.6087054,
      longitude: 37.4697956,
      address: "Gondar",
      source: "GAZETTEER",
      score: 1,
    };
    const overture: SearchResult = {
      ...osm,
      id: "overture-dawitt",
      canonicalLocationId: "overture-location",
      latitude: 12.608692122222221,
      longitude: 37.46980273333333,
      address: "Gondar, Amhara, Ethiopia",
    };

    const merged = new RankingPipeline().merge([[osm], [overture]]);

    expect(merged).toHaveLength(1);
    expect(merged[0]?.id).toBe("osm-dawitt");
  });

  it("keeps same-name places that are meaningfully far apart", () => {
    const first: SearchResult = {
      id: "branch-1",
      title: "Dawitt's Lions cages",
      matchedName: "Dawitt's Lions cages",
      latitude: 12.6087054,
      longitude: 37.4697956,
      source: "GAZETTEER",
      score: 1,
    };
    const second: SearchResult = {
      ...first,
      id: "branch-2",
      latitude: 12.6287054,
    };

    const merged = new RankingPipeline().merge([[first, second]]);

    expect(merged.map((result) => result.id)).toEqual(["branch-1", "branch-2"]);
  });

  it("normalizes the Photon OSM object identity for provider deduplication", () => {
    const places = new PhotonGeocodeMapper().mapAutocomplete({
      features: [{
        geometry: { type: "Point", coordinates: [37.4701111, 12.6102971] },
        properties: {
          osm_id: 13995467745,
          osm_type: "N",
          name: "መስቀል አደባባይ",
        },
      }],
    }, PlaceSource.PHOTON);

    expect(places[0]?.providerPlaceId).toBe("osm:13995467745");
  });
});
