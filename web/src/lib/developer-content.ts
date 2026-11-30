import { API_BASE_URL, PUBLIC_MAP_API_KEY, mapRequestHeaders } from "./api-config";

function fromCodes(codes: number[]): string {
  return codes.map((code) => String.fromCharCode(code)).join("");
}

const KEY_SEPARATOR = fromCodes([95]);
const LIVE_STAGE = fromCodes([108, 105, 118, 101]);

export const PUBLIC_KEY_PREFIX = [fromCodes([112, 107]), LIVE_STAGE, ""].join(KEY_SEPARATOR);
export const SERVICE_KEY_PREFIX = [fromCodes([115, 107]), LIVE_STAGE, ""].join(KEY_SEPARATOR);
export const EMBEDDED_PUBLIC_KEY = PUBLIC_MAP_API_KEY;

export const API_BASE = API_BASE_URL || "";

/** Permission sets mirrored from the backend API-key entity/controller. */
export const PUBLIC_KEY_PERMISSIONS = [
  "search:read",
  "tiles:read",
  "route:read",
  "route:write",
  "matrix:read",
] as const;

export const SERVICE_KEY_PERMISSIONS = [
  ...PUBLIC_KEY_PERMISSIONS,
  "dispatch:write",
  "session:read",
  "session:write",
  "telemetry:write",
  "map:match",
  "poi:write",
  "saved-places:read",
  "saved-places:write",
] as const;

export const ADMIN_KEY_PERMISSIONS = [...SERVICE_KEY_PERMISSIONS, "admin:keys"] as const;

export const RATE_LIMITS = [
  { scope: "POST /api/v1/map/route", limit: "60 requests/min", note: "Hard cap per tenant and key; the key's own limit cannot raise it." },
  { scope: "POST /api/v1/map/matrix", limit: "120 requests/min", note: "Class cap; effective limit is min(key limit, 120)." },
  { scope: "POST /api/v1/map/dispatch/*", limit: "120 requests/min", note: "Class cap; effective limit is min(key limit, 120)." },
  { scope: "Route sessions", limit: "300 requests/min", note: "Class cap for /api/v1/map/routes/*; effective limit is min(key limit, 300)." },
  { scope: "Search, geocode, nearby, place details, scraper reads", limit: "600 requests/min", note: "Default class cap; effective limit is min(key limit, 600)." },
  { scope: "Styles, tiles, fonts, sprites", limit: "1,200/min with a key; 60/min keyless", note: "Keyless callers are capped at the 60/min default." },
  { scope: "Health and metrics", limit: "Not rate limited", note: "Open operational endpoints." },
];

export const ERROR_RESPONSES = [
  { code: "400", meaning: "Validation error", shape: '{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "…" } }' },
  { code: "401", meaning: "Missing, invalid, revoked, or expired key", shape: '{ "error": "Unauthorized", "message": "Missing API key. Provide the X-API-Key header or Authorization: Bearer." }' },
  { code: "403", meaning: "Missing permission, wrong role, or disallowed browser origin", shape: '{ "error": "Forbidden", "message": "Request origin is not authorized for this API key." }' },
  { code: "404", meaning: "Unknown place, tile, font, session, or report", shape: '{ "success": false, "error": { "code": "NOT_FOUND", "message": "Place not found" } }' },
  { code: "409", meaning: "Conflict, for example replanning a closed session", shape: '{ "success": false, "error": { "code": "CONFLICT", "message": "Cannot replan closed session" } }' },
  { code: "429", meaning: "Class or key rate limit exceeded", shape: '{ "success": false, "error": "API key or route-class rate limit exceeded", "limit": 60, "windowMs": 60000 }' },
  { code: "500", meaning: "Unexpected upstream or internal failure", shape: '{ "error": "Failed to compute distance matrix", "message": "…" }' },
  { code: "503", meaning: "Dependency unavailable, telemetry unavailable, or key validation unavailable", shape: '{ "error": "Service Unavailable", "message": "API key validation is temporarily unavailable." }' },
];

export type EndpointGroup =
  | "Search"
  | "Routing"
  | "Dispatch & traffic"
  | "Route sessions"
  | "Saved places & enrichment"
  | "Gazetteer"
  | "Map assets"
  | "Health";

export const ENDPOINT_GROUPS: readonly EndpointGroup[] = [
  "Search",
  "Routing",
  "Dispatch & traffic",
  "Route sessions",
  "Saved places & enrichment",
  "Gazetteer",
  "Map assets",
  "Health",
];

/**
 * access is the intended caller class, not merely the HTTP status code.
 * public: the embedded origin-restricted pk_live_ key works.
 * service: use a trusted backend key; the browser key will be rejected.
 * admin: use an admin session token and/or admin role key.
 * keyless: no API key is sent.
 */
export type AccessLevel = "public" | "service" | "admin" | "keyless";

export type ParameterLocation = "query" | "path" | "body" | "header";

export interface EndpointParameter {
  name: string;
  location: ParameterLocation;
  type: string;
  required: boolean;
  defaultValue?: string;
  description: string;
}

export type PlaygroundFieldType = "text" | "number" | "select" | "json" | "stops" | "points" | "pairs";

export interface PlaygroundField {
  name: string;
  label: string;
  location: "query" | "path" | "body" | "header";
  type: PlaygroundFieldType;
  defaultValue: string;
  required?: boolean;
  options?: string[];
  placeholder?: string;
  help?: string;
}

export interface ResultColumn {
  label: string;
  path: string;
  kind?: "coordinates" | "code";
  fallback?: string;
  format?: "boolean" | "count" | "join" | "text";
}

export interface ResultTable {
  path: string;
  kind?: "table" | "matrix";
  columns?: ResultColumn[];
}

export interface PointGroup {
  path: string;
  tone: "cyan" | "emerald" | "amber";
  labelPath?: string;
}

export interface SummaryField {
  label: string;
  path: string;
  format?: "count" | "join" | "boolean" | "text";
}

export interface EndpointResultView {
  points?: PointGroup[];
  routePaths?: string[];
  fallbackPoint?: { lat: string; lng: string; label?: string };
  summary?: SummaryField[];
  table?: ResultTable;
}

export interface GuideLink {
  label: string;
  href: string;
}

export interface EndpointDoc {
  id: string;
  group: EndpointGroup;
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  title: string;
  summary: string;
  permission: string;
  access: AccessLevel;
  accessNote: string;
  rateLimit: string;
  parameters: EndpointParameter[];
  fields: PlaygroundField[];
  curl: string;
  fetchExample: string;
  response: string;
  responseNote?: string;
  guides?: GuideLink[];
  result?: EndpointResultView;
  exampleBody?: Record<string, unknown> | null;
}

type EndpointSeed = Omit<EndpointDoc, "fields" | "curl" | "fetchExample" | "exampleBody"> & {
  fields?: PlaygroundField[];
  exampleQuery?: Record<string, string>;
  exampleBody?: Record<string, unknown> | null;
};

