import { describe, it, expect } from "vitest";
import { generateVectorStyle } from "../../src/presentation/controllers/vector-styles";

const baseUrl = "https://maps.example.test";

function layersFor(style: "dark" | "light"): any[] {
  return generateVectorStyle({ baseUrl, style }).layers;
}

describe("generateVectorStyle POI layers", () => {
  it.each(["dark", "light"] as const)("adds icon-bearing poi layers from the verified source-layer in %s", (style) => {
    const document = generateVectorStyle({ baseUrl, style });
    const layers = document.layers;
    const expected: Array<[string, string, number]> = [
      ["poi-major-symbol", "symbol", 13],
      ["poi-commercial-symbol", "symbol", 15],
    ];

    expect(document.sprite).toBe(`${baseUrl}/api/v1/map/sprites/poi`);
    for (const [id, type, minzoom] of expected) {
      const layer = layers.find((candidate) => candidate.id === id)!;
      expect(layer).toBeDefined();
      expect(layer.type).toBe(type);
      expect(layer.source).toBe("openmaptiles");
      expect(layer["source-layer"]).toBe("poi");
      expect(layer.minzoom).toBe(minzoom);
      expect(JSON.stringify(layer.layout["icon-image"])).toContain("hospital");
      expect(layer.layout["icon-allow-overlap"]).toBe(false);
      expect(layer.layout["icon-anchor"]).toBe("bottom");
    }

    const majorFilter = JSON.stringify(layers.find((layer) => layer.id === "poi-major-symbol")!.filter);
    for (const poiClass of [
      "hospital",
      "college",
      "school",
      "university",
      "stadium",
      "attraction",
      "castle",
      "place_of_worship",
      "bus",
      "airport",
    ]) {
      expect(majorFilter).toContain(poiClass);
    }
    expect(majorFilter).toContain('["<=",["get","rank"],3]');

    const commercialFilter = JSON.stringify(
      layers.find((layer) => layer.id === "poi-commercial-symbol")!.filter,
    );
    for (const poiClass of [
      "bank",
      "atm",
      "hotel",
      "lodging",
      "restaurant",
      "cafe",
      "fast_food",
      "pharmacy",
      "shop",
      "supermarket",
      "fuel",
      "office",
    ]) {
      expect(commercialFilter).toContain(poiClass);
    }
  });

  it.each(["dark", "light"] as const)("requires visible names, not icons alone, in %s", (style) => {
    const document = generateVectorStyle({ baseUrl, style });
    const layers = document.layers;
    const halo = style === "dark" ? "#222222" : "#ffffff";

    expect(document.glyphs).toBe(
      `${baseUrl}/api/v1/map/fonts/{fontstack}/{range}.pbf?v=20261130`,
    );
    for (const id of ["poi-major-symbol", "poi-commercial-symbol"]) {
      const layer = layers.find((candidate) => candidate.id === id)!;
      expect(layer.layout["text-font"]).toEqual(["Noto Sans Regular"]);
      expect(JSON.stringify(layer.layout["text-field"])).toContain("name");
      // Do not let collision handling drop the name while the icon remains.
      expect(layer.layout["text-allow-overlap"]).toBe(true);
      expect(layer.layout["text-optional"]).toBe(false);
      expect(layer.layout["text-padding"]).toBe(4);
      expect(layer.paint["text-halo-color"]).toBe(halo);
    }
  });

  it("keeps buildings at z13 and separates landuse, park and landcover fills", () => {
    const layers = layersFor("dark");
    expect(layers.find((layer) => layer.id === "building")!.minzoom).toBe(13);
    expect(layers.find((layer) => layer.id === "landuse-public")!["source-layer"]).toBe("landuse");

    const landcover = layers.find((layer) => layer.id === "landcover")!;
    const park = layers.find((layer) => layer.id === "landuse-park")!;
    expect(park.paint["fill-color"]).not.toBe(landcover.paint["fill-color"]);
  });
});
