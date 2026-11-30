import { ENDPOINTS, EndpointDoc } from "./developer-content";

export const COMPONENT_CATEGORIES = [
  "Search & discovery",
  "Map & route UI",
  "Fleet & operations",
  "Saved places",
  "Platform & operations",
] as const;

export type ComponentCategory = (typeof COMPONENT_CATEGORIES)[number];

export type ComponentPreview =
  | "search"
  | "map"
  | "route"
  | "matrix"
  | "nearby"
  | "place"
  | "point"
  | "list"
  | "form"
  | "timeline"
  | "dispatch"
  | "trace"
  | "telemetry"
  | "status"
  | "keys";

export interface ComponentPattern {
  id: string;
  title: string;
  category: ComponentCategory;
  summary: string;
  endpointIds: string[];
  generatorEndpointId: string;
  preview: ComponentPreview;
  integrationNotes: string[];
  boundaries: string[];
}

/**
 * This catalog names documented endpoint IDs only. Endpoint methods, paths,
 * parameters, permissions, access levels, limits, and examples are read from
 * ENDPOINTS at render time; no second API contract is defined here.
 */
export const COMPONENT_PATTERNS: ComponentPattern[] = [
  {
    id: "search-autocomplete",
    title: "Search & autocomplete field",
    category: "Search & discovery",
    summary: "A debounced place picker backed by the ranked autocomplete endpoint with coordinate bias and language selection.",
    endpointIds: ["autocomplete"],
    generatorEndpointId: "autocomplete",
    preview: "search",
    integrationNotes: [
      "q is required and must be at least two characters; limit accepts 1–25 results.",
      "lat and lng bias distance ranking; lang supports en and am where labels exist.",
      "bbox is minLatitude,minLongitude,maxLatitude,maxLongitude and is part of the cache key.",
      "userId is honoured only for trusted service keys; public callers remain anonymous.",
    ],
    boundaries: ["bbox is an inclusive coordinate rectangle, not an administrative boundary."],
  },
  {
    id: "reverse-geocode-card",
    title: "Reverse geocode address card",
    category: "Search & discovery",
    summary: "Turn a driver or customer GPS point into a formatted address and verified administrative levels.",
    endpointIds: ["reverse-geocode"],
    generatorEndpointId: "reverse-geocode",
    preview: "point",
    integrationNotes: [
      "lat and lng are required; radius is in metres and defaults to 50.",
      "Local data is tried before the provider fallback, and the response reports source and degraded state.",
      "The endpoint is read-only and works with the embedded public key.",
    ],
    boundaries: ["Do not write back to the service from a reverse-geocode UI."],
  },
  {
    id: "nearby-discovery",
    title: "Nearby places list",
    category: "Search & discovery",
    summary: "Show places within a metre radius of a map centre, with optional category filtering and distance display.",
    endpointIds: ["nearby"],
    generatorEndpointId: "nearby",
    preview: "nearby",
    integrationNotes: [
      "lat and lng define the centre; radius is metres, not kilometres.",
      "category filters values such as fuel, cafe, or hospital; limit accepts 1–50.",
      "The public key works and no persistent data is written.",
    ],
    boundaries: ["The server-configured maximum radius applies; do not assume an unlimited search area."],
  },
  {
    id: "place-detail-sheet",
    title: "Place detail sheet",
    category: "Search & discovery",
    summary: "Display verified gazetteer record fields and optional point-to-record administrative evidence.",
    endpointIds: ["place-details", "place-hierarchy"],
    generatorEndpointId: "place-details",
    preview: "place",
    integrationNotes: [
      "The id path parameter is a stable place id; reads do not mutate counters.",
      "Hierarchy returns verified levels near a point with radius in metres.",
      "Responses expose source, verified, and evidence fields for truthful display.",
    ],
    boundaries: ["Hierarchy is point-to-record evidence only; no polygon containment is claimed."],
  },
  {
    id: "map-canvas",
    title: "Interactive map canvas",
    category: "Map & route UI",
    summary: "Initialise a client-only map view from the service style document, vector tiles, glyph ranges, and POI sprite icons.",
    endpointIds: ["style", "vector-tiles", "raster-tiles", "fonts", "sprites"],
    generatorEndpointId: "style",
    preview: "map",
    integrationNotes: [
      "Styles use a standard JSON style document; lang supports en, am, and default.",
      "showMainRoads is opt-in; roads are uniform unless true.",
      "Tiles, styles, glyphs, and sprites work keyless; a public key may be supplied for accounting.",
      "POI symbols use the self-hosted sprite atlas; no Google Maps icons or assets are embedded.",
      "Satellite imagery uses /api/v1/map/tiles/satellite/{z}/{x}/{y}.png, not the vector style JSON route; cap the camera at zoom 19.",
      "The Home page live Addis plot passes an inclusive autocomplete bbox and plots only returned coordinates.",
      "Browser map clients cannot set headers, so query-string keys are allowed only on these asset routes.",
    ],
    boundaries: ["Binary tile, glyph, and sprite responses are not JSON envelopes."],
  },
  {
    id: "route-viewer",
    title: "Route viewer with steps",
    category: "Map & route UI",
    summary: "Draw returned GeoJSON geometry, snapped waypoints, distance, duration, and maneuver steps for a multi-point trip.",
    endpointIds: ["route"],
    generatorEndpointId: "route",
    preview: "route",
    integrationNotes: [
      "Send origin, an ordered stops array, destination, profile, alternatives, and steps.",
      "Profiles are explicit: driving/bajaj/motorcycle use the motorized graph; cycling and walking require capable providers.",
      "The compute-only POST accepts an origin-restricted public key and is hard-capped at 60 requests/min.",
    ],
    boundaries: ["stops order is preserved; the service does not reorder or optimise stops."],
  },
  {
    id: "matrix-planner",
    title: "Duration matrix planner",
    category: "Map & route UI",
    summary: "Render an origins × destinations grid with truthful state, estimated cells, unavailable cells, and formatted values.",
    endpointIds: ["matrix"],
    generatorEndpointId: "matrix",
    preview: "matrix",
    integrationNotes: [
      "origins and destinations each accept 1–50 { latitude, longitude } points.",
      "annotations selects duration, distance, or both.",
      "state, estimatedCells, and unavailableCells describe evidence quality.",
    ],
    boundaries: ["Do not infer reliability from the presence of a number in a matrix cell."],
  },
  {
    id: "route-session-authority",
    title: "Canonical route session",
    category: "Fleet & operations",
    summary: "Create, read, and audit the provider-independent route authority for a delivery from a trusted backend.",
    endpointIds: ["route-session-create", "route-session-get", "route-session-by-delivery", "route-session-history"],
    generatorEndpointId: "route-session-create",
    preview: "timeline",
    integrationNotes: [
      "Sessions carry immutable revisions, currentRevision, status, provider, profile, and geometry.",
      "Reads are tenant-scoped and read-through cached; individual revisions come from PostgreSQL history.",
      "Delivery producers create sessions; browsers should read the resolved session through your backend.",
    ],
    boundaries: ["Route sessions are not a driver assignment system."],
  },
  {
    id: "driver-deviation",
    title: "Driver deviation & replan",
    category: "Fleet & operations",
    summary: "Compare a GPS point against planned geometry, then create a new immutable revision when a replan is justified.",
    endpointIds: ["route-session-deviation", "route-session-replan", "route-session-history"],
    generatorEndpointId: "route-session-deviation",
    preview: "route",
    integrationNotes: [
      "Deviation returns on_route, off_route, unavailable, or not_found with distance and threshold.",
      "Replan requires a reason and creates a new revision with a previousRevisionId chain.",
      "History exposes the audit trail returned by PostgreSQL.",
    ],
    boundaries: ["Closed sessions cannot be replanned; old revisions are never modified."],
  },
  {
    id: "saved-places-manager",
    title: "Saved places manager",
    category: "Saved places",
    summary: "List, create, rename, and soft-delete user-owned places from an authenticated application backend.",
    endpointIds: ["saved-places-list", "saved-places-create", "saved-places-update", "saved-places-delete"],
    generatorEndpointId: "saved-places-list",
    preview: "list",
    integrationNotes: [
      "All saved-place operations require a service/admin key and a trusted X-User-Id header.",
      "Create invalidates that user's autocomplete cache; reads exclude soft-deleted places.",
      "label, latitude, and longitude are required on create.",
    ],
    boundaries: ["A public key cannot assert a user identity or call these endpoints."],
  },
  {
    id: "location-enrichment-form",
    title: "Location enrichment form",
    category: "Saved places",
    summary: "Capture an accepted name, gate/floor notes, and an optional saved place for a delivery destination.",
    endpointIds: ["location-enrichment"],
    generatorEndpointId: "location-enrichment",
    preview: "form",
    integrationNotes: [
      "finalName, latitude, and longitude are required; send X-User-Id from a trusted backend.",
      "extraDetails accepts delivery notes such as gate and floor.",
      "savePlace can also persist a saved place in the same flow.",
    ],
    boundaries: ["Enrichment updates recommendations but never boosts location confidence."],
  },
  {
    id: "dispatch-candidate-list",
    title: "Dispatch candidate list",
    category: "Fleet & operations",
    summary: "Rank nearby driver candidates by road ETA and display evidence such as state, confidence, freshness, and assignability.",
    endpointIds: ["dispatch-nearby"],
    generatorEndpointId: "dispatch-nearby",
    preview: "dispatch",
    integrationNotes: [
      "Requires a service/admin key with dispatch:write; the embedded browser key is rejected.",
      "pickup is required; mode, vehicleType, radiusKm, limit, candidates, ranking, deliveryId, and traceId are documented inputs.",
      "Candidates expose roadDistanceMeters, roadDurationSeconds, etaMinutes, locationFreshness, and assignable evidence.",
    ],
    boundaries: ["This endpoint ranks candidates only; it does not assign a driver."],
  },
  {
    id: "gps-trace-match",
    title: "GPS trace match viewer",
    category: "Fleet & operations",
    summary: "Snap a short GPS trace to the road graph and draw the matched coordinates with confidence and profile evidence.",
    endpointIds: ["map-match"],
    generatorEndpointId: "map-match",
    preview: "trace",
    integrationNotes: [
      "coordinates are GeoJSON [longitude, latitude] pairs, 2–100 points.",
      "profile is explicit and the response reports requestedProfile and profileAdjusted.",
      "Requires a service/admin key with map:match.",
    ],
    boundaries: ["status and confidence describe match evidence, not a guarantee of driver behaviour."],
  },
  {
    id: "telemetry-overlay",
    title: "Telemetry evidence overlay",
    category: "Fleet & operations",
    summary: "Ingest driver speed pings for time-bucketed evidence that can inform observed ETA overlays.",
    endpointIds: ["traffic-telemetry"],
    generatorEndpointId: "traffic-telemetry",
    preview: "telemetry",
    integrationNotes: [
      "driverId is stable; pings accept 1–100 entries with lat, lng, speedKmh, optional bearing, and timestamp.",
      "Requires a service/admin key with telemetry:write.",
      "Redis must be available; unavailable telemetry storage returns 503.",
    ],
    boundaries: ["Telemetry is tenant-private evidence, not canonical traffic truth."],
  },
  {
    id: "health-dashboard",
    title: "Health & metrics dashboard",
    category: "Platform & operations",
    summary: "Show process liveness, dependency-aware readiness, and bounded operational metrics without a browser secret.",
    endpointIds: ["health", "health-live", "health-ready", "metrics"],
    generatorEndpointId: "health-ready",
    preview: "status",
    integrationNotes: [
      "/health/live is process-only.",
      "/health/ready checks PostgreSQL, Redis, the event bridge, and configured route providers.",
      "/metrics is Prometheus-style text with coarse labels; keys, tenants, users, and paths stay in logs.",
    ],
    boundaries: ["A healthy liveness response does not prove dependencies are available."],
  },
];

const ENDPOINT_LOOKUP = new Map<string, EndpointDoc>(ENDPOINTS.map((endpoint) => [endpoint.id, endpoint]));

export function componentEndpoint(id: string): EndpointDoc | undefined {
  return ENDPOINT_LOOKUP.get(id);
}

export function endpointsForPattern(pattern: ComponentPattern): EndpointDoc[] {
  return pattern.endpointIds.flatMap((id) => {
    const endpoint = ENDPOINT_LOOKUP.get(id);
    return endpoint ? [endpoint] : [];
  });
}

export function generatorEndpointIds(): string[] {
  return Array.from(new Set(COMPONENT_PATTERNS.map((pattern) => pattern.generatorEndpointId))).filter((id) =>
    ENDPOINT_LOOKUP.has(id),
  );
}

export function filterComponentPatterns(query: string, category: ComponentCategory | "All"): ComponentPattern[] {
  const needle = query.trim().toLowerCase();
  return COMPONENT_PATTERNS.filter((pattern) => {
    if (category !== "All" && pattern.category !== category) return false;
    if (!needle) return true;
    return [pattern.title, pattern.summary, pattern.category, ...pattern.endpointIds]
      .join(" ")
      .toLowerCase()
      .includes(needle);
  });
}