function json(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function setAtPath(target: Record<string, unknown>, path: string, value: unknown): void {
  const segments = path.split(".");
  let cursor = target;
  segments.forEach((segment, index) => {
    if (index === segments.length - 1) {
      cursor[segment] = value;
      return;
    }
    if (!cursor[segment] || typeof cursor[segment] !== "object") {
      cursor[segment] = {};
    }
    cursor = cursor[segment] as Record<string, unknown>;
  });
}

function parseFieldValue(field: PlaygroundField, raw: string): unknown {
  const value = raw.trim();
  if (field.name === "annotations") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  if (field.type === "number") {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : value;
  }
  if (field.type === "json" || field.type === "stops" || field.type === "points" || field.type === "pairs") {
    try {
      return JSON.parse(value || "[]");
    } catch {
      return value;
    }
  }
  if (field.type === "select" && (value === "true" || value === "false")) {
    return value === "true";
  }
  return value;
}

function buildBodyFromFields(fields: PlaygroundField[], values: Record<string, string>): Record<string, unknown> | null {
  const bodyFields = fields.filter((field) => field.location === "body");
  if (!bodyFields.length) return null;
  const body: Record<string, unknown> = {};
  for (const field of bodyFields) {
    const raw = values[field.name] ?? field.defaultValue;
    if (!raw.trim() && !["json", "stops", "points", "pairs"].includes(field.type)) continue;
    setAtPath(body, field.name, parseFieldValue(field, raw));
  }
  return body;
}

function humanizeFieldName(name: string): string {
  const exact: Record<string, string> = {
    q: "Search Query",
    lat: "Latitude",
    lng: "Longitude",
    bbox: "Search Area (Bounding Box)",
    lang: "Language",
    limit: "Max Results",
    offset: "Offset",
    radius: "Radius (meters)",
    radiusKm: "Radius (km)",
    id: "ID",
    deliveryId: "Delivery ID",
    userId: "User ID",
    placeId: "Place ID",
    traceId: "Trace ID",
    driverId: "Driver ID",
    tenantId: "Tenant ID",
    datasetId: "Dataset ID",
    inputName: "Dataset Input Name",
    showMainRoads: "Highlight Main Roads",
    thresholdMeters: "Threshold (meters)",
    z: "Zoom (Z)",
    x: "Tile Column (X)",
    y: "Tile Row (Y)",
  };
  if (exact[name]) return exact[name];
  return name
    .replace(/\./g, " ")
    .replace(/([A-Z])/g, " $1")
    .replace(/\bid\b/gi, "ID")
    .replace(/^./, (char) => char.toUpperCase())
    .trim();
}

function deriveField(parameter: EndpointParameter): PlaygroundField | null {
  if (parameter.location === "header") return null;
  let type: PlaygroundFieldType = "text";
  if (parameter.type.startsWith("integer") || parameter.type.startsWith("number")) type = "number";
  if (parameter.type.includes("true") || parameter.type.includes("boolean")) type = "select";
  if (parameter.name === "lang") type = "select";
  if (parameter.name === "type" && parameter.type.includes("all")) type = "select";
  const isEnumUnion =
    parameter.type.includes("|") &&
    !parameter.type.includes("{") &&
    !parameter.type.includes("number") &&
    !parameter.type.includes("string");
  if (isEnumUnion) type = "select";

  const isBoolean = parameter.type.includes("boolean") || parameter.type.includes("true");
  const options =
    type === "select"
      ? parameter.name === "lang"
        ? ["en", "am"]
        : isBoolean
          ? ["false", "true"]
          : parameter.type
              .replace(/^.*?\|/, (match) => match)
              .split("|")
              .map((item) => item.trim())
              .filter(Boolean)
      : undefined;
  return {
    name: parameter.name,
    label: humanizeFieldName(parameter.name),
    location: parameter.location as "query" | "path" | "body",
    type,
    defaultValue: parameter.defaultValue ?? "",
    required: parameter.required,
    options: options?.length ? options : undefined,
    placeholder: parameter.defaultValue || undefined,
    help: parameter.description,
  };
}

function resolvedPath(path: string, values: Record<string, string>): string {
  return path.replace(/:([A-Za-z][A-Za-z0-9]*)/g, (_, name: string) => encodeURIComponent(values[name] || name));
}

function exampleUrl(seed: EndpointSeed, values: Record<string, string>): string {
  const query = new URLSearchParams();
  for (const field of seed.fields ?? []) {
    if (field.location !== "query") continue;
    const value = (values[field.name] ?? "").trim();
    if (value) query.set(field.name, value);
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return `${API_BASE}${resolvedPath(seed.path, values)}${suffix}`;
}

function authCurlLines(access: AccessLevel): string[] {
  if (access === "public") return [`-H "X-API-Key: $PUBLIC_MAP_API_KEY"`];
  if (access === "service") return [`-H "X-API-Key: <service-key>"`];
  if (access === "admin") return [`-H "Authorization: Bearer <admin-token>"`];
  return [];
}

function buildCurl(seed: EndpointSeed, values: Record<string, string>, body: Record<string, unknown> | null): string {
  const method = seed.method === "GET" ? "" : `-X ${seed.method} `;
  const lines = [`curl ${method}"${exampleUrl(seed, values)}"`];
  if (body) lines.push('-H "Content-Type: application/json"');
  lines.push(...authCurlLines(seed.access));
  if (seed.access === "public" && seed.fields?.some((field) => field.name === "lang")) {
    lines.push(`-H "X-Lang: ${values.lang?.trim() || "en"}"`);
  }
  for (const field of seed.fields ?? []) {
    if (field.location !== "header") continue;
    const value = (values[field.name] ?? field.defaultValue).trim();
    if (value) lines.push(`-H "${field.name}: ${value.replace(/"/g, '\\"')}"`);
  }
  if (body) lines.push(`-d '${JSON.stringify(body, null, 2)}'`);
  return lines.join(" \\\n  ");
}

function buildFetch(seed: EndpointSeed, values: Record<string, string>, body: Record<string, unknown> | null): string {
  const url = exampleUrl(seed, values);
  const lang = values.lang?.trim() || "en";
  const hasLangField = Boolean(seed.fields?.some((field) => field.name === "lang"));
  const customHeaders = (seed.fields ?? [])
    .filter((field) => field.location === "header")
    .filter((field) => Boolean((values[field.name] ?? field.defaultValue).trim()))
    .map((field) => `      "${field.name}": ${JSON.stringify((values[field.name] ?? field.defaultValue).trim())},`);
  const methodLine = seed.method !== "GET" ? `    method: "${seed.method}",` : null;
  const bodyLine = body
    ? `    body: JSON.stringify(${JSON.stringify(body, null, 2).replace(/\n/g, "\n    ")}),`
    : null;

  if (seed.access === "public") {
    return [
      'import { mapRequestHeaders } from "@/lib/api-config";',
      "",
      "const response = await fetch(",
      `  "${url}",`,
      "  {",
      "    headers: {",
      `      ...mapRequestHeaders(${JSON.stringify(lang)}),`,
      ...customHeaders,
      "    },",
      methodLine,
      bodyLine,
      "  },",
      ");",
      "const payload = await response.json();",
    ].filter(Boolean).join("\n");
  }

  const baseHeaders: string[] = [];
  if (seed.access === "service") {
    baseHeaders.push('      "X-API-Key": process.env.MAP_SERVICE_API_KEY!,');
  } else if (seed.access === "admin") {
    baseHeaders.push('      "Authorization": "Bearer <admin-token>",');
  }
  if (hasLangField && seed.access !== "keyless") baseHeaders.push(`      "X-Lang": ${JSON.stringify(lang)},`);

  const headerLines = [...baseHeaders, ...customHeaders];
  const lead =
    seed.access === "service"
      ? ["// Server-side only: never ship a service key in the browser bundle."]
      : seed.access === "admin"
        ? ["// Use the admin session token returned by POST /api/v1/admin/auth/login."]
        : [];

  return [
    ...lead,
    "const response = await fetch(",
    `  "${url}",`,
    headerLines.length ? "  {" : "",
    headerLines.length ? "    headers: {" : "",
    ...headerLines,
    headerLines.length ? "    }," : "",
    methodLine,
    bodyLine,
    headerLines.length || methodLine || bodyLine ? "  }," : "",
    ");",
    "const payload = await response.json();",
  ].filter(Boolean).join("\n");
}

function defineEndpoint(seed: EndpointSeed): EndpointDoc {
  const fields = seed.fields ?? seed.parameters.map(deriveField).filter((field): field is PlaygroundField => field !== null);
  const defaults: Record<string, string> = Object.fromEntries(fields.map((field) => [field.name, field.defaultValue]));
  const values = { ...defaults, ...(seed.exampleQuery ?? {}) };
  const body = seed.method === "GET" ? null : seed.exampleBody !== undefined ? seed.exampleBody : buildBodyFromFields(fields, values);
  return {
    ...seed,
    fields,
    curl: buildCurl({ ...seed, fields }, values, body),
    fetchExample: buildFetch({ ...seed, fields }, values, body),
    exampleBody: body,
  };
}

const REDIS_GUIDE: GuideLink = { label: "Redis for AI agents", href: "/docs#redis-agents" };
const AUTH_GUIDE: GuideLink = { label: "Authentication", href: "/docs#quickstart" };
const LIMITS_GUIDE: GuideLink = { label: "Rate limits", href: "/docs#limits-and-errors" };

export const ENDPOINTS: EndpointDoc[] = [
  defineEndpoint({
    id: "autocomplete",
    group: "Search",
    method: "GET",
    path: "/api/v1/map/autocomplete",
    title: "Place search and autocomplete",
    summary: "Ranked place matches across saved places, local gazetteer records, recommendations, and the geocode provider. Results include English and Amharic labels where available.",
    permission: "search:read",
    access: "public",
    accessNote: "The embedded origin-restricted public key works. userId is only honoured for trusted service keys.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "q", location: "query", type: "string, min 2", required: true, description: "Search text. Try Bole, Meskel, or Gondar." },
      { name: "limit", location: "query", type: "integer 1–25", required: false, defaultValue: "8", description: "Maximum number of results." },
      { name: "lat", location: "query", type: "number −90…90", required: false, description: "Latitude bias for distance ranking." },
      { name: "lng", location: "query", type: "number −180…180", required: false, description: "Longitude bias for distance ranking." },
      { name: "bbox", location: "query", type: "minLatitude,minLongitude,maxLatitude,maxLongitude", required: false, description: "Coordinate rectangle. This is NOT an administrative boundary; it is part of the cache key." },
      { name: "city", location: "query", type: "string", required: false, description: "Preferred city label, for example Addis Ababa or Gondar." },
      { name: "categories", location: "query", type: "comma-separated string", required: false, description: "Category filter such as fuel,cafe,hospital." },
      { name: "type", location: "query", type: "all | city | place | address", required: false, defaultValue: "all", description: "Restrict the result class." },
      { name: "lang", location: "query", type: "en | am", required: false, defaultValue: "en", description: "Preferred language. X-Lang and Accept-Language are also accepted." },
      { name: "userId", location: "query", type: "string", required: false, description: "Service keys only; public keys are anonymous." },
    ],
    fields: [
      { name: "q", label: "Search Query", location: "query", type: "text", defaultValue: "Bole", placeholder: "Bole, Meskel, or Gondar" },
      { name: "bbox", label: "Search Area (Bounding Box)", location: "query", type: "text", defaultValue: "", placeholder: "12.2,37.2,13.1,38.2", help: "Coordinate rectangle (minLat,minLng,maxLat,maxLng), not an administrative boundary." },
      { name: "lat", label: "Bias Latitude", location: "query", type: "number", defaultValue: "8.9961" },
      { name: "lng", label: "Bias Longitude", location: "query", type: "number", defaultValue: "38.7877" },
      { name: "city", label: "City", location: "query", type: "text", defaultValue: "", placeholder: "Addis Ababa" },
      { name: "categories", label: "Categories", location: "query", type: "text", defaultValue: "", placeholder: "fuel,cafe" },
      { name: "type", label: "Place Type", location: "query", type: "select", defaultValue: "all", options: ["all", "city", "place", "address"] },
      { name: "lang", label: "Language", location: "query", type: "select", defaultValue: "en", options: ["en", "am"] },
      { name: "limit", label: "Max Results", location: "query", type: "number", defaultValue: "8" },
      { name: "userId", label: "User ID (Service keys only)", location: "query", type: "text", defaultValue: "" },
    ],
    response: json({
      success: true,
      data: {
        places: [
          {
            id: "place-bole-medhanialem",
            name: "Bole Medhanialem",
            address: "Bole, Addis Ababa, Ethiopia",
            latitude: 8.9961,
            longitude: 38.7877,
            city: "Addis Ababa",
            source: "PACKMAN",
            confidence: 0.92,
            recommendedName: "Bole Medhanialem",
            matchedName: "Bole Medhanialem",
            language: "en",
            locationType: "landmark",
            verified: true,
          },
        ],
      },
      meta: {
        total: 1,
        sources: ["PACKMAN", "PROVIDER"],
        cached: false,
        degraded: false,
        degradedSources: [],
        filters: { categories: [], type: "all", language: "en" },
        language: "en",
        processingTime: 37,
      },
    }),
    guides: [REDIS_GUIDE, LIMITS_GUIDE],
    result: {
      points: [{ path: "data.places", tone: "cyan", labelPath: "name" }],
      summary: [
        { label: "Results", path: "data.places", format: "count" },
        { label: "Cached", path: "meta.cached", format: "boolean" },
        { label: "Degraded", path: "meta.degraded", format: "boolean" },
        { label: "Sources", path: "meta.sources", format: "join" },
        { label: "bbox filter", path: "meta.filters.bbox" },
        { label: "Language", path: "meta.language" },
      ],
      table: {
        path: "data.places",
        columns: [
          { label: "Name", path: "name" },
          { label: "Source", path: "source", kind: "code" },
          { label: "Coordinates", path: "", kind: "coordinates" },
          { label: "Matched name", path: "matchedName", fallback: "name" },
          { label: "Language", path: "language", fallback: "meta.language" },
          { label: "Verified", path: "verified", format: "boolean" },
        ],
      },
    },
  }),
  defineEndpoint({
    id: "reverse-geocode",
    group: "Search",
    method: "GET",
    path: "/api/v1/map/reverse-geocode",
    title: "Reverse geocode",
    summary: "Resolve a GPS coordinate to a formatted address and verified administrative levels. Local data is tried before the provider fallback.",
    permission: "search:read",
    access: "public",
    accessNote: "The embedded public key works; no persistent data is written.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "lat", location: "query", type: "number −90…90", required: true, defaultValue: "8.9806", description: "Latitude of the point to resolve." },
      { name: "lng", location: "query", type: "number −180…180", required: true, defaultValue: "38.7578", description: "Longitude of the point to resolve." },
      { name: "radius", location: "query", type: "integer 1…max", required: false, defaultValue: "50", description: "Nearby search radius in metres." },
      { name: "lang", location: "query", type: "en | am", required: false, defaultValue: "en", description: "Preferred output language." },
    ],
    response: json({
      success: true,
      data: {
        address: {
          street: "Meskel Square",
          city: "Addis Ababa",
          subcity: "Bole",
          region: "Addis Ababa",
          country: "Ethiopia",
          formatted: "Meskel Square, Bole, Addis Ababa, Ethiopia",
        },
        adminLevels: [{ level: "city", name: "Addis Ababa", source: "verified_location", verified: true, distanceMeters: 0 }],
        source: "database",
        degraded: false,
      },
    }),
    guides: [REDIS_GUIDE],
    result: {
      fallbackPoint: { lat: "lat", lng: "lng", label: "Requested point" },
      summary: [
        { label: "Address", path: "data.address.formatted" },
        { label: "Source", path: "data.source" },
        { label: "Degraded", path: "data.degraded", format: "boolean" },
        { label: "Admin levels", path: "data.adminLevels", format: "count" },
      ],
    },
  }),
  defineEndpoint({
    id: "nearby",
    group: "Search",
    method: "GET",
    path: "/api/v1/map/nearby",
    title: "Nearby places",
    summary: "Find places inside a metre radius of a coordinate, optionally filtered by category.",
    permission: "search:read",
    access: "public",
    accessNote: "The embedded public key works. Radius is in metres, not kilometres.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "lat", location: "query", type: "number −90…90", required: true, defaultValue: "8.9806", description: "Centre latitude." },
      { name: "lng", location: "query", type: "number −180…180", required: true, defaultValue: "38.7578", description: "Centre longitude." },
      { name: "radius", location: "query", type: "integer 1…max", required: false, defaultValue: "500", description: "Radius in metres; maximum is server-configured." },
      { name: "category", location: "query", type: "string", required: false, description: "Category filter such as fuel, cafe, or hospital." },
      { name: "limit", location: "query", type: "integer 1–50", required: false, defaultValue: "20", description: "Maximum number of places returned." },
    ],
    response: json({
      success: true,
      data: {
        places: [
          { id: "place-fuel-bole", name: "Total Bole", latitude: 8.982, longitude: 38.7594, city: "Addis Ababa", category: "fuel", source: "PACKMAN", distance: { value: 264, unit: "m" } },
        ],
      },
      meta: { total: 1, lang: "en" },
    }),
    guides: [REDIS_GUIDE],
    result: {
      points: [{ path: "data.places", tone: "cyan", labelPath: "name" }],
      fallbackPoint: { lat: "lat", lng: "lng", label: "Search centre" },
      summary: [
        { label: "Results", path: "data.places", format: "count" },
        { label: "Language", path: "meta.lang" },
      ],
      table: {
        path: "data.places",
        columns: [
          { label: "Name", path: "name" },
          { label: "Category", path: "category", kind: "code" },
          { label: "Coordinates", path: "", kind: "coordinates" },
          { label: "Distance", path: "distance.value" },
        ],
      },
    },
  }),
  defineEndpoint({
    id: "route",
    group: "Routing",
    method: "POST",
    path: "/api/v1/map/route",
    title: "Multi-point turn-by-turn route",
    summary: "Compute a road-following route with GeoJSON geometry, distance, duration, snapped waypoints, and maneuver steps. Add intermediate stops to build a multi-point trip.",
    permission: "route:write · compute only",
    access: "public",
    accessNote: "The embedded origin-restricted public key works for this compute-only POST. It is hard-capped at 60 requests/min.",
    rateLimit: "60/min hard cap per tenant and key",
    parameters: [
      { name: "origin", location: "body", type: "{ lat, lng } | { latitude, longitude }", required: true, description: "Start coordinate." },
      { name: "destination", location: "body", type: "{ lat, lng } | { latitude, longitude }", required: true, description: "End coordinate." },
      { name: "stops", location: "body", type: "coordinate[]", required: false, description: "Ordered intermediate stops, up to the provider point limit." },
      { name: "profile", location: "body", type: "driving | bajaj | cycling | walking | motorcycle", required: false, defaultValue: "driving", description: "Travel profile. Cycling and walking use a capable provider and never silently become driving." },
      { name: "alternatives", location: "body", type: "integer 0–3", required: false, defaultValue: "0", description: "Number of alternative routes requested." },
      { name: "steps", location: "body", type: "boolean", required: false, defaultValue: "true", description: "Include maneuver steps." },
      { name: "lang", location: "query", type: "en | am", required: false, defaultValue: "en", description: "Instruction language; X-Lang and Accept-Language also work." },
    ],
    fields: [
      { name: "origin.lat", label: "Origin latitude", location: "body", type: "number", defaultValue: "8.9806" },
      { name: "origin.lng", label: "Origin longitude", location: "body", type: "number", defaultValue: "38.7578" },
      { name: "stops", label: "Intermediate stops (in order)", location: "body", type: "stops", defaultValue: "[]", help: "Add, remove, and reorder stops. The body sends a documented stops[] array." },
      { name: "destination.lat", label: "Destination latitude", location: "body", type: "number", defaultValue: "8.985731" },
      { name: "destination.lng", label: "Destination longitude", location: "body", type: "number", defaultValue: "38.797355" },
      { name: "profile", label: "Profile", location: "body", type: "select", defaultValue: "driving", options: ["driving", "bajaj", "cycling", "walking", "motorcycle"] },
      { name: "alternatives", label: "Alternatives", location: "body", type: "number", defaultValue: "0" },
      { name: "steps", label: "Include steps", location: "body", type: "select", defaultValue: "true", options: ["true", "false"] },
      { name: "lang", label: "Language", location: "query", type: "select", defaultValue: "en", options: ["en", "am"] },
    ],
    exampleBody: {
      origin: { lat: 8.9806, lng: 38.7578 },
      stops: [{ lat: 8.9961, lng: 38.7877 }],
      destination: { lat: 8.985731, lng: 38.797355 },
      profile: "driving",
      alternatives: 0,
      steps: true,
    },
    response: json({
      success: true,
      data: {
        routes: [
          {
            id: "route_osrm_0",
            summary: { distance: { value: 6200, unit: "m" }, duration: { value: 930, unit: "s" }, distanceText: "6.2 km", durationText: "16 mins" },
            geometry: { type: "LineString", coordinates: [[38.7578, 8.9806], [38.7877, 8.9961], [38.797355, 8.985731]] },
            waypoints: [
              { index: 0, lat: 8.9806, lng: 38.7578, snapDistance: 4 },
              { index: 1, lat: 8.9961, lng: 38.7877, snapDistance: 6 },
              { index: 2, lat: 8.985731, lng: 38.797355, snapDistance: 7 },
            ],
            steps: [{ instruction: "Turn right onto Bole Road", distance: { value: 1200, unit: "m" }, duration: { value: 180, unit: "s" }, distanceText: "1.2 km", durationText: "3 mins", type: "turn", modifier: "right" }],
            provider: "osrm",
          },
        ],
      },
      meta: { cached: false, processingTime: 145 },
    }),
    guides: [{ label: "Routing profiles", href: "/docs#routing-profiles" }, REDIS_GUIDE, LIMITS_GUIDE],
    result: {
      routePaths: ["data.routes.0.geometry.coordinates"],
      points: [{ path: "data.routes.0.waypoints", tone: "emerald", labelPath: "lat" }],
      summary: [
        { label: "Distance", path: "data.routes.0.summary.distanceText" },
        { label: "Duration", path: "data.routes.0.summary.durationText" },
        { label: "Provider", path: "data.routes.0.provider" },
        { label: "Waypoints", path: "data.routes.0.waypoints", format: "count" },
        { label: "Routes", path: "data.routes", format: "count" },
        { label: "Cached", path: "meta.cached", format: "boolean" },
      ],
    },
  }),
  defineEndpoint({
    id: "matrix",
    group: "Routing",
    method: "POST",
    path: "/api/v1/map/matrix",
    title: "Duration and distance matrix",
    summary: "Compute an origins × destinations matrix. Every cell reports truthful evidence: real, estimated, partial, or unavailable; never infer quality from the presence of a number alone.",
    permission: "matrix:read · compute only",
    access: "public",
    accessNote: "The embedded origin-restricted public key works for this compute-only POST. The class cap is 120 requests/min.",
    rateLimit: "120/min class cap",
    parameters: [
      { name: "origins", location: "body", type: "{ latitude, longitude }[] (1–50)", required: true, description: "Matrix origins." },
      { name: "destinations", location: "body", type: "{ latitude, longitude }[] (1–50)", required: true, description: "Matrix destinations." },
      { name: "profile", location: "body", type: "route or vehicle profile", required: false, defaultValue: "driving", description: "driving, bajaj, cycling, walking, motorcycle, or car/bajaj/bike/truck/any." },
      { name: "annotations", location: "body", type: "array of duration | distance", required: false, defaultValue: "duration,distance", description: "Which matrices to return." },
    ],
    fields: [
      { name: "origins", label: "Origins", location: "body", type: "points", defaultValue: '[{"latitude":8.9806,"longitude":38.7578},{"latitude":8.9961,"longitude":38.7877}]' },
      { name: "destinations", label: "Destinations", location: "body", type: "points", defaultValue: '[{"latitude":8.985731,"longitude":38.797355},{"latitude":9.0354,"longitude":38.7516}]' },
      { name: "profile", label: "Profile", location: "body", type: "select", defaultValue: "driving", options: ["driving", "bajaj", "cycling", "walking", "motorcycle", "car", "bike", "truck", "any"] },
      { name: "annotations", label: "Annotations", location: "body", type: "select", defaultValue: "duration,distance", options: ["duration,distance", "duration", "distance"] },
    ],
    response: json({
      success: true,
      state: "estimated",
      profile: "driving",
      provider: "osrm-table",
      publicFallback: false,
      durations: [[0, 612], [588, 0]],
      distances: [[0, 4200], [4050, 0]],
      durationsFormatted: [["0 sec", "10 mins"], ["10 mins", "0 sec"]],
      estimatedCells: [[false, true], [true, false]],
      unavailableCells: [[false, false], [false, false]],
      sources: [{ latitude: 8.9806, longitude: 38.7578 }, { latitude: 8.9961, longitude: 38.7877 }],
      destinations: [{ latitude: 8.985731, longitude: 38.797355 }, { latitude: 9.0354, longitude: 38.7516 }],
      lang: "en",
    }),
    guides: [LIMITS_GUIDE, REDIS_GUIDE],
    result: {
      points: [
        { path: "sources", tone: "cyan", labelPath: "latitude" },
        { path: "destinations", tone: "amber", labelPath: "latitude" },
      ],
      summary: [
        { label: "State", path: "state" },
        { label: "Provider", path: "provider" },
        { label: "Public fallback", path: "publicFallback", format: "boolean" },
        { label: "Origins", path: "sources", format: "count" },
        { label: "Destinations", path: "destinations", format: "count" },
      ],
      table: { path: "durationsFormatted", kind: "matrix" },
    },
  }),
  defineEndpoint({
    id: "dispatch-nearby",
    group: "Dispatch & traffic",
    method: "POST",
    path: "/api/v1/map/dispatch/nearby",
    title: "Nearby driver dispatch",
    summary: "Rank nearby driver candidates by road ETA. The response state explains whether ETAs are real, estimated, partial, or unavailable.",
    permission: "dispatch:write",
    access: "service",
    accessNote: "Requires a service/admin key. The embedded browser key is rejected; call this from a trusted dispatch backend.",
    rateLimit: "120/min class cap",
    parameters: [
      { name: "pickup", location: "body", type: "coordinate", required: true, description: "Pickup coordinate." },
      { name: "vehicleType", location: "body", type: "any | car | bajaj | bike | truck", required: false, defaultValue: "any", description: "Requested vehicle class." },
      { name: "radiusKm", location: "body", type: "number 0.1–50", required: false, defaultValue: "5", description: "Search radius in kilometres." },
      { name: "limit", location: "body", type: "integer 1–50", required: false, defaultValue: "10", description: "Maximum candidates returned." },
      { name: "candidates", location: "body", type: "candidate[]", required: false, description: "Explicit candidates. Omit to read from Redis driver locations." },
      { name: "mode", location: "body", type: "auto | explicit | redis | hybrid", required: false, description: "Candidate source mode." },
      { name: "ranking", location: "body", type: "object", required: false, description: "Ranking options such as strategy, maxCandidates, chunkSize, ttlSeconds." },
      { name: "deliveryId", location: "body", type: "string", required: false, description: "Optional delivery correlation id." },
      { name: "traceId", location: "body", type: "string", required: false, description: "Optional trace id echoed in the response." },
    ],
    fields: [
      { name: "pickup.lat", label: "Pickup latitude", location: "body", type: "number", defaultValue: "8.9806" },
      { name: "pickup.lng", label: "Pickup longitude", location: "body", type: "number", defaultValue: "38.7578" },
      { name: "vehicleType", label: "Vehicle type", location: "body", type: "select", defaultValue: "any", options: ["any", "car", "bajaj", "bike", "truck"] },
      { name: "radiusKm", label: "Radius (km)", location: "body", type: "number", defaultValue: "5" },
      { name: "limit", label: "Limit", location: "body", type: "number", defaultValue: "10" },
      { name: "candidates", label: "Explicit candidates (JSON)", location: "body", type: "json", defaultValue: '[{"driverId":"driver-1","latitude":8.986,"longitude":38.764,"vehicleType":"car","lastSeenAt":"2026-11-28T10:00:00Z"}]' },
      { name: "mode", label: "Mode", location: "body", type: "select", defaultValue: "explicit", options: ["auto", "explicit", "redis", "hybrid"] },
      { name: "ranking", label: "Ranking options (JSON example)", location: "body", type: "json", defaultValue: '{"strategy":"eta","maxCandidates":10,"chunkSize":10,"ttlSeconds":30}' },
      { name: "deliveryId", label: "Delivery id (optional)", location: "body", type: "text", defaultValue: "" },
      { name: "traceId", label: "Trace id (optional)", location: "body", type: "text", defaultValue: "" },
    ],
    response: json({
      success: true,
      state: "real",
      partial: false,
      assignmentAllowed: true,
      pickup: { latitude: 8.9806, longitude: 38.7578 },
      requestedVehicleType: "car",
      mode: "explicit",
      count: 1,
      candidates: [{ driverId: "driver-1", vehicleType: "car", source: "explicit", coordinates: { latitude: 8.986, longitude: 38.764 }, lastSeenAt: "2026-11-28T10:00:00Z", locationAgeSeconds: 42, locationFreshness: "fresh", straightDistanceMeters: 690, roadDistanceMeters: 940, roadDurationSeconds: 240, etaMinutes: 4, etaText: "4 mins", roadDistanceText: "940 m", estimated: false, assignable: true, rankingScore: 240, vehicleLabel: "car" }],
      rankingSource: "osrm",
      confidence: "high",
      fallbackUsed: false,
      cacheHitCount: 0,
      traceId: "trace-demo",
      lang: "en",
    }),
    guides: [{ label: "Redis for AI agents", href: "/docs#redis-agents" }],
    result: {
      points: [{ path: "candidates.0.coordinates", tone: "emerald", labelPath: "driverId" }],
      fallbackPoint: { lat: "pickup.lat", lng: "pickup.lng", label: "Pickup" },
      summary: [
        { label: "State", path: "state" },
        { label: "Confidence", path: "confidence" },
        { label: "Ranking source", path: "rankingSource" },
        { label: "Candidates", path: "candidates", format: "count" },
        { label: "Assignment allowed", path: "assignmentAllowed", format: "boolean" },
      ],
    },
  }),
  defineEndpoint({
    id: "map-match",
    group: "Dispatch & traffic",
    method: "POST",
    path: "/api/v1/map/match",
    title: "Map match a GPS trace",
    summary: "Snap a short GPS trace to the road graph. Coordinates use GeoJSON order: [longitude, latitude].",
    permission: "map:match",
    access: "service",
    accessNote: "Requires a service/admin key with map:match; the public key is rejected.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "coordinates", location: "body", type: "[number, number][] (2–100)", required: true, description: "GPS points in [lng, lat] order." },
      { name: "timestamps", location: "body", type: "integer[]", required: false, description: "Optional Unix millisecond timestamps." },
      { name: "profile", location: "body", type: "route or vehicle profile", required: false, defaultValue: "driving", description: "Matching profile." },
    ],
    fields: [
      { name: "coordinates", label: "Trace coordinates [lng, lat]", location: "body", type: "pairs", defaultValue: "[[38.7578,8.9806],[38.762,8.984],[38.768,8.988]]" },
      { name: "profile", label: "Profile", location: "body", type: "select", defaultValue: "driving", options: ["driving", "bajaj", "cycling", "walking", "motorcycle", "car", "bike", "truck", "any"] },
    ],
    response: json({
      success: true,
      data: {
        status: "matched",
        confidence: 0.94,
        matchedCoordinates: [[38.7579, 8.9807], [38.7621, 8.9841], [38.7682, 8.9881]],
        profile: "driving",
        requestedProfile: "driving",
        profileAdjusted: false,
      },
    }),
    result: {
      routePaths: ["data.matchedCoordinates"],
      summary: [
        { label: "Status", path: "data.status" },
        { label: "Confidence", path: "data.confidence" },
        { label: "Matched points", path: "data.matchedCoordinates", format: "count" },
      ],
    },
  }),
  defineEndpoint({
    id: "traffic-telemetry",
    group: "Dispatch & traffic",
    method: "POST",
    path: "/api/v1/map/traffic/telemetry",
    title: "Ingest driver telemetry",
    summary: "Aggregate speed pings into time-bucketed Redis evidence for observed ETA overlays. This writes evidence, not canonical traffic truth.",
    permission: "telemetry:write",
    access: "service",
    accessNote: "Requires a service/admin key. Redis must be available; unavailable telemetry storage returns 503.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "driverId", location: "body", type: "string", required: true, description: "Stable driver id." },
      { name: "profile", location: "body", type: "route profile", required: false, defaultValue: "driving", description: "Travel profile for the pings." },
      { name: "pings", location: "body", type: "ping[] (1–100)", required: true, description: "lat, lng, speedKmh, optional bearing and timestamp." },
    ],
    fields: [
      { name: "driverId", label: "Driver id", location: "body", type: "text", defaultValue: "driver-1" },
      { name: "profile", label: "Profile", location: "body", type: "select", defaultValue: "driving", options: ["driving", "bajaj", "cycling", "walking", "motorcycle"] },
      { name: "pings", label: "Pings (JSON)", location: "body", type: "json", defaultValue: '[{"lat":8.9806,"lng":38.7578,"speedKmh":28,"bearing":91}]' },
    ],
    response: json({ success: true, data: { success: true, driverId: "driver-1", processedPings: 1, averageSpeedKmh: 28, congestedSegmentsRecorded: 0 } }),
    guides: [REDIS_GUIDE],
    result: {
      summary: [
        { label: "Processed pings", path: "data.processedPings" },
        { label: "Average speed", path: "data.averageSpeedKmh" },
        { label: "Congested cells", path: "data.congestedSegmentsRecorded" },
      ],
    },
  }),
  defineEndpoint({
    id: "route-session-create",
    group: "Route sessions",
    method: "POST",
    path: "/api/v1/map/routes/create",
    title: "Create canonical route session",
    summary: "Create the provider-independent route authority for a delivery, including immutable revision v1.",
    permission: "session:write",
    access: "service",
    accessNote: "Requires a service/admin key. Called by the delivery producer, not by browsers.",
    rateLimit: "300/min session class cap",
    parameters: [
      { name: "deliveryId", location: "body", type: "string", required: true, description: "Stable delivery identifier." },
      { name: "origin", location: "body", type: "coordinate", required: true, description: "Start coordinate." },
      { name: "destination", location: "body", type: "coordinate", required: true, description: "End coordinate." },
      { name: "stops", location: "body", type: "coordinate[]", required: false, description: "Ordered intermediate stops." },
      { name: "profile", location: "body", type: "route profile", required: false, defaultValue: "driving", description: "Travel profile." },
    ],
    fields: [
      { name: "deliveryId", label: "Delivery id", location: "body", type: "text", defaultValue: "delivery-demo-1" },
      { name: "origin.lat", label: "Origin latitude", location: "body", type: "number", defaultValue: "8.9806" },
      { name: "origin.lng", label: "Origin longitude", location: "body", type: "number", defaultValue: "38.7578" },
      { name: "stops", label: "Stops", location: "body", type: "stops", defaultValue: "[]" },
      { name: "destination.lat", label: "Destination latitude", location: "body", type: "number", defaultValue: "8.985731" },
      { name: "destination.lng", label: "Destination longitude", location: "body", type: "number", defaultValue: "38.797355" },
      { name: "profile", label: "Profile", location: "body", type: "select", defaultValue: "driving", options: ["driving", "bajaj", "cycling", "walking", "motorcycle"] },
    ],
    response: json({ success: true, data: { session: { id: "session-1", deliveryId: "delivery-demo-1", provider: "osrm", profile: "driving", currentRevision: 1, status: "planned", distanceMeters: 5200, durationSeconds: 780, geometry: { type: "LineString", coordinates: [[38.7578, 8.9806], [38.797355, 8.985731]] } } }, meta: { cached: false, processingTime: 120 } }),
    guides: [REDIS_GUIDE],
    result: {
      routePaths: ["data.session.geometry.coordinates"],
      summary: [
        { label: "Session", path: "data.session.id" },
        { label: "Delivery", path: "data.session.deliveryId" },
        { label: "Revision", path: "data.session.currentRevision" },
        { label: "Status", path: "data.session.status" },
        { label: "Provider", path: "data.session.provider" },
      ],
    },
  }),
  defineEndpoint({
    id: "route-session-get",
    group: "Route sessions",
    method: "GET",
    path: "/api/v1/map/routes/session/:id",
    title: "Get route session by id",
    summary: "Retrieve the active canonical route session. The cache is read-through and tenant-scoped.",
    permission: "session:read",
    access: "service",
    accessNote: "Requires a service/admin key. Individual revisions are not cached; fetch history from PostgreSQL.",
    rateLimit: "300/min session class cap",
    parameters: [
      { name: "id", location: "path", type: "string", required: true, defaultValue: "session-1", description: "Route session id." },
      { name: "lang", location: "query", type: "en | am", required: false, defaultValue: "en", description: "Instruction language." },
    ],
    response: json({ success: true, data: { session: { id: "session-1", deliveryId: "delivery-demo-1", provider: "osrm", profile: "driving", currentRevision: 1, status: "planned", geometry: { type: "LineString", coordinates: [[38.7578, 8.9806], [38.797355, 8.985731]] } } } }),
    guides: [REDIS_GUIDE],
    result: {
      routePaths: ["data.session.geometry.coordinates"],
      summary: [
        { label: "Session", path: "data.session.id" },
        { label: "Revision", path: "data.session.currentRevision" },
        { label: "Status", path: "data.session.status" },
      ],
    },
  }),
  defineEndpoint({
    id: "route-session-by-delivery",
    group: "Route sessions",
    method: "GET",
    path: "/api/v1/map/routes/delivery/:deliveryId",
    title: "Get route session by delivery",
    summary: "Resolve the canonical session for a delivery id using the tenant-scoped delivery cache key.",
    permission: "session:read",
    access: "service",
    accessNote: "Requires a service/admin key.",
    rateLimit: "300/min session class cap",
    parameters: [{ name: "deliveryId", location: "path", type: "string", required: true, defaultValue: "delivery-demo-1", description: "Stable delivery id." }],
    response: json({ success: true, data: { session: { id: "session-1", deliveryId: "delivery-demo-1", currentRevision: 1, status: "planned" } } }),
    guides: [REDIS_GUIDE],
    result: {
      summary: [
        { label: "Session", path: "data.session.id" },
        { label: "Revision", path: "data.session.currentRevision" },
        { label: "Status", path: "data.session.status" },
      ],
    },
  }),
  defineEndpoint({
    id: "route-session-replan",
    group: "Route sessions",
    method: "POST",
    path: "/api/v1/map/routes/session/:id/replan",
    title: "Replan a route session",
    summary: "Create immutable revision v2+ with a previousRevisionId chain. Closed sessions cannot be replanned.",
    permission: "session:write",
    access: "service",
    accessNote: "Requires a service/admin key. The browser key is rejected.",
    rateLimit: "300/min session class cap",
    parameters: [
      { name: "id", location: "path", type: "string", required: true, description: "Route session id." },
      { name: "reason", location: "body", type: "DRIVER_REQUEST | TRAFFIC | ROAD_CLOSED | PROVIDER_FAILOVER | SYSTEM", required: false, defaultValue: "DRIVER_REQUEST", description: "Why the route changed." },
      { name: "origin", location: "body", type: "coordinate", required: false, description: "Override origin." },
      { name: "destination", location: "body", type: "coordinate", required: false, description: "Override destination." },
      { name: "stops", location: "body", type: "coordinate[]", required: false, description: "Replacement stops." },
      { name: "profile", location: "body", type: "route profile", required: false, description: "Replacement profile." },
    ],
    fields: [
      { name: "id", label: "Session id", location: "path", type: "text", defaultValue: "session-1" },
      { name: "reason", label: "Reason", location: "body", type: "select", defaultValue: "DRIVER_REQUEST", options: ["DRIVER_REQUEST", "TRAFFIC", "ROAD_CLOSED", "PROVIDER_FAILOVER", "SYSTEM"] },
      { name: "destination.lat", label: "New destination latitude (optional)", location: "body", type: "number", defaultValue: "" },
      { name: "destination.lng", label: "New destination longitude (optional)", location: "body", type: "number", defaultValue: "" },
    ],
    response: json({ success: true, data: { session: { id: "session-1", currentRevision: 2, status: "planned" }, revision: { id: "rev-2", version: 2, previousRevisionId: "rev-1", reason: "DRIVER_REQUEST", provider: "osrm", cacheHit: false } }, meta: { processingTime: 130 } }),
    guides: [REDIS_GUIDE],
    result: {
      summary: [
        { label: "Revision", path: "data.revision.version" },
        { label: "Reason", path: "data.revision.reason" },
        { label: "Previous", path: "data.revision.previousRevisionId" },
        { label: "Cache hit", path: "data.revision.cacheHit", format: "boolean" },
      ],
    },
  }),
  defineEndpoint({
    id: "route-session-close",
    group: "Route sessions",
    method: "POST",
    path: "/api/v1/map/routes/session/:id/close",
    title: "Close a route session",
    summary: "Set the session status to completed or cancelled and invalidate its cache entry.",
    permission: "session:write",
    access: "service",
    accessNote: "Requires a service/admin key.",
    rateLimit: "300/min session class cap",
    parameters: [
      { name: "id", location: "path", type: "string", required: true, defaultValue: "session-1", description: "Route session id." },
      { name: "reason", location: "body", type: "completed | cancelled", required: false, defaultValue: "completed", description: "Closure reason." },
    ],
    response: json({ success: true, message: "Route session closed" }),
    guides: [REDIS_GUIDE],
  }),
  defineEndpoint({
    id: "route-session-deviation",
    group: "Route sessions",
    method: "POST",
    path: "/api/v1/map/routes/session/:id/check-deviation",
    title: "Check driver deviation",
    summary: "Compare a GPS point with planned route geometry. Returns on_route, off_route, unavailable, or not_found.",
    permission: "session:read",
    access: "service",
    accessNote: "Requires a service/admin key; normally called by the driver app backend.",
    rateLimit: "300/min session class cap",
    parameters: [
      { name: "id", location: "path", type: "string", required: true, defaultValue: "session-1", description: "Route session id." },
      { name: "latitude", location: "body", type: "number −90…90", required: true, defaultValue: "8.9900", description: "Driver latitude (lat alias accepted)." },
      { name: "longitude", location: "body", type: "number −180…180", required: true, defaultValue: "38.7750", description: "Driver longitude (lng alias accepted)." },
      { name: "thresholdMeters", location: "body", type: "number ≥ 0", required: false, defaultValue: "100", description: "Deviation threshold." },
    ],
    response: json({ success: true, data: { status: "off_route", deviationMeters: 142, thresholdMeters: 100, message: "Driver is off route by 142 m" } }),
    result: {
      fallbackPoint: { lat: "latitude", lng: "longitude", label: "Reported GPS point" },
      summary: [
        { label: "Status", path: "data.status" },
        { label: "Deviation", path: "data.deviationMeters" },
        { label: "Threshold", path: "data.thresholdMeters" },
      ],
    },
  }),
  defineEndpoint({
    id: "route-session-history",
    group: "Route sessions",
    method: "GET",
    path: "/api/v1/map/routes/session/:id/history",
    title: "Route revision history",
    summary: "Read the immutable revision chain. Revisions are canonical in PostgreSQL and are not individually cached.",
    permission: "session:read",
    access: "service",
    accessNote: "Requires a service/admin key.",
    rateLimit: "300/min session class cap",
    parameters: [
      { name: "id", location: "path", type: "string", required: true, defaultValue: "session-1", description: "Route session id." },
      { name: "limit", location: "query", type: "integer", required: false, defaultValue: "20", description: "Page size." },
      { name: "offset", location: "query", type: "integer", required: false, defaultValue: "0", description: "Page offset." },
    ],
    response: json({ success: true, data: { revisions: [{ id: "rev-1", version: 1, reason: "INITIAL", provider: "osrm", cacheHit: true }, { id: "rev-2", version: 2, previousRevisionId: "rev-1", reason: "TRAFFIC", provider: "graphhopper", cacheHit: false }] }, meta: { total: 2, limit: 20, offset: 0 } }),
    guides: [REDIS_GUIDE],
    result: {
      summary: [
        { label: "Revisions", path: "data.revisions", format: "count" },
        { label: "Total", path: "meta.total" },
      ],
    },
  }),
  defineEndpoint({
    id: "saved-places-list",
    group: "Saved places & enrichment",
    method: "GET",
    path: "/api/v1/map/saved-places",
    title: "List saved places",
    summary: "List soft-deleted-aware saved places for an authenticated user. Public keys are anonymous and cannot assert a user.",
    permission: "saved-places:read",
    access: "service",
    accessNote: "Requires a service/admin key and a trusted X-User-Id header; public keys cannot impersonate users.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "X-User-Id", location: "header", type: "string", required: true, description: "Trusted user id supplied by an authenticated backend." },
      { name: "limit", location: "query", type: "integer", required: false, defaultValue: "20", description: "Page size." },
      { name: "offset", location: "query", type: "integer", required: false, defaultValue: "0", description: "Page offset." },
    ],
    fields: [
      { name: "X-User-Id", label: "X-User-Id (trusted header)", location: "header", type: "text", defaultValue: "user-demo" },
      { name: "limit", label: "Limit", location: "query", type: "number", defaultValue: "20" },
      { name: "offset", label: "Offset", location: "query", type: "number", defaultValue: "0" },
    ],
    response: json({ success: true, data: { places: [{ id: "saved-1", label: "Home", name: "Bole Medhanialem", latitude: 8.9961, longitude: 38.7877 }] }, meta: { total: 1, limit: 20, offset: 0 } }),
    result: {
      points: [{ path: "data.places", tone: "cyan", labelPath: "label" }],
      summary: [{ label: "Places", path: "data.places", format: "count" }, { label: "Total", path: "meta.total" }],
    },
  }),
  defineEndpoint({
    id: "saved-places-create",
    group: "Saved places & enrichment",
    method: "POST",
    path: "/api/v1/map/saved-places",
    title: "Create saved place",
    summary: "Persist a user's labelled place and invalidate that user's autocomplete cache.",
    permission: "saved-places:write",
    access: "service",
    accessNote: "Requires a service/admin key and X-User-Id.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "X-User-Id", location: "header", type: "string", required: true, description: "Trusted user id supplied by an authenticated backend." },
      { name: "label", location: "body", type: "string", required: true, description: "User-facing label." },
      { name: "latitude", location: "body", type: "number", required: true, description: "Latitude." },
      { name: "longitude", location: "body", type: "number", required: true, description: "Longitude." },
      { name: "name", location: "body", type: "string", required: false, description: "Place name." },
      { name: "address", location: "body", type: "string", required: false, description: "Optional address." },
      { name: "locationType", location: "body", type: "string", required: false, description: "Location type." },
      { name: "isDefault", location: "body", type: "boolean", required: false, defaultValue: "false", description: "Default place flag." },
    ],
    fields: [
      { name: "X-User-Id", label: "X-User-Id (trusted header)", location: "header", type: "text", defaultValue: "user-demo" },
      { name: "label", label: "Label", location: "body", type: "text", defaultValue: "Home" },
      { name: "latitude", label: "Latitude", location: "body", type: "number", defaultValue: "8.9961" },
      { name: "longitude", label: "Longitude", location: "body", type: "number", defaultValue: "38.7877" },
      { name: "name", label: "Name", location: "body", type: "text", defaultValue: "Bole Medhanialem" },
      { name: "address", label: "Address", location: "body", type: "text", defaultValue: "Bole, Addis Ababa" },
      { name: "locationType", label: "Location type", location: "body", type: "text", defaultValue: "landmark" },
      { name: "isDefault", label: "Default place", location: "body", type: "select", defaultValue: "false", options: ["false", "true"] },
    ],
    response: json({ success: true, data: { place: { id: "saved-1", label: "Home", name: "Bole Medhanialem", latitude: 8.9961, longitude: 38.7877 } } }),
    result: {
      points: [{ path: "data.place", tone: "cyan", labelPath: "label" }],
      summary: [{ label: "Saved id", path: "data.place.id" }],
    },
  }),
  defineEndpoint({
    id: "saved-places-update",
    group: "Saved places & enrichment",
    method: "PUT",
    path: "/api/v1/map/saved-places/:id",
    title: "Update saved place",
    summary: "Update a user-owned saved place. Soft deletes are excluded from reads.",
    permission: "saved-places:write",
    access: "service",
    accessNote: "Requires a service/admin key and X-User-Id.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "X-User-Id", location: "header", type: "string", required: true, description: "Trusted user id supplied by an authenticated backend." },
      { name: "id", location: "path", type: "string", required: true, description: "Saved place id." },
      { name: "label", location: "body", type: "string", required: false, description: "New label." },
      { name: "latitude", location: "body", type: "number", required: false, description: "New latitude." },
      { name: "longitude", location: "body", type: "number", required: false, description: "New longitude." },
    ],
    fields: [
      { name: "X-User-Id", label: "X-User-Id (trusted header)", location: "header", type: "text", defaultValue: "user-demo" },
      { name: "id", label: "Saved place id", location: "path", type: "text", defaultValue: "saved-1" },
      { name: "label", label: "New label", location: "body", type: "text", defaultValue: "Work" },
      { name: "latitude", label: "New latitude", location: "body", type: "number", defaultValue: "8.9961" },
      { name: "longitude", label: "New longitude", location: "body", type: "number", defaultValue: "38.7877" },
    ],
    response: json({ success: true, data: { place: { id: "saved-1", label: "Work", latitude: 8.9961, longitude: 38.7877 } } }),
  }),
  defineEndpoint({
    id: "saved-places-delete",
    group: "Saved places & enrichment",
    method: "DELETE",
    path: "/api/v1/map/saved-places/:id",
    title: "Delete saved place",
    summary: "Soft-delete a user-owned saved place.",
    permission: "saved-places:write",
    access: "service",
    accessNote: "Requires a service/admin key and X-User-Id.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "X-User-Id", location: "header", type: "string", required: true, description: "Trusted user id supplied by an authenticated backend." },
      { name: "id", location: "path", type: "string", required: true, description: "Saved place id." },
    ],
    fields: [
      { name: "X-User-Id", label: "X-User-Id (trusted header)", location: "header", type: "text", defaultValue: "user-demo" },
      { name: "id", label: "Saved place id", location: "path", type: "text", defaultValue: "saved-1" },
    ],
    response: json({ success: true, message: "Saved place deleted" }),
  }),
  defineEndpoint({
    id: "location-enrichment",
    group: "Saved places & enrichment",
    method: "POST",
    path: "/api/v1/map/location-enrichment",
    title: "Save location enrichment",
    summary: "Store a user's accepted name and delivery metadata. Enrichment updates recommendations but never boosts confidence.",
    permission: "saved-places:write",
    access: "service",
    accessNote: "Requires a service/admin key with a trusted user id. Public keys cannot assert ownership.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "X-User-Id", location: "header", type: "string", required: true, description: "Trusted user id or service-key user context." },
      { name: "finalName", location: "body", type: "string", required: true, description: "Accepted name." },
      { name: "latitude", location: "body", type: "number", required: true, description: "Latitude." },
      { name: "longitude", location: "body", type: "number", required: true, description: "Longitude." },
      { name: "userId", location: "body", type: "string", required: false, description: "Trusted service keys only." },
      { name: "placeId", location: "body", type: "string", required: false, description: "Related place id." },
      { name: "suggestedName", location: "body", type: "string", required: false, description: "Name shown before acceptance." },
      { name: "extraDetails", location: "body", type: "object", required: false, description: "Gate, floor, landmark, and other delivery notes." },
      { name: "savePlace", location: "body", type: "boolean", required: false, description: "Also save as a saved place." },
    ],
    fields: [
      { name: "X-User-Id", label: "X-User-Id (trusted header)", location: "header", type: "text", defaultValue: "user-demo" },
      { name: "finalName", label: "Final name", location: "body", type: "text", defaultValue: "Bole Medhanialem" },
      { name: "latitude", label: "Latitude", location: "body", type: "number", defaultValue: "8.9961" },
      { name: "longitude", label: "Longitude", location: "body", type: "number", defaultValue: "38.7877" },
      { name: "userId", label: "User id (service key)", location: "body", type: "text", defaultValue: "user-demo" },
      { name: "placeId", label: "Place id", location: "body", type: "text", defaultValue: "place-bole-medhanialem" },
      { name: "extraDetails", label: "Extra details (JSON)", location: "body", type: "json", defaultValue: '{"gate":"main","floor":"2"}' },
      { name: "savePlace", label: "Also save place", location: "body", type: "select", defaultValue: "false", options: ["false", "true"] },
    ],
    response: json({ success: true, data: { enrichment: { id: "enrichment-1", finalName: "Bole Medhanialem", coordHash: "8.9961:38.7877", savedPlaceId: null } } }),
    result: {
      fallbackPoint: { lat: "latitude", lng: "longitude", label: "Enriched point" },
      summary: [{ label: "Enrichment", path: "data.enrichment.id" }, { label: "Coord hash", path: "data.enrichment.coordHash" }],
    },
  }),
  defineEndpoint({
    id: "place-details",
    group: "Gazetteer",
    method: "GET",
    path: "/api/v1/map/places/:id",
    title: "Read-only place details",
    summary: "Load a verified gazetteer record by id. No counters are mutated and no containment polygon is claimed.",
    permission: "search:read",
    access: "public",
    accessNote: "The embedded public key works for this read-only endpoint.",
    rateLimit: "600/min class cap",
    parameters: [{ name: "id", location: "path", type: "string 1–128", required: true, defaultValue: "place-meskel-square", description: "Stable place id matching [A-Za-z0-9][A-Za-z0-9._:-]*." }],
    response: json({
      success: true,
      data: {
        place: {
          id: "place-meskel-square",
          name: "Meskel Square",
          displayName: "Meskel Square",
          aliases: ["Meskel"],
          latitude: 8.9806,
          longitude: 38.7578,
          address: { city: "Addis Ababa", region: "Addis Ababa", country: "Ethiopia", formatted: "Meskel Square, Addis Ababa, Ethiopia" },
          category: "landmark",
          locationType: "landmark",
          source: "PACKMAN",
          verified: true,
          confidence: 0.8,
          locationId: "loc-meskel-square",
        },
      },
    }),
    result: {
      points: [{ path: "data.place", tone: "cyan", labelPath: "name" }],
      summary: [{ label: "Place", path: "data.place.name" }, { label: "Verified", path: "data.place.verified", format: "boolean" }, { label: "Source", path: "data.place.source" }],
    },
  }),
  defineEndpoint({
    id: "place-hierarchy",
    group: "Gazetteer",
    method: "GET",
    path: "/api/v1/map/places/:id/hierarchy",
    title: "Place hierarchy evidence",
    summary: "Return verified point-to-record administrative levels near a gazetteer place. This is evidence, not polygon containment.",
    permission: "search:read",
    access: "public",
    accessNote: "The embedded public key works. Hierarchy is evidence only.",
    rateLimit: "600/min class cap",
    parameters: [
      { name: "id", location: "path", type: "string 1–128", required: true, defaultValue: "place-meskel-square", description: "Stable place id." },
      { name: "radius", location: "query", type: "integer 1…max", required: false, defaultValue: "50", description: "Search radius in metres." },
    ],
    response: json({
      success: true,
      data: { placeId: "place-meskel-square", latitude: 8.9806, longitude: 38.7578, radiusMeters: 50, adminLevels: [{ level: "city", name: "Addis Ababa", source: "verified_location", verified: true, distanceMeters: 0 }] },
      meta: { evidence: "verified_point_to_record", note: "Point-to-record gazetteer evidence only; no polygon containment is claimed." },
    }),
    result: {
      points: [{ path: "data", tone: "cyan", labelPath: "placeId" }],
      summary: [{ label: "Levels", path: "data.adminLevels", format: "count" }, { label: "Radius", path: "data.radiusMeters" }, { label: "Evidence", path: "meta.evidence" }],
    },
  }),
  defineEndpoint({
    id: "style",
    group: "Map assets",
    method: "GET",
    path: "/api/v1/map/styles/:style.json",
    title: "Map style document",
    summary: "Return a JSON map style for direct use as a style URL. Supports English and Amharic labels and opt-in main-road colouring.",
    permission: "tiles:read · keyless GET allowed",
    access: "public",
    accessNote: "Works keyless for browsers; a public key may be supplied for accounting. Browser map clients cannot set headers, so query-string keys are allowed here.",
    rateLimit: "1,200/min with key; 60/min keyless",
    parameters: [
      { name: "style", location: "path", type: "string", required: true, description: "dark or light; unknown values fall back to dark." },
      { name: "lang", location: "query", type: "en | am | default", required: false, defaultValue: "en", description: "Label language." },
      { name: "showMainRoads", location: "query", type: "true | false", required: false, defaultValue: "false", description: "Colour major roads when true." },
    ],
    fields: [
      { name: "style", label: "Style", location: "path", type: "select", defaultValue: "dark", options: ["dark", "light"] },
      { name: "lang", label: "Language", location: "query", type: "select", defaultValue: "en", options: ["en", "am", "default"] },
      { name: "showMainRoads", label: "Colour main roads", location: "query", type: "select", defaultValue: "false", options: ["false", "true"] },
    ],
    response: json({ version: 8, name: "Open Ethiopia Map - Dark", metadata: { "openethiopiamap:style": "dark", "openethiopiamap:main-roads": "uniform" }, sources: { openmaptiles: { type: "vector", tiles: ["<base-url>/api/v1/map/tiles/vector/{z}/{x}/{y}.mvt"], minzoom: 0, maxzoom: 14 } }, glyphs: "<base-url>/api/v1/map/fonts/{fontstack}/{range}.pbf", sprite: "<base-url>/api/v1/map/sprites/poi", layers: [{ id: "background", type: "background", paint: { "background-color": "#0e0e0e" } }] }),
    responseNote: "Style documents are a JSON style specification, not the standard success/data envelope.",
    result: { summary: [{ label: "Style", path: "name" }, { label: "Version", path: "version" }] },
  }),
  defineEndpoint({
    id: "vector-tiles",
    group: "Map assets",
    method: "GET",
    path: "/api/v1/map/tiles/vector/:z/:x/:y.mvt",
    title: "Vector map tiles",
    summary: "Serve vector map tiles for browser and server map clients. Binary response, not JSON.",
    permission: "tiles:read · keyless GET allowed",
    access: "public",
    accessNote: "Works keyless; query-string key allowed for accounting.",
    rateLimit: "1,200/min with key; 60/min keyless",
    parameters: [
      { name: "z", location: "path", type: "integer 0–20", required: true, defaultValue: "12", description: "Zoom level." },
      { name: "x", location: "path", type: "integer", required: true, defaultValue: "2489", description: "Tile column." },
      { name: "y", location: "path", type: "integer", required: true, defaultValue: "1946", description: "Tile row." },
    ],
    response: "HTTP/1.1 200 OK\nContent-Type: application/vnd.mapbox-vector-tile\nCache-Control: public, max-age=2592000, immutable\n\n[binary MVT bytes]",
    responseNote: "The .pbf and extensionless vector paths are aliases of this route.",
  }),
  defineEndpoint({
    id: "raster-tiles",
    group: "Map assets",
    method: "GET",
    path: "/api/v1/map/tiles/:style/:z/:x/:y.png",
    title: "Raster map tiles",
    summary: "Serve cached raster tiles from the bounded disk cache. Binary PNG response, not JSON.",
    permission: "tiles:read · keyless GET allowed",
    access: "public",
    accessNote: "Works keyless. The disk cache validates PNG/JPEG bytes and uses TTL/LRU eviction.",
    rateLimit: "1,200/min with key; 60/min keyless",
    parameters: [
      { name: "style", location: "path", type: "string", required: false, defaultValue: "dark", description: "Raster style name." },
      { name: "z", location: "path", type: "integer 0–20", required: true, defaultValue: "12", description: "Zoom level." },
      { name: "x", location: "path", type: "integer", required: true, defaultValue: "2489", description: "Tile column." },
      { name: "y", location: "path", type: "integer", required: true, defaultValue: "1946", description: "Tile row." },
    ],
    response: "HTTP/1.1 200 OK\nContent-Type: image/png\nCache-Control: public, max-age=2592000, immutable\nX-Tile-Cache-Status: hit\n\n[binary PNG bytes]",
    responseNote: "Operator-managed data/tiles files are never evicted by the bounded cache.",
  }),
  defineEndpoint({
    id: "fonts",
    group: "Map assets",
    method: "GET",
    path: "/api/v1/map/fonts/:fontstack/:range.pbf",
    title: "Glyph range",
    summary: "Serve a glyph range for a font stack. Binary PBF response, not JSON.",
    permission: "tiles:read · keyless GET allowed",
    access: "public",
    accessNote: "Works keyless; query-string key allowed for accounting.",
    rateLimit: "1,200/min with key; 60/min keyless",
    parameters: [
      { name: "fontstack", location: "path", type: "string", required: true, defaultValue: "Noto Sans Regular", description: "Font stack name." },
      { name: "range", location: "path", type: "string", required: true, defaultValue: "0-255", description: "Unicode range, for example 0-255." },
    ],
    response: "HTTP/1.1 200 OK\nContent-Type: application/x-protobuf\nCache-Control: public, max-age=2592000, immutable\n\n[binary PBF bytes]",
  }),
  defineEndpoint({
    id: "sprites",
    group: "Map assets",
    method: "GET",
    path: "/api/v1/map/sprites/:name.json",
    title: "POI sprite atlas",
    summary: "Serve the self-hosted POI icon atlas or its metadata for map symbol layers. Binary PNG / JSON response, not the standard envelope.",
    permission: "tiles:read · keyless GET allowed",
    access: "public",
    accessNote: "Works keyless; query-string key allowed for accounting. Map clients also request the @2x aliases.",
    rateLimit: "1,200/min with key; 60/min keyless",
    parameters: [
      { name: "name", location: "path", type: "string", required: true, defaultValue: "poi", description: "Sprite sheet name." },
    ],
    response: "HTTP/1.1 200 OK\nContent-Type: image/png\nCache-Control: public, max-age=86400, stale-while-revalidate=604800\nX-Sprite-Source: self-hosted\n\n[binary PNG bytes]",
    responseNote: "The generated icons are local SVG-derived assets, not Google Maps assets. Both /sprites/poi.json and /sprites/poi@2x.png resolve to the same sheet.",
  }),
  defineEndpoint({
    id: "health",
    group: "Health",
    method: "GET",
    path: "/health",
    title: "Health summary",
    summary: "Basic process-level summary with status, version, and uptime. No key required.",
    permission: "open",
    access: "keyless",
    accessNote: "No key. This never probes dependencies; use /health/ready for dependency status.",
    rateLimit: "Not rate limited",
    parameters: [],
    response: json({ status: "ok", version: "1.0.0", uptime: 8421 }),
  }),
  defineEndpoint({
    id: "health-live",
    group: "Health",
    method: "GET",
    path: "/health/live",
    title: "Liveness probe",
    summary: "Process-only liveness check. No dependencies and no API key required.",
    permission: "open",
    access: "keyless",
    accessNote: "No key. A live process does not prove PostgreSQL, Redis, or providers work.",
    rateLimit: "Not rate limited",
    parameters: [],
    response: json({ status: "live", version: "1.0.0", uptime: 8421 }),
    guides: [REDIS_GUIDE],
  }),
  defineEndpoint({
    id: "health-ready",
    group: "Health",
    method: "GET",
    path: "/health/ready",
    title: "Readiness probe",
    summary: "Checks PostgreSQL, Redis, the event bridge, and configured route providers. Returns 503 only when PostgreSQL is not ready.",
    permission: "open",
    access: "keyless",
    accessNote: "No key. Missing Redis, event bridge, or route providers are reported as degraded with HTTP 200.",
    rateLimit: "Not rate limited",
    parameters: [],
    response: json({
      status: "ready",
      version: "1.0.0",
      uptime: 8421,
      checks: {
        process: { status: "healthy", uptime: 8421 },
        postgres: { status: "healthy", latencyMs: 3 },
        redis: { status: "healthy" },
        eventBridge: { status: "healthy" },
        routeProviders: { status: "healthy", providers: { osrm: { status: "healthy", latencyMs: 12 } } },
      },
    }),
    responseNote: "status is not_ready with HTTP 503 only when PostgreSQL is unavailable; ready and degraded both return HTTP 200. Individual checks remain truthful.",
    guides: [REDIS_GUIDE],
    result: {
      summary: [
        { label: "Status", path: "status" },
        { label: "Postgres", path: "checks.postgres.status" },
        { label: "Redis", path: "checks.redis.status" },
        { label: "Event bridge", path: "checks.eventBridge.status" },
        { label: "Providers", path: "checks.routeProviders.status" },
      ],
    },
  }),
  defineEndpoint({
    id: "metrics",
    group: "Health",
    method: "GET",
    path: "/metrics",
    title: "Operational metrics",
    summary: "Bounded counters, gauges, and histograms for cache operations, rate limits, delivery events, telemetry, and routing.",
    permission: "open",
    access: "keyless",
    accessNote: "No key. Metric labels are coarse; keys, tenants, user ids, delivery ids, and paths stay in logs.",
    rateLimit: "Not rate limited",
    parameters: [],
    response: `# HELP map_cache_operations Cache operation outcomes\nmap_cache_operations{operation="get",result="hit"} 1842\nmap_cache_operations{operation="get",result="miss"} 231\n# HELP map_delivery_events_processed Delivery stream events handled\nmap_delivery_events_processed 912\nmap_event_stream_entries 128\nmap_event_dlq_entries 0\nmap_telemetry_pings{profile="driving"} 540`,
    responseNote: "Prometheus-style text, not JSON.",
    guides: [REDIS_GUIDE],
  }),
];

