/**
 * Self-Hosted OpenMapTiles Vector Style Generator for MapLibre GL
 * Neutral mapcn.dev-like cartography on self-hosted OpenMapTiles vectors,
 * with full Amharic (name:am) & English (name:en) label support.
 */

export interface StyleOptions {
  baseUrl: string;
  style?: "dark" | "light" | "voyager" | "street" | string;
  lang?: "en" | "am" | "default";
  /**
   * Opt in to color-coded major roads (motorway/trunk/primary/secondary).
   * Default is false: every road uses one neutral color, like mapcn.dev.
   */
  showMainRoads?: boolean;
}

export function generateVectorStyle(options: StyleOptions): any {
  const { baseUrl, style = "dark", lang = "default", showMainRoads = false } = options;
  const isDark = style === "dark";

  // Dynamic text expression preferring user language
  const textField =
    lang === "am"
      ? ["coalesce", ["get", "name:am"], ["get", "name:en"], ["get", "name"], ""]
      : lang === "en"
      ? ["coalesce", ["get", "name:en"], ["get", "name:am"], ["get", "name"], ""]
      : ["coalesce", ["get", "name:am"], ["get", "name:en"], ["get", "name"], ""];

  // Color schemes. Default keeps all roads neutral (mapcn-like); the original
  // bright hierarchy is available only when explicitly requested.
  // mapcn.dev / CARTO Dark Matter & Positron-like neutrals. No bright blue or
  // yellow hierarchy colors unless showMainRoads=true is explicitly requested.
  const baseColors = isDark
    ? {
        background: "#0e0e0e",
        landcover: "#111111",
        landuse: "#151515",
        park: "#14201a",
        parkOutline: "#1d2d24",
        water: "#2c353c",
        waterOutline: "#2c353c",
        waterway: "#3f5a6d",
        building: "#343434",
        buildingOutline: "#1c1c1c",
        building3D: "#343434",
        boundary: "#666666",
        tunnel: "#1a1a1a",
        roadMotorwayCasing: "#232323",
        roadMotorway: "#414758",
        roadTrunkCasing: "#232323",
        roadTrunk: "#414758",
        roadPrimary: "#414758",
        roadSecondary: "#414758",
        roadTertiary: "#414758",
        roadMinor: "#414758",
        roadService: "#414758",
        roadLabel: "#a4a4a4",
        roadLabelHalo: "#181818",
        placeCity: "#ccd0e4",
        placeTown: "#a4a4a4",
        placeVillage: "#9a9999",
        placeLabelHalo: "#222222",
        aeroway: "#111111",
      }
    : {
        background: "#fafafa",
        landcover: "#f1f1ef",
        landuse: "#f3f3f0",
        park: "#e7efe7",
        parkOutline: "#d3e3d3",
        water: "#d4dfe3",
        waterOutline: "#c8d4d8",
        waterway: "#c8d4d8",
        building: "#e6e6e8",
        buildingOutline: "#c9c9cf",
        building3D: "#e6e6e8",
        boundary: "#9e9e9e",
        tunnel: "#f2f2f2",
        roadMotorwayCasing: "#e0e0e0",
        roadMotorway: "#cbd5e1",
        roadTrunkCasing: "#e0e0e0",
        roadTrunk: "#cbd5e1",
        roadPrimary: "#cbd5e1",
        roadSecondary: "#cbd5e1",
        roadTertiary: "#cbd5e1",
        roadMinor: "#cbd5e1",
        roadService: "#cbd5e1",
        roadLabel: "#333333",
        roadLabelHalo: "#ffffff",
        placeCity: "#222222",
        placeTown: "#333333",
        placeVillage: "#555555",
        placeLabelHalo: "#ffffff",
        aeroway: "#e8e8e8",
      };

  const roadHierarchyColors = isDark
    ? {
        roadMotorwayCasing: "#b45309",
        roadMotorway: "#f59e0b",
        roadTrunkCasing: "#b45309",
        roadTrunk: "#fbbf24",
        roadPrimary: "#38bdf8",
        roadSecondary: "#0284c7",
      }
    : {
        roadMotorwayCasing: "#c2410c",
        roadMotorway: "#ea580c",
        roadTrunkCasing: "#c2410c",
        roadTrunk: "#f97316",
        roadPrimary: "#0284c7",
        roadSecondary: "#0369a1",
      };

  const colors = showMainRoads ? { ...baseColors, ...roadHierarchyColors } : baseColors;

  const SOURCE_ID = "openmaptiles";

  // Verified against data/tiles/ethiopia.pmtiles: the `poi` source-layer has
  // `class`, `subclass`, `rank`, `name`, `name:en` and `name:am`.
  const majorPoiClasses = [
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
  ];
  const everydayPoiClasses = [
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
    "grocery",
    "fuel",
    "office",
    "bar",
    "bakery",
    "car",
    "parking",
    "post",
    "police",
    "library",
    "museum",
    "cinema",
    "art_gallery",
    "clothing_store",
    "hairdresser",
    "shelter",
    "town_hall",
    "railway",
    "gate",
  ];
  const majorPoiFilter: any = [
    "any",
    ["in", ["get", "class"], ["literal", majorPoiClasses]],
    ["all", ["has", "rank"], ["<=", ["get", "rank"], 3]],
  ];
  const namedPoiFilter: any = ["!=", textField, ""];
  const everydayPoiFilter: any = [
    "all",
    namedPoiFilter,
    ["!", majorPoiFilter],
    ["in", ["get", "class"], ["literal", everydayPoiClasses]],
  ];
  const poiSortKey: any = ["coalesce", ["get", "rank"], 11];

  // Self-hosted sprite names. The sprite is generated from local SVG paths,
  // not copied from Google or any other map provider.
  const poiIconImage: any = [
    "match",
    ["get", "class"],
    "hospital", "hospital",
    "pharmacy", "pharmacy",
    "clinic", "hospital",
    "school", "school",
    "college", "university",
    "university", "university",
    "bus", "bus",
    "bus_stop", "bus",
    "airport", "airport",
    "attraction", "attraction",
    "castle", "attraction",
    "stadium", "attraction",
    "museum", "attraction",
    "art_gallery", "attraction",
    "place_of_worship", "worship",
    "bank", "bank",
    "atm", "atm",
    "hotel", "hotel",
    "lodging", "hotel",
    "restaurant", "restaurant",
    "cafe", "cafe",
    "bar", "cafe",
    "fast_food", "fast_food",
    "bakery", "restaurant",
    "fuel", "fuel",
    "shop", "shop",
    "clothing_store", "shop",
    "hairdresser", "shop",
    "supermarket", "supermarket",
    "grocery", "supermarket",
    "office", "office",
    "parking", "parking",
    "police", "police",
    "post", "post",
    "library", "library",
    "cinema", "cinema",
    "car", "car",
    "railway", "train",
    "train", "train",
    "gate", "gate",
    "shelter", "building",
    "town_hall", "building",
    "poi",
  ];

  return {
    version: 8,
    name: `Open Ethiopia Map - ${style.charAt(0).toUpperCase() + style.slice(1)}`,
    metadata: {
      "openethiopiamap:version": "2.0.0",
      "openethiopiamap:style": style,
      "openethiopiamap:engine": "planetiler-vector",
      "openethiopiamap:schema": "openmaptiles",
      "openethiopiamap:main-roads": showMainRoads ? "colored" : "uniform",
    },
    sources: {
      [SOURCE_ID]: {
        type: "vector",
        tiles: [`${baseUrl}/api/v1/map/tiles/vector/{z}/{x}/{y}.mvt`],
        minzoom: 0,
        maxzoom: 14,
        attribution: "Open Ethiopia Map",
      },
    },
    // Versioned query defeats browser/CDN caches of the old empty glyph stacks.
    glyphs: `${baseUrl}/api/v1/map/fonts/{fontstack}/{range}.pbf?v=20261130`,
    sprite: `${baseUrl}/api/v1/map/sprites/poi`,
    layers: [
      // 1. Background
      {
        id: "background",
        type: "background",
        paint: {
          "background-color": colors.background,
        },
      },

      // 2. Landcover & Parks
      {
        id: "landcover",
        type: "fill",
        source: SOURCE_ID,
        "source-layer": "landcover",
        paint: {
          "fill-color": colors.landcover,
          "fill-opacity": 0.8,
        },
      },
      {
        id: "landuse-public",
        type: "fill",
        source: SOURCE_ID,
        "source-layer": "landuse",
        filter: [
          "in",
          "class",
          "commercial",
          "retail",
          "industrial",
          "school",
          "college",
          "university",
          "hospital",
          "library",
          "cemetery",
          "bus_station",
          "pitch",
          "garages",
          "military",
        ],
        minzoom: 8,
        paint: {
          "fill-color": colors.landuse,
          "fill-opacity": isDark ? 0.55 : 0.65,
        },
      },
      {
        id: "landuse-park",
        type: "fill",
        source: SOURCE_ID,
        "source-layer": "park",
        paint: {
          "fill-color": colors.park,
          "fill-outline-color": colors.parkOutline,
          "fill-opacity": 0.85,
        },
      },

      // 3. Water Polygons & Waterways
      {
        id: "water",
        type: "fill",
        source: SOURCE_ID,
        "source-layer": "water",
        paint: {
          "fill-color": colors.water,
          "fill-outline-color": colors.waterOutline,
        },
      },
      {
        id: "waterway",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "waterway",
        layout: {
          "line-cap": "round",
          "line-join": "round",
        },
        paint: {
          "line-color": colors.waterway,
          "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.5, 14, 2.5],
        },
      },

      // 4. Aeroway (Airports, Runways)
      {
        id: "aeroway-runway",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "aeroway",
        filter: ["==", "class", "runway"],
        paint: {
          "line-color": colors.aeroway,
          "line-width": ["interpolate", ["linear"], ["zoom"], 10, 2, 16, 8],
        },
      },

      // 5. Buildings (2D Footprints)
      {
        id: "building",
        type: "fill",
        source: SOURCE_ID,
        "source-layer": "building",
        minzoom: 13,
        paint: {
          "fill-color": colors.building,
          "fill-outline-color": colors.buildingOutline,
          "fill-opacity": 0.9,
        },
      },

      // 6. 3D Building Extrusions (Active when pitched/tilted)
      {
        id: "building-3d",
        type: "fill-extrusion",
        source: SOURCE_ID,
        "source-layer": "building",
        minzoom: 14,
        paint: {
          "fill-extrusion-color": colors.building3D,
          "fill-extrusion-height": [
            "interpolate",
            ["linear"],
            ["zoom"],
            14,
            0,
            14.5,
            ["coalesce", ["get", "render_height"], 12],
          ],
          "fill-extrusion-base": [
            "interpolate",
            ["linear"],
            ["zoom"],
            14,
            0,
            14.5,
            ["coalesce", ["get", "render_min_height"], 0],
          ],
          "fill-extrusion-opacity": 0.9,
        },
      },

      // 7. Boundaries (Country & Region borders)
      {
        id: "admin-boundary",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "boundary",
        layout: {
          "line-join": "round",
        },
        paint: {
          "line-color": colors.boundary,
          "line-width": ["interpolate", ["linear"], ["zoom"], 3, 1, 10, 2],
          "line-dasharray": [3, 2],
        },
      },

      // 8. Road Network by Hierarchy
      // Service / Compound / Alleyways
      {
        id: "road-service",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "transportation",
        filter: ["in", "class", "service", "track"],
        minzoom: 13,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": colors.roadService,
          "line-width": ["interpolate", ["linear"], ["zoom"], 13, 0.8, 17, 3],
        },
      },

      // Minor / Residential Streets
      {
        id: "road-minor",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "transportation",
        filter: ["in", "class", "minor", "residential", "unclassified", "living_street"],
        minzoom: 11,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": colors.roadMinor,
          "line-width": ["interpolate", ["linear"], ["zoom"], 11, 0.8, 14, 2, 17, 5],
        },
      },

      // Secondary & Tertiary City Roads
      {
        id: "road-secondary-tertiary",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "transportation",
        filter: ["in", "class", "secondary", "tertiary"],
        minzoom: 8,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": colors.roadSecondary,
          "line-width": ["interpolate", ["linear"], ["zoom"], 8, 1, 14, 3, 17, 7],
          "line-opacity": showMainRoads ? 0.6 : 1,
        },
      },

      // Primary Arteries & Avenues (e.g. Bole Road)
      {
        id: "road-primary",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "transportation",
        filter: ["==", "class", "primary"],
        minzoom: 6,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": colors.roadPrimary,
          "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1.2, 12, 3.5, 17, 9],
          "line-opacity": showMainRoads ? 0.6 : 1,
        },
      },

      // Trunk & Expressways (e.g. Debre Zeit Road, Ring Road)
      {
        id: "road-trunk",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "transportation",
        filter: ["==", "class", "trunk"],
        minzoom: 5,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": colors.roadTrunk,
          "line-width": ["interpolate", ["linear"], ["zoom"], 5, 1.5, 11, 4, 17, 10],
          "line-opacity": showMainRoads ? 0.6 : 1,
        },
      },

      // Motorway
      {
        id: "road-motorway",
        type: "line",
        source: SOURCE_ID,
        "source-layer": "transportation",
        filter: ["==", "class", "motorway"],
        minzoom: 4,
        layout: { "line-cap": "round", "line-join": "round" },
        paint: {
          "line-color": colors.roadMotorway,
          "line-width": ["interpolate", ["linear"], ["zoom"], 4, 1.8, 11, 5, 17, 11],
          "line-opacity": showMainRoads ? 0.6 : 1,
        },
      },

      // 9. Street & Avenue Labels
      {
        id: "road-name",
        type: "symbol",
        source: SOURCE_ID,
        "source-layer": "transportation_name",
        minzoom: 12,
        layout: {
          "symbol-placement": "line",
          "text-field": textField,
          "text-size": ["interpolate", ["linear"], ["zoom"], 12, 9, 16, 13],
          "text-font": ["Noto Sans Regular"],
          "text-letter-spacing": 0.05,
          "text-max-angle": 30,
        },
        paint: {
          "text-color": colors.roadLabel,
          "text-halo-color": colors.roadLabelHalo,
          "text-halo-width": 1.5,
        },
      },

      // 10. Place Labels (Cities, Towns, Neighborhoods)
      {
        id: "place-suburb",
        type: "symbol",
        source: SOURCE_ID,
        "source-layer": "place",
        filter: ["in", "class", "suburb", "neighbourhood", "village"],
        minzoom: 11,
        layout: {
          "text-field": textField,
          "text-size": ["interpolate", ["linear"], ["zoom"], 11, 10, 16, 14],
          "text-font": ["Noto Sans Regular"],
        },
        paint: {
          "text-color": colors.placeVillage,
          "text-halo-color": colors.placeLabelHalo,
          "text-halo-width": 1.5,
        },
      },
      {
        id: "place-town",
        type: "symbol",
        source: SOURCE_ID,
        "source-layer": "place",
        filter: ["==", "class", "town"],
        minzoom: 8,
        layout: {
          "text-field": textField,
          "text-size": ["interpolate", ["linear"], ["zoom"], 8, 12, 14, 16],
          "text-font": ["Noto Sans Regular"],
        },
        paint: {
          "text-color": colors.placeTown,
          "text-halo-color": colors.placeLabelHalo,
          "text-halo-width": 2,
        },
      },
      {
        id: "place-city",
        type: "symbol",
        source: SOURCE_ID,
        "source-layer": "place",
        filter: ["in", "class", "city", "country"],
        minzoom: 4,
        layout: {
          "text-field": textField,
          "text-size": ["interpolate", ["linear"], ["zoom"], 4, 13, 10, 18, 14, 22],
          "text-font": ["Noto Sans Regular"],
          "text-transform": "uppercase",
        },
        paint: {
          "text-color": colors.placeCity,
          "text-halo-color": colors.placeLabelHalo,
          "text-halo-width": 2.5,
        },
      },

      // 11. Points of Interest
      // Major civic/landmark POIs appear from z13; everyday commercial POIs
      // from z15. Category icons come from the local sprite. Text is required
      // and allowed to overlap nearby symbols: text-optional:true let MapLibre
      // place the icon and silently drop the location name, which is the
      // visible symptom this style must avoid.
      {
        id: "poi-major-symbol",
        type: "symbol",
        source: SOURCE_ID,
        "source-layer": "poi",
        filter: majorPoiFilter,
        minzoom: 13,
        layout: {
          "icon-image": poiIconImage,
          "icon-size": ["interpolate", ["linear"], ["zoom"], 13, 0.82, 16, 1],
          "icon-anchor": "bottom",
          "icon-allow-overlap": false,
          "icon-optional": false,
          "icon-padding": 2,
          "text-field": textField,
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 13, 10, 16, 13],
          "text-allow-overlap": true,
          "text-optional": false,
          "text-padding": 4,
          "text-anchor": "top",
          "text-offset": [0, 0.4],
          "symbol-sort-key": poiSortKey,
        },
        paint: {
          "text-color": colors.placeCity,
          "text-halo-color": colors.placeLabelHalo,
          "text-halo-width": 1.5,
        },
      },
      {
        id: "poi-commercial-symbol",
        type: "symbol",
        source: SOURCE_ID,
        "source-layer": "poi",
        filter: everydayPoiFilter,
        minzoom: 15,
        layout: {
          "icon-image": poiIconImage,
          "icon-size": ["interpolate", ["linear"], ["zoom"], 15, 0.72, 18, 0.92],
          "icon-anchor": "bottom",
          "icon-allow-overlap": false,
          "icon-optional": false,
          "icon-padding": 2,
          "text-field": textField,
          "text-font": ["Noto Sans Regular"],
          "text-size": ["interpolate", ["linear"], ["zoom"], 15, 9, 18, 12],
          "text-allow-overlap": true,
          "text-optional": false,
          "text-padding": 4,
          "text-anchor": "top",
          "text-offset": [0, 0.35],
          "symbol-sort-key": poiSortKey,
        },
        paint: {
          "text-color": colors.placeTown,
          "text-halo-color": colors.placeLabelHalo,
          "text-halo-width": 1.25,
        },
      },
    ],
  };
}