export function endpointById(id: string): EndpointDoc | undefined {
  return ENDPOINTS.find((endpoint) => endpoint.id === id);
}

export function docsHref(id: string): string {
  return `/docs#endpoint-${id}`;
}

export function playgroundHref(id: string): string {
  return `/playground?endpoint=${encodeURIComponent(id)}`;
}

export type AuthMode = "embedded-public" | "custom-key" | "admin-token" | "keyless";

export interface AuthGuidance {
  title: string;
  detail: string;
}

export function defaultAuthMode(endpoint: EndpointDoc): AuthMode {
  if (endpoint.access === "keyless") return "keyless";
  if (endpoint.access === "admin") return "admin-token";
  if (endpoint.access === "service") return "custom-key";
  return "embedded-public";
}

export function accessGuidance(endpoint: EndpointDoc): AuthGuidance {
  if (endpoint.access === "service") {
    return {
      title: "Server-only endpoint (Service Key required)",
      detail: `${endpoint.accessNote} A missing or invalid key returns 401; a key without ${endpoint.permission} returns 403. Paste a service key above to test live, or run with the public key to inspect the 403 response.`,
    };
  }
  if (endpoint.access === "admin") {
    return {
      title: "Admin endpoint (Admin Token required)",
      detail: `${endpoint.accessNote} Paste a Bearer token from admin login to run live. Missing credentials return 401; non-admin sessions return 403.`,
    };
  }
  if (endpoint.access === "keyless") {
    return {
      title: "Open endpoint (No key required)",
      detail: endpoint.accessNote,
    };
  }
  return {
    title: "Browser-ready endpoint (Public Key included)",
    detail: `${endpoint.accessNote} Ready to run immediately with the embedded public key.`,
  };
}

export function endpointValues(endpoint: EndpointDoc): Record<string, string> {
  return Object.fromEntries(endpoint.fields.map((field) => [field.name, field.defaultValue]));
}

export function isFieldRequired(endpoint: EndpointDoc, field: PlaygroundField): boolean {
  if (field.required !== undefined) return field.required;
  const root = field.name.split(".")[0];
  return endpoint.parameters.some(
    (parameter) => parameter.required && (parameter.name === field.name || parameter.name === root),
  );
}

export function parameterForField(endpoint: EndpointDoc, field: PlaygroundField): EndpointParameter | undefined {
  const root = field.name.split(".")[0];
  return endpoint.parameters.find((parameter) => parameter.name === field.name || parameter.name === root);
}

export function buildEndpointUrl(endpoint: EndpointDoc, values: Record<string, string>, base: string = API_BASE): string {
  const query = new URLSearchParams();
  for (const field of endpoint.fields) {
    if (field.location !== "query") continue;
    const value = (values[field.name] ?? field.defaultValue).trim();
    if (value) query.set(field.name, value);
  }
  const suffix = query.toString() ? `?${query.toString()}` : "";
  return `${base.replace(/\/+$/, "")}${resolvedPath(endpoint.path, values)}${suffix}`;
}

export function buildEndpointBody(endpoint: EndpointDoc, values: Record<string, string>): Record<string, unknown> | null {
  return buildBodyFromFields(endpoint.fields, values);
}

export function buildRequestHeaders(
  endpoint: EndpointDoc,
  values: Record<string, string>,
  mode: AuthMode,
  options: { key?: string; token?: string; lang?: string } = {},
): Record<string, string> {
  const lang = options.lang ?? values.lang ?? "en";
  const headers: Record<string, string> = {};
  const hasBody = endpoint.method !== "GET" && endpoint.fields.some((field) => field.location === "body");
  if (hasBody) {
    headers["Content-Type"] = "application/json";
  }

  if (mode === "embedded-public") {
    Object.assign(headers, mapRequestHeaders(lang));
  } else if (mode === "custom-key") {
    const key = options.key?.trim() || PUBLIC_MAP_API_KEY;
    if (key) headers["X-API-Key"] = key;
    if (lang) headers["X-Lang"] = lang;
  } else if (mode === "admin-token") {
    const token = options.token?.trim();
    if (token) headers["Authorization"] = `Bearer ${token}`;
    if (lang) headers["X-Lang"] = lang;
  } else if (endpoint.path.startsWith("/api/v1/map/") && PUBLIC_MAP_API_KEY) {
    headers["X-API-Key"] = PUBLIC_MAP_API_KEY;
    if (lang) headers["X-Lang"] = lang;
  }

  for (const field of endpoint.fields) {
    if (field.location !== "header") continue;
    const value = (values[field.name] ?? field.defaultValue).trim();
    if (value) headers[field.name] = value;
  }

  return headers;
}

function safeCurlHeaderValue(name: string, value: string, mode: AuthMode): string {
  const lower = name.toLowerCase();
  if (lower === "x-api-key") return mode === "embedded-public" ? "$PUBLIC_MAP_API_KEY" : "<your-key>";
  if (lower === "authorization") return "<admin-token>";
  return value.replace(/"/g, '\\"');
}

export function buildLiveCurl(options: {
  endpoint: EndpointDoc;
  url: string;
  body: Record<string, unknown> | null;
  headers: Record<string, string>;
  mode: AuthMode;
}): string {
  const { endpoint, url, body, headers, mode } = options;
  const lines = [`curl ${endpoint.method === "GET" ? "" : `-X ${endpoint.method} `}"${url}"`];
  if (body) lines.push('-H "Content-Type: application/json"');

  for (const [name, value] of Object.entries(headers)) {
    if (name.toLowerCase() === "content-type") continue;
    lines.push(`-H "${name}: ${safeCurlHeaderValue(name, value, mode)}"`);
  }
  if (body) lines.push(`-d '${JSON.stringify(body, null, 2)}'`);
  return lines.join(" \\\n  ");
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function readPath(payload: unknown, path: string): unknown {
  if (!path) return payload;
  let cursor: unknown = payload;
  for (const segment of path.split(".")) {
    if (Array.isArray(cursor)) {
      const index = Number(segment);
      if (!Number.isInteger(index) || index < 0) return undefined;
      cursor = cursor[index];
      continue;
    }
    if (!isRecord(cursor)) return undefined;
    cursor = cursor[segment];
  }
  return cursor;
}

function displayValue(value: unknown): string {
  if (value === undefined || value === null) return "—";
  if (typeof value === "boolean") return value ? "yes" : "no";
  if (Array.isArray(value)) return value.map(displayValue).join(", ");
  if (isRecord(value)) return JSON.stringify(value);
  return String(value);
}

export interface ResultPoint {
  id: string;
  lng: number;
  lat: number;
  label?: string;
  tone: "cyan" | "emerald" | "amber";
}

export interface MapResult {
  points: ResultPoint[];
  route: Array<[number, number]>;
}

function pointFromValue(value: unknown, index: number, tone: ResultPoint["tone"], labelPath?: string): ResultPoint | null {
  let latRaw: unknown;
  let lngRaw: unknown;
  let record: Record<string, unknown> | null = null;

  if (Array.isArray(value) && value.length >= 2) {
    lngRaw = value[0];
    latRaw = value[1];
  } else if (isRecord(value)) {
    record = value;
    latRaw = value.latitude ?? value.lat;
    lngRaw = value.longitude ?? value.lng;
    if ((latRaw === undefined || lngRaw === undefined) && Array.isArray(value.coordinates)) {
      return pointFromValue(value.coordinates, index, tone, labelPath);
    }
  } else {
    return null;
  }

  const lat = Number(latRaw);
  const lng = Number(lngRaw);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const id =
    record &&
    [record.id, record.driverId, record.placeId, record.name, record.label].find(
      (candidate) => typeof candidate === "string" && candidate.trim(),
    );
  const resolvedId = typeof id === "string" && id ? id : `${tone}-${index}`;
  const labelled = labelPath ? readPath(value, labelPath) : undefined;
  const label = labelled === undefined || labelled === null ? resolvedId : displayValue(labelled);

  return { id: resolvedId, lng, lat, label, tone };
}

export function buildMapResult(
  endpoint: EndpointDoc,
  payload: unknown,
  values: Record<string, string> = {},
): MapResult {
  const points: ResultPoint[] = [];
  const route: Array<[number, number]> = [];

  for (const group of endpoint.result?.points ?? []) {
    const value = readPath(payload, group.path);
    const candidates = Array.isArray(value) ? value : [value];
    candidates.forEach((candidate, index) => {
      const point = pointFromValue(candidate, index, group.tone, group.labelPath);
      if (point) points.push(point);
    });
  }

  const fallback = endpoint.result?.fallbackPoint;
  if (fallback) {
    const rawLat = values[fallback.lat]?.trim();
    const rawLng = values[fallback.lng]?.trim();
    if (rawLat && rawLng) {
      const lat = Number(rawLat);
      const lng = Number(rawLng);
      if (Number.isFinite(lat) && Number.isFinite(lng) && (lat !== 0 || lng !== 0)) {
        points.push({ id: "requested-point", lng, lat, label: fallback.label ?? "Requested point", tone: "cyan" });
      }
    }
  }

  for (const path of endpoint.result?.routePaths ?? []) {
    const value = readPath(payload, path);
    if (!Array.isArray(value)) continue;
    for (const coordinate of value) {
      if (!Array.isArray(coordinate) || coordinate.length < 2) continue;
      const lng = Number(coordinate[0]);
      const lat = Number(coordinate[1]);
      if (Number.isFinite(lng) && Number.isFinite(lat)) route.push([lng, lat]);
    }
  }

  return { points, route };
}

export interface ResultSummaryItem {
  label: string;
  value: string;
}

export function buildResultSummary(
  endpoint: EndpointDoc,
  payload: unknown,
  base: ResultSummaryItem[] = [],
): ResultSummaryItem[] {
  const items = [...base];
  for (const field of endpoint.result?.summary ?? []) {
    const value = readPath(payload, field.path);
    let formatted = displayValue(value);
    if (field.format === "count") formatted = Array.isArray(value) ? String(value.length) : value === undefined || value === null ? "0" : "1";
    if (field.format === "boolean") formatted = value === true ? "yes" : value === false ? "no" : "—";
    if (field.format === "join" && Array.isArray(value)) formatted = value.map(displayValue).join(", ");
    items.push({ label: field.label, value: formatted });
  }
  return items;
}

export interface ResultCell {
  value: string;
  code?: boolean;
}

export interface ResultTableData {
  columns: string[];
  rows: ResultCell[][];
}

function pointLabel(value: unknown, index: number): string {
  const point = pointFromValue(value, index, "cyan");
  return point ? `${index + 1} · ${point.lat}, ${point.lng}` : `${index + 1} · —`;
}

function matrixCellFlags(payload: unknown, row: number, column: number): string {
  const unavailable = readPath(payload, "unavailableCells");
  const estimated = readPath(payload, "estimatedCells");
  const unavailableRow = Array.isArray(unavailable) ? unavailable[row] : undefined;
  const estimatedRow = Array.isArray(estimated) ? estimated[row] : undefined;
  if (Array.isArray(unavailableRow) && unavailableRow[column] === true) return "unavailable";
  if (Array.isArray(estimatedRow) && estimatedRow[column] === true) return "estimated";
  return "real";
}

function matrixTable(payload: unknown, matrix: unknown[]): ResultTableData {
  const originsValue = readPath(payload, "sources") ?? readPath(payload, "origins") ?? [];
  const destinationsValue = readPath(payload, "destinations") ?? [];
  const origins = Array.isArray(originsValue) ? originsValue : [];
  const destinations = Array.isArray(destinationsValue) ? destinationsValue : [];

  const rows: ResultCell[][] = [];
  matrix.forEach((row, rowIndex) => {
    if (!Array.isArray(row)) return;
    row.forEach((cell, columnIndex) => {
      rows.push([
        { value: pointLabel(origins[rowIndex], rowIndex) },
        { value: pointLabel(destinations[columnIndex], columnIndex) },
        { value: displayValue(cell), code: true },
        { value: matrixCellFlags(payload, rowIndex, columnIndex) },
      ]);
    });
  });

  return { columns: ["Origin", "Destination", "Duration", "Evidence"], rows };
}

export function buildResultTable(endpoint: EndpointDoc, payload: unknown): ResultTableData | null {
  const spec = endpoint.result?.table;
  if (!spec) return null;
  const value = readPath(payload, spec.path);
  if (!Array.isArray(value)) return null;
  if (spec.kind === "matrix") return matrixTable(payload, value);

  const columns = spec.columns ?? [];
  const rows = value.map((item): ResultCell[] =>
    columns.map((column): ResultCell => {
      let raw: unknown;
      if (column.kind === "coordinates") {
        const point = pointFromValue(item, 0, "cyan");
        raw = point ? `${point.lat}, ${point.lng}` : undefined;
      } else {
        raw = readPath(item, column.path);
        if (raw === undefined && column.fallback) {
          raw = readPath(item, column.fallback);
          if (raw === undefined) raw = readPath(payload, column.fallback);
        }
      }
      let formatted = displayValue(raw);
      if (column.format === "boolean") formatted = raw === true ? "yes" : raw === false ? "no" : "—";
      if (column.format === "count") formatted = Array.isArray(raw) ? String(raw.length) : displayValue(raw);
      return { value: formatted, code: column.kind === "code" };
    }),
  );

  return { columns: columns.map((column) => column.label), rows };
}

export const PLAYGROUND_PRESETS: Record<string, Array<{ label: string; values: Record<string, string> }>> = {
  autocomplete: [
    { label: "Bole (Addis bias)", values: { q: "Bole", bbox: "", lat: "8.9961", lng: "38.7877", city: "Addis Ababa", lang: "en" } },
    { label: "Gondar (Bounding Box)", values: { q: "Gondar", bbox: "12.2,37.2,13.1,38.2", lat: "", lng: "", city: "Gondar", lang: "en" } },
    { label: "Meskel (Amharic)", values: { q: "መስቀል", bbox: "", lat: "8.9806", lng: "38.7578", lang: "am" } },
  ],
  "reverse-geocode": [
    { label: "Meskel Square", values: { lat: "8.9806", lng: "38.7578", radius: "50", lang: "en" } },
    { label: "Bole Airport", values: { lat: "8.985731", lng: "38.797355", radius: "100", lang: "en" } },
    { label: "Piassa (Amharic)", values: { lat: "9.0354", lng: "38.7516", radius: "50", lang: "am" } },
  ],
  nearby: [
    { label: "Fuel near Meskel", values: { lat: "8.9806", lng: "38.7578", radius: "1000", category: "fuel", limit: "10" } },
    { label: "Cafes in Bole", values: { lat: "8.9961", lng: "38.7877", radius: "500", category: "cafe", limit: "15" } },
    { label: "Hospitals (5 km)", values: { lat: "9.0105", lng: "38.7612", radius: "5000", category: "hospital", limit: "20" } },
  ],
  route: [
    { label: "Meskel → Airport", values: { "origin.lat": "8.9806", "origin.lng": "38.7578", "destination.lat": "8.985731", "destination.lng": "38.797355", stops: "[]", profile: "driving", steps: "true" } },
    { label: "Via Bole Medhanialem", values: { "origin.lat": "8.9806", "origin.lng": "38.7578", stops: '[{"lat":8.9961,"lng":38.7877}]', "destination.lat": "8.985731", "destination.lng": "38.797355", profile: "driving", steps: "true" } },
    { label: "Bajaj (Kazanchis → Bole)", values: { "origin.lat": "9.0185", "origin.lng": "38.7725", stops: "[]", "destination.lat": "8.9961", "destination.lng": "38.7877", profile: "bajaj", steps: "true" } },
    { label: "Walking (Piassa)", values: { "origin.lat": "9.0354", "origin.lng": "38.7516", stops: "[]", "destination.lat": "9.0302", "destination.lng": "38.7634", profile: "walking", steps: "true" } },
  ],
  matrix: [
    { label: "Addis 2×2 Grid", values: { origins: '[{"latitude":8.9806,"longitude":38.7578},{"latitude":8.9961,"longitude":38.7877}]', destinations: '[{"latitude":8.985731,"longitude":38.797355},{"latitude":9.0354,"longitude":38.7516}]', profile: "driving" } },
    { label: "Single Origin → 3 Hubs", values: { origins: '[{"latitude":8.9806,"longitude":38.7578}]', destinations: '[{"latitude":8.985731,"longitude":38.797355},{"latitude":9.0354,"longitude":38.7516},{"latitude":9.0212,"longitude":38.8015}]', profile: "driving" } },
  ],
  "dispatch-nearby": [
    { label: "Explicit Driver Candidate", values: { mode: "explicit", vehicleType: "car", "pickup.lat": "8.9806", "pickup.lng": "38.7578", candidates: '[{"driverId":"driver-1","latitude":8.986,"longitude":38.764,"vehicleType":"car","lastSeenAt":"2026-11-28T10:00:00Z"}]' } },
    { label: "Hybrid (Redis + Explicit)", values: { mode: "hybrid", vehicleType: "any", candidates: "[]" } },
  ],
  style: [
    { label: "Dark (English)", values: { style: "dark", lang: "en", showMainRoads: "false" } },
    { label: "Light (Amharic)", values: { style: "light", lang: "am", showMainRoads: "false" } },
    { label: "Dark + Main Roads", values: { style: "dark", lang: "en", showMainRoads: "true" } },
    { label: "Light + Main Roads", values: { style: "light", lang: "en", showMainRoads: "true" } },
  ],
};

export const REDIS_AGENT_SECTION = {
  id: "redis-agents",
  title: "Redis for AI agents",
  lede: "Redis is cache, telemetry, and event transport — never the source of truth. PostgreSQL is canonical for places, locations, route sessions, API keys, and audit records.",
  principles: [
    "A cache miss is not missing canonical data. Cached reads recompute from PostgreSQL or providers when Redis is unavailable.",
    "A healthy HTTP response does not prove Redis is available. Use /health/ready for dependency truth.",
    "TTLs are set on write and are not refreshed on read. A hot key can expire and be recomputed.",
    "Cache invalidation is best-effort and uses SCAN, not KEYS.",
  ],
  keyNamespaces: [
    { pattern: "map:search:…autocomplete:…", ttl: "30 min", note: "bbox is part of the key; a Gondar rectangle never reuses an Addis result." },
    { pattern: "map:<route-md5>", ttl: "1 hour", note: "Includes origin, stops, destination, profile, alternatives, language, and Lua profile namespace." },
    { pattern: "map:reverse:<coord>:<radius>", ttl: "24 hours", note: "Deterministic coordinate key." },
    { pattern: "map:nearby:<coord>:<radius>:<category>:<limit>", ttl: "15 min", note: "Radius is metres." },
    { pattern: "map:recommendation:<coordHash>", ttl: "7 days", note: "Accepted names only; enrichment never boosts confidence." },
    { pattern: "map:session:<tenant>:<id> and :delivery:<deliveryId>", ttl: "24 hours", note: "Tenant-scoped; individual revisions are not cached." },
    { pattern: "map:<matrix-hash>", ttl: "30 sec", note: "Profile, origins, destinations, and tenant are hashed." },
    { pattern: "map:ratelimit:* and map:<telemetry-cell>", ttl: "policy / rolling", note: "Rate limits fail closed when Redis cannot serve counters." },
    { pattern: "delivery:lifecycle:stream, delivery:lifecycle:dlq", ttl: "retention-managed", note: "Streams are top-level keys and do not use the map: prefix." },
  ],
  degradation: [
    "get/mget/exists return miss/empty/false; set/del/delPattern become counted no-ops.",
    "incrementWithTtl throws so rate limiting fails closed; the in-process fallback limiter is bounded.",
    "Telemetry aggregation throws 503 TELEMETRY_UNAVAILABLE when Redis cannot serve the Lua write.",
    "The event bridge marks itself unhealthy; /health/ready then reports eventBridge unhealthy.",
  ],
  reconnectStates: [
    "disconnected → connecting → connected",
    "connected or connecting → reconnecting → unavailable",
    "Only connected attempts commands. unavailable stops scheduling further reconnects.",
    "ping() performs a real PONG probe; lazyConnect, no offline queue, fail-fast commands, explicit exponential backoff.",
  ],
  stream: {
    main: "delivery:lifecycle:stream",
    pubsub: "delivery:lifecycle (compatibility ingress only)",
    group: "map-service",
    dlq: "delivery:lifecycle:dlq",
    attempts: "delivery:lifecycle:attempts:<streamId> (24h TTL)",
    envelope: 'XADD delivery:lifecycle:stream * data \'{"type":"DELIVERY_COMPLETED","eventId":"stable-id","deliveryId":"d-1","tenantId":"t-1","timestamp":"2026-11-28T10:00:00Z"}\' eventId stable-id tenantId t-1 type DELIVERY_COMPLETED deliveryId d-1',
    rules: [
      "Producers must publish directly to the stream with a stable eventId; Pub/Sub lacks durable delivery.",
      "Required parsed fields: type and deliveryId. Accepted types: DELIVERY_CREATED, DELIVERY_COMPLETED, DELIVERY_CANCELLED, ADDRESS_CORRECTED, DELIVERY_FAILED_LOCATION, DRIVER_HELP_REQUESTED.",
      "Invalid, stale (>30 days), future-skewed (>60s), or repeatedly failing events go to the DLQ and are ACKed on the main stream.",
      "XAUTOCLAIM reclaims idle pending entries; after 5 attempts events are dead-lettered.",
      "ACK failures can cause duplicate handling. Consumers and downstream effects must be idempotent.",
    ],
  },
  telemetry: [
    "A Lua script aggregates speed evidence into Redis hashes: count, sum, min, max, first/last observed, and last bearing.",
    "Expiry is recalculated as lastObservedAtMs + retention, so active cells stay alive and stale cells expire.",
    "Telemetry is tenant-private evidence. Minimum samples (default 3) are required before consumers use it.",
    "readMany() returns null when Redis is unavailable; aggregateMany() throws on write failure.",
  ],
  metrics: [
    "map_cache_operations{operation,result}",
    "map_rate_limit_cache_fallbacks",
    "map_delivery_event_pending, map_delivery_event_oldest_pending_age_ms",
    "map_delivery_events_processed, map_delivery_events_failed, map_delivery_events_dead_lettered",
    "map_delivery_events_ack_failed, map_delivery_events_enqueued",
    "map_event_stream_entries, map_event_stream_entries_trimmed, map_event_dlq_entries",
    "map_event_stream_errors, map_event_stream_reconnects, map_event_retention_errors",
    "map_telemetry_evidence_lookups, map_telemetry_lookup_fanout, map_telemetry_pings, map_telemetry_ingest_errors",
  ],
  must: [
    "Read PostgreSQL for authoritative state.",
    "Send stable event ids from delivery producers.",
    "Treat matrix state and dispatch state fields as evidence quality signals.",
    "Use /health/ready and /metrics together when diagnosing caching or event delivery.",
  ],
  mustNot: [
    "Do not treat Pub/Sub as the canonical event path.",
    "Do not assume at-most-once processing.",
    "Do not add high-cardinality metric labels such as tenant, key, delivery, event, cache key, or path.",
    "Do not embed service/admin keys in browser builds; only pk_live_ public keys are allowed.",
    "Do not bypass autocomplete bbox filtering; remember it is a rectangle, not an admin boundary.",
  ],
  instructions: `You are integrating with the Open Ethiopia Map service.\n\n1. Treat PostgreSQL as canonical; Redis is only read-through cache, telemetry aggregation, and event transport.\n2. Never interpret a cache miss as missing canonical data, and never treat /health/live as a dependency check.\n3. Check /health/ready for PostgreSQL, Redis, event bridge, and route provider readiness; inspect /metrics for map_cache_operations, map_delivery_event_*, map_event_*, and map_telemetry_*.\n4. Assume TTLs are set on write and not refreshed on read: autocomplete 30m, route 1h, reverse geocode 24h, nearby 15m, recommendations 7d, sessions 24h, matrix 30s.\n5. Publish delivery outcomes directly to delivery:lifecycle:stream with a stable eventId. The map-service consumer group is map-service; invalid or exhausted events go to delivery:lifecycle:dlq.\n6. Assume duplicate delivery is possible after ACK failures; make event handling idempotent.\n7. Telemetry is tenant-private evidence aggregated by Lua, not canonical traffic truth.\n8. Use only origin-restricted pk_live_ public keys in browsers. Service/admin keys stay on trusted backends.\n9. Keep high-cardinality identifiers out of metric labels; put them in structured logs.\n10. The autocomplete bbox order is minLatitude,minLongitude,maxLatitude,maxLongitude and is a rectangle, not an admin boundary.`,
};

export const EXAMPLE_POINTS = {
  meskel: [38.7578, 8.9806] as [number, number],
  bole: [38.7877, 8.9961] as [number, number],
  airport: [38.797355, 8.985731] as [number, number],
  gondar: [38.3181, 12.5991] as [number, number],
};
