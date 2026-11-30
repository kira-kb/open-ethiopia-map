# Open Ethiopia Map — Agent Integration Skill

> **Purpose.** Give an AI coding agent everything needed to integrate a client application with Open Ethiopia Map without reverse-engineering this repository. This file is the canonical copyable skill. The web docs and playground expose the same text through a copy button.

> **Scope.** Only endpoints that exist in `src/presentation/router.ts` and its wired controllers are documented here. Examples show real request fields and real response shapes. Items that are planned, unsupported, or outside this service are called out explicitly.

---

## 1. Project overview

Open Ethiopia Map is a standalone Express/TypeScript service that acts as the canonical routing, geocoding, place-search, and map-tile authority for Ethiopia. It is consumed by customer apps, driver apps, and backend services. It uses PostgreSQL for canonical data, Redis for cache/streams, OSRM and GraphHopper for routing, Photon for provider geocoding, and MapLibre-compatible self-hosted tiles.

### 1.1 Supported capabilities

| Capability | Endpoints | Browser key usable? |
|---|---|---|
| Place autocomplete with optional geographic bbox | `GET /api/v1/map/autocomplete` | Yes |
| Reverse geocoding | `GET /api/v1/map/reverse-geocode` | Yes |
| Radius nearby search | `GET /api/v1/map/nearby` | Yes |
| Place details and verified hierarchy | `GET /api/v1/map/places/:id`, `GET /api/v1/map/places/:id/hierarchy` | Yes |
| Point-to-point and ordered multi-stop routing | `POST /api/v1/map/route` | Yes |
| Distance/duration matrix | `POST /api/v1/map/matrix` | Yes |
| Nearest eligible driver discovery | `POST /api/v1/map/dispatch/nearby` | No — service/admin only |
| Map matching, telemetry, saved places, enrichment | `/api/v1/map/match`, `/traffic/telemetry`, `/saved-places`, `/location-enrichment` | No |
| Immutable route sessions with revisions | `/api/v1/map/routes/*` | No |
| Self-hosted vector/raster tiles, styles, glyphs, sprites | `/api/v1/map/styles`, `/tiles`, `/fonts`, `/sprites` | Yes; also keyless for public assets |
| Health and metrics | `/health`, `/health/live`, `/health/ready`, `/metrics` | Keyless |

### 1.2 Base URLs and configuration

- Browser apps should use **same-origin relative URLs** by default, for example `/api/v1/map/autocomplete`.
- A build-time override is allowed only through `NEXT_PUBLIC_MAP_API_URL`. Do not embed a production host in source unless it is an approved public origin.
- Local all-in-one Compose service: `http://localhost:7860`.
- Standalone Node default: `http://localhost:8084` unless the deployment changes the port.
- Internal OSRM is not a public API; call `POST /api/v1/map/route`, not OSRM directly.
- Style URL: `/api/v1/map/styles/dark.json?lang=en&showMainRoads=false`. Available style names include `dark`, `light`, `voyager`, `street`, `osm`, `standard`, `satellite`, `topo`; the style JSON route generates vector cartography.
- Satellite imagery: use the raster route `/api/v1/map/tiles/satellite/{z}/{x}/{y}.png`. `/api/v1/map/styles/satellite.json` is light vector cartography, not imagery. Cap the camera at zoom 19; higher upstream zooms are placeholder or unavailable.
- Vector tiles: `/api/v1/map/tiles/vector/{z}/{x}/{y}.mvt` (`.pbf` is also routed as an alias).
- Raster tiles: `/api/v1/map/tiles/{style}/{z}/{x}/{y}.png`.
- Glyphs: `/api/v1/map/fonts/{fontstack}/{range}.pbf`.
- POI sprite: `/api/v1/map/sprites/poi.json` (MapLibre also requests `poi@2x.json` / `poi@2x.png`). It is generated from local SVG paths, not copied from another map provider.

### 1.3 Authentication

Send one of:

```http
X-API-Key: <key>
Authorization: Bearer <key-or-admin-token>
```

Query-string keys (`?key=` or `?apiKey=`) are accepted **only** for public tile/style/font assets. Everywhere else they are rejected.

Public browser keys are restricted to these permissions:

```text
search:read
tiles:read
route:read
route:write      # compute-only POST /api/v1/map/route; does not persist anything
matrix:read      # compute-only POST /api/v1/map/matrix
```

A public key cannot access dispatch, sessions, telemetry, map matching, saved places, enrichment, ingest, POI mutation, scraper runs, or admin APIs. It can read `GET /api/v1/map/scrapers` and `GET /api/v1/map/scrapers/status` because those are `search:read` lookups. Service keys belong on a server. Admin endpoints require an admin session token from `POST /api/v1/admin/auth/login`, sent as `Authorization: Bearer <admin-token>` or `X-Admin-Token`; API keys do not unlock `/api/v1/admin/*`. Admin/service keys with `poi:write` are used only for the POI ingest and scraper-run guards.

`X-User-Id` is honored only for service/admin keys. A public key cannot assert a user identity.

### 1.4 Request and response formats

- Most APIs use JSON request bodies and JSON responses.
- Localization is selected with query `lang`, `X-Lang` / `X-Language`, `Accept-Language`, or (where accepted) JSON `lang`. For routes, query and headers take precedence over the JSON field; the resolver does read the JSON body after them.
- Tiles return MVT/PNG bytes. Glyphs return PBF bytes. Styles return JSON. `/metrics` returns Prometheus-style plain text, not JSON.
- All route geometry coordinates and map-match coordinates use **`[longitude, latitude]`**. Search/saved-place payloads use explicit `latitude`/`longitude` or `lat`/`lng`.
- WGS84 decimal degrees are assumed. There is no reprojection endpoint.
- Distance units are metres (`"m"`). Duration units are seconds (`"s"`). Dispatch also adds localized text fields such as `etaText` and `roadDistanceText`.

### 1.5 Important limitations

- `POST /api/v1/map/route` preserves the supplied `stops` order. It does **not** optimize waypoints and has no `optimize` flag.
- The default routing profile is `driving`. The bundled OSRM graph serves `driving`, `bajaj`, and `motorcycle`; a configured GraphHopper serves `driving`, `cycling`, and `walking`. Cycling and walking are never silently remapped to driving and fail explicitly when no capable provider is configured.
- Autocomplete `bbox` is a coordinate rectangle, not an administrative boundary.
- Dispatch does not assign a driver. It ranks eligible candidates and reports `assignmentAllowed`.
- Effective rate limit is `min(apiKey.rateLimit, routeClassCap)`: route 60/min, matrix 120/min, dispatch 120/min, sessions 300/min, assets 1200/min with a key or 60/min keyless, default 600/min. Public keys cannot reach dispatch or sessions.
- Google is disabled. No Google key, request, or Google-sourced content is part of the canonical API.
- The service is production-readiness NO-GO until external producer, recovery, coverage, and throughput evidence is approved. Do not claim nationwide completeness.

---

## 2. Conventions that agents must get right

### 2.1 Coordinate order

| Context | Order |
|---|---|
| Search results and saved places | named `latitude`, `longitude` or `lat`, `lng` |
| Route request points | `{lat,lng}` or `{latitude,longitude}` |
| Route geometry | `[longitude, latitude]` |
| Map-match `coordinates` | `[longitude, latitude]` |
| MapLibre/Leaflet map centers | `[longitude, latitude]` |

Never send `[latitude, longitude]` to MapLibre or `POST /api/v1/map/match`.

### 2.2 Bounding box format

`GET /api/v1/map/autocomplete` accepts exactly:

```text
bbox=minLatitude,minLongitude,maxLatitude,maxLongitude
```

Example: `bbox=12.2,37.2,13.1,38.2`.

Malformed, reversed, out-of-range, or non-finite boxes return `400 VALIDATION_ERROR`. The bbox is inclusive, applied after every source and before ranking, included in the cache key, and echoed as `meta.filters.bbox`. It is a rectangle, not an admin polygon.

### 2.3 Error shapes

There is a canonical error envelope:

```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid query parameters",
    "details": {}
  }
}
```

But several endpoints use deliberate plain shapes. Do not normalize them in documentation or tests:

| Case | Actual body |
|---|---|
| Missing/invalid key | `{ "error": "Unauthorized", "message": "..." }` |
| Forbidden key | `{ "error": "Forbidden", "message": "..." }` |
| Rate limit | `{ "success": false, "error": "API key or route-class rate limit exceeded", "limit": 60, "windowMs": 60000 }` |
| Matrix invalid | `{ "error": "Invalid matrix request", "details": [] }` |
| Dispatch invalid | `{ "error": "Invalid dispatch request", "details": [], "traceId": "..." }` |
| Map-match invalid | `{ "success": false, "error": "...", "details": [] }` |
| Telemetry schema invalid | `{ "success": false, "error": "Invalid telemetry payload", "details": [] }` |
| Telemetry semantically invalid (stale/future/unsupported profile) | Canonical envelope with codes such as `STALE_TELEMETRY`, `FUTURE_TELEMETRY`, or `TELEMETRY_INVALID_PROFILE` |
| Tile failures | Plain text such as `Vector tile not found` |

### 2.4 Pagination

Only these surfaces paginate:

- `GET /api/v1/map/saved-places`: `limit` 1–100 default 20, `offset` 0–10000 default 0; response `meta: { total, limit, offset }`.
- `GET /api/v1/map/routes/session/:id/history`: same limit/offset bounds; response `meta: { total, limit, offset }`.
- `GET /api/v1/admin/gazetteer/reconciliation/review`: required `inputName`, optional `decision` (default `review`), plus limit/offset.

Autocomplete and nearby use `limit` but return `meta.total`; they are not offset-paginated.

---

## 3. Endpoint catalog

Status legend:

- **Implemented and tested** — wired and covered by repository tests.
- **Implemented, service-only** — wired but not executable with the embedded browser key.
- **Implemented, keyless** — open operational/static surface.
- **Not implemented** — do not create client calls for it.

### 3.1 Search and place intelligence

#### `GET /api/v1/map/autocomplete`

**Status:** Implemented and tested. Permission `search:read`; rate class `default`.

**Purpose:** Ranked place suggestions from saved places, canonical gazetteer locations, legacy PackMan places, recommendations, and provider geocoding.

**Query parameters**

| Name | Required | Type / constraints | Default | Notes |
|---|---|---|---|---|
| `q` | yes | string, min 2 chars | — | Search text |
| `limit` | no | integer 1–25 | `8` | Result cap |
| `lat` | no | number -90..90 | — | Bias/distance origin; must be paired with `lng` for `distance` |
| `lng` | no | number -180..180 | — | Bias/distance origin |
| `bbox` | no | string | — | `minLatitude,minLongitude,maxLatitude,maxLongitude` |
| `city` | no | string | — | City hint |
| `categories` | no | comma-separated string | — | Parsed, trimmed, lowercased, deduped, max 10 |
| `type` | no | `all`, `city`, `place`, `address` | `all` | Result type filter |
| `lang` | no | `en`, `am` | request header | Preferred label language |
| `userId` | no | string | — | Only honored for service/admin keys |

**Request**

```http
GET /api/v1/map/autocomplete?q=Bole&limit=5&bbox=12.2,37.2,13.1,38.2&lang=en
X-API-Key: <public-or-service-key>
X-Lang: en
```

**Response**

```json
{
  "success": true,
  "data": {
    "places": [
      {
        "id": "optional-place-id",
        "name": "Bole Garden",
        "address": "Addis Ababa, Ethiopia",
        "latitude": 12.60,
        "longitude": 37.45,
        "city": "Addis Ababa",
        "source": "GAZETTEER",
        "confidence": 0.92,
        "recommendedName": "Bole Garden",
        "matchedName": "Bole Garden",
        "language": "en",
        "verified": true,
        "distance": { "value": 1250, "unit": "m" },
        "locationType": "place",
        "locationTypeOptions": ["place"],
        "extraFields": [],
        "isSavedPlace": false,
        "savedLabel": null,
        "badge": "Gazetteer locations",
        "icon": "map-pin"
      }
    ]
  },
  "meta": {
    "total": 1,
    "sources": ["GAZETTEER_LOCATIONS"],
    "cached": false,
    "degraded": false,
    "degradedSources": [],
    "filters": {
      "categories": [],
      "type": "all",
      "language": "en",
      "bbox": "12.2,37.2,13.1,38.2"
    },
    "language": "en",
    "processingTime": 42
  }
}
```

Optional fields are omitted when absent. `distance` exists only when both `lat` and `lng` were supplied. A result's `source` is a provider/short label such as `GAZETTEER`; `meta.sources` uses the fixed search-pipeline labels such as `GAZETTEER_LOCATIONS`. `badge`/`icon` are presentation hints, not stable source identifiers.

**Errors:** `400 VALIDATION_ERROR` for invalid query, including bad bbox. Provider failures degrade via `meta.degraded`/`degradedSources` rather than inventing results.

**Usage:** typeahead pickers, map-centered search, “select a place” flows, and feeding a selected result into routing.

#### `GET /api/v1/map/reverse-geocode`

**Status:** Implemented and tested. Permission `search:read`.

**Query:** `lat` (required), `lng` (required), `radius` integer 1–500 default 50.

```http
GET /api/v1/map/reverse-geocode?lat=8.9806&lng=38.7578&radius=50
```

**Response**

```json
{
  "success": true,
  "data": {
    "address": {
      "street": "Meskel Square area",
      "city": "Addis Ababa",
      "region": "Addis Ababa",
      "country": "Ethiopia",
      "formatted": "Meskel Square area, Addis Ababa, Ethiopia"
    },
    "nearbyPlaces": [
      { "id": "meskel-sq", "name": "Meskel Square", "distance": { "value": 12, "unit": "m" } }
    ],
    "adminLevels": [],
    "hierarchy": {
      "evidence": "none",
      "status": "none",
      "note": "No verified admin evidence was found within the requested radius."
    },
    "source": "database",
    "degraded": false
  }
}
```

`source` is `database`, the provider name (for example `photon`), or `fallback`. Hierarchy metadata uses `{ evidence, status, note }` with status `verified`, `missing_link`, `none`, or `unavailable`. Missing city/admin evidence is omitted or marked unverified; do not fabricate it.

**Errors:** `400 VALIDATION_ERROR` for invalid coordinates/radius.

#### `GET /api/v1/map/nearby`

**Status:** Implemented and tested. Permission `search:read`.

**Query:** `lat`, `lng` required; `radius` integer 1..configured max default 500 metres; `category` optional; `limit` 1–50 default 20.

**Response**

```json
{
  "success": true,
  "data": {
    "places": [
      {
        "id": "meskel-sq",
        "name": "Meskel Square",
        "latitude": 8.9806,
        "longitude": 38.7578,
        "city": "Addis Ababa",
        "category": "civic",
        "source": "PACKMAN",
        "distance": { "value": 0, "unit": "m" }
      }
    ]
  },
  "meta": { "total": 1, "lang": "en" }
}
```

**Errors:** `400 VALIDATION_ERROR`. Empty `places` with `total: 0` is a valid result.

#### `GET /api/v1/map/places/:id`

**Status:** Implemented and tested. Permission `search:read`. Path `id` must be 1–128 chars matching `^[A-Za-z0-9][A-Za-z0-9._:-]*$`.

**Response**

```json
{
  "success": true,
  "data": {
    "place": {
      "id": "meskel-sq",
      "name": "Meskel Square",
      "displayName": "Meskel Square",
      "officialName": null,
      "shortName": null,
      "aliases": ["መስቀል አደባባይ"],
      "latitude": 8.9806,
      "longitude": 38.7578,
      "address": {
        "street": null,
        "city": "Addis Ababa",
        "country": "Ethiopia",
        "formatted": "Addis Ababa, Ethiopia"
      },
      "category": "civic",
      "subcategory": null,
      "locationType": "place",
      "sourceProvider": "OPEN_STREET_MAP",
      "locationId": "optional-canonical-id",
      "source": "IMPORTED_DATASET",
      "verified": true,
      "confidence": 0.9
    },
    "adminLevels": []
  }
}
```

`source` uses canonical `PlaceSource` values such as `OPEN_STREET_MAP`, `PACKMAN`, `IMPORTED_DATASET`, or `MANUAL`; `*_LOCATIONS` labels belong only in autocomplete `meta.sources`. `meta` contains hierarchy evidence metadata as `{ evidence, status, note }`. Errors: canonical `NOT_FOUND` or `VALIDATION_ERROR`.

#### `GET /api/v1/map/places/:id/hierarchy`

**Status:** Implemented and tested. Permission `search:read`. Query `radius` integer 1–500 default 50.

**Response**

```json
{
  "success": true,
  "data": {
    "placeId": "meskel-sq",
    "latitude": 8.9806,
    "longitude": 38.7578,
    "radiusMeters": 50,
    "adminLevels": []
  },
  "meta": {
    "evidence": "none",
    "status": "none",
    "note": "No verified admin evidence was found within the requested radius."
  }
}
```

### 3.2 Routing and mobility

#### `POST /api/v1/map/route`

**Status:** Implemented and tested. Permission `route:write`; rate class `route` 60/min. This computes a route and does not persist a session.

**Request body**

```json
{
  "origin": { "lat": 8.9806, "lng": 38.7578 },
  "stops": [
    { "lat": 8.9874, "lng": 38.7965 },
    { "lat": 9.0100, "lng": 38.7400 }
  ],
  "destination": { "latitude": 9.0320, "longitude": 38.7516 },
  "profile": "driving",
  "alternatives": 0,
  "steps": true
}
```

Rules:

- Each point accepts `{lat,lng}` or `{latitude,longitude}`.
- `stops` is optional, maximum `MAX_ROUTE_STOPS` (default 23). Order is `origin → stops[0] → … → destination`.
- `profile` accepts canonical `driving`, `bajaj`, `cycling`, `walking`, `motorcycle` plus aliases `car`, `automobile`, `auto`, `tuktuk`, `tuk_tuk`, `bike`, `bicycle`, `foot`, `pedestrian`, `moto`, and `motorbike`. Default is `driving`.
- `alternatives` integer 0–3; `steps` boolean.
- There is no waypoint optimization.

**Response**

```json
{
  "success": true,
  "data": {
    "routes": [
      {
        "id": "route_osrm_0",
        "summary": {
          "distance": { "value": 4250, "unit": "m" },
          "duration": { "value": 684, "unit": "s" },
          "distanceText": "4.3 km",
          "durationText": "11 min"
        },
        "geometry": {
          "type": "LineString",
          "coordinates": [[38.7578, 8.9806], [38.7601, 8.9822]]
        },
        "waypoints": [
          { "index": 0, "lat": 8.9806, "lng": 38.7578, "snapDistance": 3.2 },
          { "index": 1, "lat": 8.9874, "lng": 38.7965, "snapDistance": 1.1 }
        ],
        "steps": [
          {
            "instruction": "Head east on Meskel Square",
            "distance": { "value": 320, "unit": "m" },
            "duration": { "value": 45, "unit": "s" },
            "distanceText": "320 m",
            "durationText": "45 s",
            "type": "turn",
            "modifier": "right"
          }
        ],
        "provider": "osrm"
      }
    ]
  },
  "meta": { "cached": false, "processingTime": 128 }
}
```

`steps` is omitted when the provider returns none. There is no `instructions`, `legs`, `optimize`, scalar `summary.distance`, or encoded polyline on this endpoint. IDs, geometry, text, and timing values in examples are illustrative; branch on field names, not sample values. Route IDs are provider-prefixed (`route_osrm_0` for OSRM, `route_graphhopper_0` for GraphHopper).

**Errors:** `400 VALIDATION_ERROR`; `400 PROFILE_NOT_SUPPORTED`; `400 PROFILE_NOT_ALLOWED` (bajaj restrictions); `409 ROAD_BLOCKED`; `503 ROUTING_UNAVAILABLE`. Synthetic fallback routes are rejected, never returned as success.

#### `POST /api/v1/map/matrix`

**Status:** Implemented and tested. Permission `matrix:read`; rate class `matrix` 120/min.

**Request**

```json
{
  "origins": [
    { "latitude": 8.9806, "longitude": 38.7578 },
    { "latitude": 9.0100, "longitude": 38.7400 }
  ],
  "destinations": [
    { "latitude": 8.9874, "longitude": 38.7965 },
    { "latitude": 9.0320, "longitude": 38.7516 }
  ],
  "profile": "driving",
  "annotations": ["duration", "distance"]
}
```

Origins/destinations are 1–50 each; cell count is capped at 1000.

**Response**

```json
{
  "success": true,
  "lang": "en",
  "durations": [[0, 684], [702, 0]],
  "distances": [[0, 4250], [4380, 0]],
  "sources": [
    { "latitude": 8.9806, "longitude": 38.7578 },
    { "latitude": 9.0100, "longitude": 38.7400 }
  ],
  "destinations": [
    { "latitude": 8.9874, "longitude": 38.7965 },
    { "latitude": 9.0320, "longitude": 38.7516 }
  ],
  "profile": "driving",
  "provider": "osrm",
  "state": "real",
  "estimatedCells": [[false, false], [false, false]],
  "unavailableCells": [[false, false], [false, false]],
  "publicFallback": false,
  "durationsFormatted": [["0 s", "11 min"], ["12 min", "0 s"]],
  "distancesFormatted": [["0 m", "4.3 km"], ["4.4 km", "0 m"]]
}
```

`state` is `real`, `estimated`, `partial`, or `unavailable`. Top-level `success` is false for `partial`/`unavailable` even though HTTP may be 200. A `reason` explains degraded states. Never treat a number as reliable without checking evidence fields.

**Errors:** plain `{ "error": "Invalid matrix request", "details": [] }` and `{ "error": "Failed to compute distance matrix", "message": "..." }`.

#### `POST /api/v1/map/dispatch/nearby`

**Status:** Implemented, service-only. Permission `dispatch:write`; rate class `dispatch` 120/min. The embedded browser key cannot call this endpoint.

**Purpose:** Rank eligible nearby drivers for a pickup. It is **not** a simple “geographically closest driver” lookup and it does not create an assignment.

**Request**

```json
{
  "pickup": { "latitude": 8.9806, "longitude": 38.7578 },
  "vehicleType": "car",
  "deliveryId": "delivery-123",
  "radiusKm": 5,
  "limit": 10,
  "mode": "explicit",
  "candidates": [
    {
      "driverId": "driver-1",
      "latitude": 8.9850,
      "longitude": 38.7900,
      "vehicleType": "car",
      "lastSeenAt": "2026-11-28T10:00:00.000Z",
      "metadata": { "online": true }
    }
  ],
  "ranking": {
    "strategy": "eta",
    "maxCandidates": 50,
    "chunkSize": 10,
    "maxLocationAgeSeconds": 120,
    "ttlSeconds": 30
  },
  "traceId": "trace-123"
}
```

Rules:

- `pickup` accepts `{lat,lng}` or `{latitude,longitude}`.
- `vehicleType` normalizes to `any` (default), `car`, `bajaj`, `bike`, or `truck`. Accepted aliases include `mixed`, `driving`, `automobile`, `sedan`, `auto`, `tuktuk`, `tuk_tuk`, `bicycle`, `cycling`, `scooter`, `motorcycle`, `moto`, `motorbike`, and `van`; responses use the canonical value.
- `radiusKm` 0.1–50 default 5. **Radius is applied only to Redis GEO discovery; explicit candidates are not radius-filtered.**
- `limit` 1–50 default 10. `mode` is `auto`, `explicit`, `redis`, or `hybrid`.
- `tenantId` in the body is ignored; authenticated tenant context wins. Missing tenant context returns `400 VALIDATION_ERROR`.
- Eligibility checks include valid driver ID, valid coordinates, supported vehicle type, vehicle-type match, and duplicate-driver rejection. Invalid or stale `lastSeenAt` is rejected; an absent timestamp is ranked but produces `locationFreshness: "unknown"` and is not assignable. Freshness is required for assignability.
- Ranking uses road duration from the matrix after a straight-line prefilter; fallback states are explicit.

**Response**

```json
{
  "success": true,
  "state": "real",
  "partial": false,
  "assignmentAllowed": true,
  "pickup": { "latitude": 8.9806, "longitude": 38.7578 },
  "requestedVehicleType": "car",
  "mode": "explicit",
  "count": 1,
  "candidates": [
    {
      "driverId": "driver-1",
      "vehicleType": "car",
      "source": "explicit",
      "coordinates": { "latitude": 8.9850, "longitude": 38.7900 },
      "straightDistanceMeters": 920,
      "roadDistanceMeters": 1450,
      "roadDurationSeconds": 312,
      "etaMinutes": 5,
      "etaText": "5 min",
      "roadDistanceText": "1.5 km",
      "lastSeenAt": "2026-11-28T10:00:00.000Z",
      "locationAgeSeconds": 12,
      "locationFreshness": "fresh",
      "metadata": { "online": true },
      "estimated": false,
      "assignable": true,
      "rankingScore": 0.91,
      "vehicleLabel": "Car"
    }
  ],
  "rankingSource": "osrm",
  "confidence": "high",
  "fallbackUsed": false,
  "traceId": "trace-123",
  "cacheHitCount": 0,
  "rejectedCandidates": [],
  "lang": "en"
}
```

Candidate fields include `driverId`, `vehicleType`, `source`, `coordinates`, straight/road distance, road duration, ETA, freshness, `estimated`, `assignable`, optional `rankingScore`, `vehicleLabel`, `etaText`, and `roadDistanceText`.

`assignmentAllowed` can be true only for `state: "real"`, high confidence, no fallback, not partial, and no unknown freshness. Empty/unavailable results are HTTP 200 with `success:false`, `state:"unavailable"`, `count:0`, `candidates:[]`, `confidence:"low"`, and `assignmentAllowed:false`.

**Errors:** `{ "error": "Invalid dispatch request", "details": [], "traceId": "..." }` or `{ "error": "VALIDATION_ERROR", "message": "...", "traceId": "..." }`.

#### `POST /api/v1/map/match`

**Status:** Implemented, service-only. Permission `map:match`.

**Request**

```json
{
  "coordinates": [[38.7578, 8.9806], [38.7601, 8.9822]],
  "timestamps": [1700000000000, 1700000010000],
  "profile": "driving"
}
```

`coordinates` are `[longitude, latitude]`, 2–100 points.

**Response**

```json
{
  "success": true,
  "data": {
    "success": true,
    "status": "matched",
    "confidence": 0.93,
    "matchedCoordinates": [[38.7579, 8.9807], [38.7602, 8.9822]],
    "inputCoordinates": [[38.7578, 8.9806], [38.7601, 8.9822]],
    "distanceMeters": 1240,
    "durationSeconds": 210,
    "matchCount": 1,
    "profile": "driving",
    "profileAdjusted": false
  }
}
```

`status` may be `matched`, `partial`, `unmatched`, or `unavailable`. Cycling/walking return HTTP 200 with top-level `success:false` and `data.status:"unavailable"`; no OSRM call is made.

#### `POST /api/v1/map/traffic/telemetry`

**Status:** Implemented, service-only. Permission `telemetry:write`.

**Request**

```json
{
  "driverId": "driver-1",
  "profile": "driving",
  "pings": [
    { "lat": 8.9806, "lng": 38.7578, "speedKmh": 34, "bearing": 91, "timestamp": 1700000000000 }
  ]
}
```

`speedKmh` 0–250; `bearing` 0–360.

**Response**

```json
{
  "success": true,
  "data": {
    "success": true,
    "driverId": "driver-1",
    "processedPings": 1,
    "averageSpeedKmh": 34,
    "congestedSegmentsRecorded": 0
  }
}
```

Invalid, stale, or future payloads do not become successful ingestion. Schema parse failures use the plain telemetry shape `{ "success": false, "error": "Invalid telemetry payload", "details": [] }`; semantic failures use the canonical `{ success: false, error: { code, message } }` envelope with codes such as `STALE_TELEMETRY`, `FUTURE_TELEMETRY`, or `TELEMETRY_INVALID_PROFILE`.

### 3.3 Route sessions (service-only)

All route-session endpoints require `session:read` or `session:write` and rate class `sessions`. They are not available to the browser key.

| Method/path | Purpose |
|---|---|
| `POST /api/v1/map/routes/create` | Create canonical session and immutable revision v1 |
| `GET /api/v1/map/routes/session/:id` | Get by session id |
| `GET /api/v1/map/routes/delivery/:deliveryId` | Get by delivery id |
| `POST /api/v1/map/routes/session/:id/replan` | Create a new immutable revision |
| `POST /api/v1/map/routes/session/:id/close` | Close as completed or cancelled |
| `POST /api/v1/map/routes/session/:id/check-deviation` | Check GPS deviation from planned geometry |
| `GET /api/v1/map/routes/session/:id/history` | Paginated revision audit trail |

Create body:

```json
{
  "deliveryId": "delivery-123",
  "origin": { "lat": 8.9806, "lng": 38.7578 },
  "stops": [{ "lat": 8.9874, "lng": 38.7965 }],
  "destination": { "lat": 9.0320, "lng": 38.7516 },
  "profile": "driving"
}
```

Create response (`201 Created`):

```json
{
  "success": true,
  "data": {
    "session": {
      "id": "session-id",
      "deliveryId": "delivery-123",
      "provider": "osrm",
      "profile": "driving",
      "origin": { "lat": 8.9806, "lng": 38.7578 },
      "destination": { "lat": 9.0320, "lng": 38.7516 },
      "distanceMeters": 4250,
      "durationSeconds": 684,
      "distanceText": "4.3 km",
      "durationText": "11 min",
      "geometry": { "type": "LineString", "coordinates": [] },
      "instructions": [],
      "currentRevision": 1,
      "status": "active",
      "createdAt": "2026-11-28T10:00:00.000Z",
      "updatedAt": "2026-11-28T10:00:00.000Z"
    }
  },
  "meta": { "cached": false, "processingTime": 120 }
}
```

Replan body accepts an optional `reason` (`DRIVER_REQUEST`, `TRAFFIC`, `ROAD_CLOSED`, `PROVIDER_FAILOVER`, `SYSTEM`), defaulting to `DRIVER_REQUEST`, and optional new origin/destination/stops/profile. Response contains `data.session` and `data.revision`, with `meta.processingTime`. Revision has `id`, `previousRevisionId`, `version`, `provider`, `profile`, `geometry`, distance/duration values and text, `instructions`, `reason`, `cacheHit`, `createdAt`.

Close body is `{ "reason": "cancelled" }` only to cancel; any other value closes as completed. Response is `{ "success": true, "message": "Route session closed" }`.

Check-deviation body accepts `latitude`/`longitude` or `lat`/`lng`, plus optional non-negative `thresholdMeters` (default 100):

```json
{
  "lat": 8.9810,
  "lng": 38.7581,
  "thresholdMeters": 100
}
```

Invalid coordinates respond `400` with the plain body `{ "success": false, "message": "valid finite latitude and longitude (or lat and lng) required" }`; an invalid threshold responds `400` with `{ "success": false, "message": "thresholdMeters must be non-negative" }`.

Result shape:

```json
{
  "success": true,
  "data": {
    "status": "on_route",
    "deviationMeters": 12,
    "thresholdMeters": 100,
    "message": "Driver is on route"
  }
}
```

`data` may include an additive `reason`. `status` may be `on_route`, `off_route`, `no_session`, or `unavailable`; only the first two have `success:true`.

History response (the example page is empty, so `meta.total` is `0`):

```json
{
  "success": true,
  "data": { "revisions": [] },
  "meta": { "total": 0, "limit": 20, "offset": 0 }
}
```

`meta.total` is derived from the returned page. There is no individual revision lookup endpoint. Replan races use canonical `409 CONFLICT`.

### 3.4 Saved places and enrichment (service-only)

#### Saved places

Permissions: `saved-places:read` / `saved-places:write`. Owner comes from authenticated context; never accept client `tenantId` or `userId`. Requests require a server-side service/admin key with tenant context and a trusted `X-User-Id` header; a public key cannot assert a user identity and receives `401 UNAUTHORIZED`.

Send `X-API-Key: <service-key>` and `X-User-Id: <user-id>` with the JSON body below. Create body:

```json
{
  "label": "Home",
  "latitude": 8.9806,
  "longitude": 38.7578,
  "name": "Meskel Square",
  "address": "Addis Ababa",
  "locationType": "place",
  "extraDetails": { "gate": "main" },
  "city": "Addis Ababa",
  "isDefault": false
}
```

Update accepts any subset of the same descriptive/coordinate fields except `isDefault`.

List response:

```json
{
  "success": true,
  "data": {
    "places": [
      {
        "id": "place-id",
        "tenantId": "tenant-id",
        "userId": "user-id",
        "label": "Home",
        "name": "Meskel Square",
        "address": "Addis Ababa",
        "latitude": 8.9806,
        "longitude": 38.7578,
        "city": "Addis Ababa",
        "locationType": "place",
        "extraDetails": { "gate": "main" },
        "isDefault": false,
        "createdAt": "2026-11-28T10:00:00.000Z",
        "updatedAt": "2026-11-28T10:00:00.000Z"
      }
    ]
  },
  "meta": { "total": 1, "limit": 20, "offset": 0 }
}
```

Delete response is `{ "success": true, "data": { "message": "Saved place deleted" } }`.

#### `POST /api/v1/map/location-enrichment`

Requires an effective user ID: a trusted `X-User-Id` header from a service/admin key, or a body `userId` with a service/admin key. A public key cannot supply this identity.

Send `X-API-Key: <service-key>` and `X-User-Id: <user-id>` with the JSON body below.

```json
{
  "finalName": "Meskel Square main gate",
  "suggestedName": "Meskel Square",
  "latitude": 8.9806,
  "longitude": 38.7578,
  "locationType": "place",
  "extraDetails": { "entrance": "east" },
  "isEdit": false,
  "savePlace": true,
  "savedLabel": "Work gate"
}
```

The server computes `coordHash` with 4-decimal rounding. A client-supplied `coordHash` is ignored. Response:

```json
{
  "success": true,
  "data": {
    "message": "Location details saved",
    "enrichmentId": "enrichment-id",
    "savedPlaceId": "saved-place-id"
  }
}
```

Enrichment updates recommendation cache. It saves a place only when both `savePlace` and `savedLabel` are present and an effective user ID exists. It does **not** boost `LocationConfidence`.

### 3.5 Map assets

- `GET /api/v1/map/styles/:style.json` and `/styles/:style` — style JSON. Unknown style falls back to `dark` on this endpoint.
- `GET /api/v1/map/tiles/vector/:z/:x/:y.mvt` — raw decompressed MVT bytes, `Content-Type: application/vnd.mapbox-vector-tile`, zoom 0–20.
- `GET /api/v1/map/tiles/{style}/{z}/{x}/{y}.png` and shorthand `/tiles/{z}/{x}/{y}` — PNG raster, default style `dark`.
- `GET /api/v1/map/fonts/{fontstack}/{range}.pbf` — glyph range PBF.
- `GET /api/v1/map/sprites/:name.json` and `/sprites/:name.png` — self-hosted POI sprite atlas and metadata. `@2x` variants resolve to the same generated sheet.

These assets may be requested without a key; query-string keys are allowed here only. Failures are plain text. Do not claim vector tiles are gzip-encoded.

### 3.6 Health and metrics (keyless)

| Endpoint | Meaning |
|---|---|
| `GET /health/live` | Process-only liveness: `{ "status": "live", "version": "1.0.0", "uptime": 0 }` |
| `GET /health/ready` | Real Postgres, Redis, event bridge, provider probes |
| `GET /health` and `GET /api/v1/map/health` | Basic process summary; no dependency probes |
| `GET /metrics` | Prometheus-style plain text, `Cache-Control: no-store` |

`ready` response includes `status` (`ready`, `degraded`, `not_ready`), `version`, `uptime`, and `checks`. `process`, `postgres`, and `redis` are always present; `eventBridge` and `routeProviders` are added only when those dependencies are configured. PostgreSQL is required. Redis, the event bridge, and configured route providers are still probed and reported truthfully, but absence or failure marks the service `degraded` with HTTP 200. HTTP 503 is reserved for `not_ready` when PostgreSQL is unavailable.

### 3.7 Operational and admin endpoints

These are wired but are not public integration APIs. `/api/v1/admin/*` requires an admin session token; API keys do not unlock those routes. API keys with `poi:write` only satisfy the POI ingest and scraper-run guards.

- `POST /api/v1/admin/auth/login` → `{ success, token, user }`.
- `GET /api/v1/admin/auth/me` → `{ success, user: { email, role } }`.
- `GET/POST/PUT/DELETE /api/v1/admin/api-keys` and `POST /api/v1/admin/api-keys/:id/rotate` for key lifecycle. Public keys are rejected if they request non-browser permissions.
- `GET /api/v1/admin/gazetteer/imports/:datasetId/:version` and `GET /api/v1/admin/gazetteer/reconciliation/review` are read-only report projections with canonical `VALIDATION_ERROR`/`NOT_FOUND`/`REPORT_UNAVAILABLE` errors.
- `POST /api/v1/map/locations/ingest` and `/places/ingest` require the POI admin guard.
- `GET /api/v1/map/scrapers`, `POST /api/v1/map/scrapers/run`, `GET /api/v1/map/scrapers/status`; run requires POI admin guard.
- Static web surfaces: `/`, `/docs`, `/playground`, `/portal`, `/portal/login`. These are pages, not JSON APIs.

### 3.8 Explicitly not implemented

Do not invent client behavior for:

- Waypoint optimization or a route `optimize` flag.
- `instructions` on `POST /api/v1/map/route`; that is a route-session field.
- Per-leg breakdowns, `legs`, traffic incidents, or per-segment traffic on route responses.
- An individual route-revision lookup endpoint.
- Admin HTTP endpoints to apply imports, run backups, restore databases, or activate Google.
- Google Places endpoints or Google-sourced canonical content.
- Client-supplied `tenantId` on dispatch or saved places.
- Assignment creation from dispatch.
- Cycling/walking map matching.

---

## 4. Integration recipes

### 4.1 JavaScript / TypeScript — typed fetch with timeout

```ts
type Json = Record<string, unknown>;

export class MapApiError extends Error {
  constructor(
    public status: number,
    public body: unknown,
    message?: string,
  ) {
    super(message ?? `Map API request failed (${status})`);
  }
}

export interface MapClientOptions {
  baseUrl?: string;      // default "" means same origin
  apiKey: string;         // pk_live_ in browser; sk_live_ only on server
  lang?: "en" | "am";
  timeoutMs?: number;
}

export async function mapFetch<T>(
  path: string,
  options: MapClientOptions,
  init: RequestInit = {},
): Promise<{ data: T; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 8000);

  try {
    const response = await fetch(`${options.baseUrl ?? ""}${path}`, {
      ...init,
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": options.apiKey,
        "X-Lang": options.lang ?? "en",
        ...init.headers,
      },
    });

    const text = await response.text();
    const body: unknown = text ? JSON.parse(text) : null;
    if (!response.ok) throw new MapApiError(response.status, body);
    return { data: body as T, status: response.status };
  } finally {
    clearTimeout(timer);
  }
}
```

Handle `AbortError` separately from HTTP errors. Treat empty arrays as a valid empty state, not an error.

### 4.2 Searching a bbox and selecting a result

```ts
const params = new URLSearchParams({
  q: "Bole",
  limit: "8",
  bbox: `${minLatitude},${minLongitude},${maxLatitude},${maxLongitude}`,
});

const { data } = await mapFetch<{
  success: boolean;
  data: { places: Array<{ id?: string; name: string; latitude: number; longitude: number; address?: string }> };
}>(`/api/v1/map/autocomplete?${params}`, options);

const places = data.data.places;
const selected = places[0]; // real UI should let the user choose
if (!selected) {
  // Show an empty state: "No places in this rectangle."
}
```

Display `name`, `address`, `latitude`, `longitude`, source/badge if present, and keep the full response available for inspection.

### 4.3 Calculating an ordered multi-stop route

```ts
const { data } = await mapFetch<{
  data: { routes: Array<{ summary: { distanceText: string; durationText: string }; geometry: { coordinates: [number, number][] } }> };
}>("/api/v1/map/route", {
  ...options,
  method: "POST",
  body: JSON.stringify({
    origin: { lat: 8.9806, lng: 38.7578 },
    stops: [
      { lat: 8.9874, lng: 38.7965 },
      { lat: 9.01, lng: 38.74 },
    ],
    destination: { lat: 9.032, lng: 38.7516 },
    profile: "driving",
    steps: true,
  }),
});
```

Tell users: “Stops are visited in the order shown. This API does not optimize the order.”

### 4.4 React / Next.js client component

```tsx
"use client";

import { useEffect, useState } from "react";

type Suggestion = {
  id?: string;
  name: string;
  latitude: number;
  longitude: number;
  address?: string;
};

export function PlacePicker() {
  const [query, setQuery] = useState("Bole");
  const [items, setItems] = useState<Suggestion[]>([]);
  const [selected, setSelected] = useState<Suggestion | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "error" | "empty" | "ready">("idle");

  useEffect(() => {
    if (query.length < 2) {
      setItems([]);
      setState("idle");
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setState("loading");
      try {
        const response = await fetch(`/api/v1/map/autocomplete?q=${encodeURIComponent(query)}&limit=8`, {
          headers: { "X-API-Key": process.env.NEXT_PUBLIC_MAP_PUBLIC_API_KEY!, "X-Lang": "en" },
          signal: controller.signal,
        });
        if (!response.ok) throw new Error(String(response.status));
        const payload = await response.json();
        const next = payload.data.places as Suggestion[];
        setItems(next);
        setState(next.length ? "ready" : "empty");
      } catch (error) {
        if ((error as Error).name !== "AbortError") setState("error");
      }
    }, 250);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  return (
    <div>
      <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search a place" />
      {state === "loading" && <p>Loading suggestions…</p>}
      {state === "error" && <p>Could not load suggestions. Try again.</p>}
      {state === "empty" && <p>No places found.</p>}
      <ul>
        {items.map((place, index) => (
          <li key={place.id ?? `${place.name}-${index}`}>
            <button type="button" onClick={() => setSelected(place)} aria-pressed={selected === place}>
              {place.name}
            </button>
          </li>
        ))}
      </ul>
      {selected && <p>Selected: {selected.name} — {selected.latitude}, {selected.longitude}</p>}
    </div>
  );
}
```

### 4.5 React Native / Expo

Use the same JSON API from the app. Keep the public key in an origin-appropriate mobile client configuration or route calls through your backend; never ship a service key in the bundle.

```ts
const response = await fetch(`${API_BASE_URL}/api/v1/map/autocomplete?q=${encodeURIComponent(query)}&limit=8`, {
  headers: {
    "X-API-Key": PUBLIC_API_KEY,
    "X-Lang": "en",
  },
});
const payload = await response.json();
```

See the map examples below for `react-native-maps` and MapLibre renderers.

### 4.6 NestJS / Node backend

```ts
import { Injectable } from "@nestjs/common";

@Injectable()
export class OpenEthiopiaMapService {
  private readonly base = process.env.MAP_API_BASE_URL ?? "http://localhost:7860";
  private readonly key = process.env.MAP_SERVICE_API_KEY!;

  async nearestDriver(pickup: { latitude: number; longitude: number }) {
    const response = await fetch(`${this.base}/api/v1/map/dispatch/nearby`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-API-Key": this.key,
        "X-Lang": "en",
      },
      body: JSON.stringify({
        pickup,
        vehicleType: "car",
        radiusKm: 5,
        limit: 10,
        mode: "auto",
      }),
    });

    const payload = await response.json();
    if (!response.ok) throw new Error(payload.message ?? payload.error ?? "Dispatch request failed");
    if (!payload.assignmentAllowed) return { candidates: payload.candidates, assignable: false };
    return { candidates: payload.candidates, assignable: true };
  }
}
```

Never expose `MAP_SERVICE_API_KEY` through a controller or browser bundle.

---

## 5. Map integration examples

These examples are mirrored in the web docs and playground language selector. All maps use `[longitude, latitude]` centers. The public style endpoint works without a key; use a public `pk_live_` key only if your client calls the JSON APIs directly.

### React Native — `react-native-maps`

```tsx
import React from "react";
import MapView, { Marker, Polyline } from "react-native-maps";

export function RouteMap({ coordinates }: { coordinates: [number, number][] }) {
  if (!coordinates.length) return null;
  const points = coordinates.map(([lng, lat]) => ({ latitude: lat, longitude: lng }));

  return (
    <MapView
      style={{ height: 360 }}
      initialRegion={{
        latitude: points[0].latitude,
        longitude: points[0].longitude,
        latitudeDelta: 0.08,
        longitudeDelta: 0.08,
      }}
    >
      <Polyline coordinates={points} strokeColor="#0f766e" strokeWidth={4} />
      {points.map((point, index) => (
        <Marker key={index} coordinate={point} title={`Waypoint ${index + 1}`} />
      ))}
    </MapView>
  );
}
```

### React Native — MapLibre

```tsx
import React, { useEffect, useRef } from "react";
import MapLibreGL from "@maplibre/maplibre-react-native";

export function EthiopianMap({ route }: { route: [number, number][] }) {
  const camera = useRef<MapLibreGL.Camera>(null);

  useEffect(() => {
    if (route.length) {
      camera.current?.fitBounds([route[0], route[route.length - 1]], 60);
    }
  }, [route]);

  return (
    <MapLibreGL.MapView style={{ flex: 1 }} styleURL="https://<host>/api/v1/map/styles/dark.json?lang=en">
      <MapLibreGL.Camera ref={camera} />
      <MapLibreGL.LineLayer
        id="route-line"
        sourceID="route-source"
        style={{ lineColor: "#0f766e", lineWidth: 4 }}
      />
    </MapLibreGL.MapView>
  );
}
```

Replace `<host>` with the same-origin or approved public base URL. Do not add the route GeoJSON as a source in this snippet; fetch it from `POST /api/v1/map/route` and add it as a GeoJSON source in your app.

### Flutter

```dart
import 'package:flutter_map/flutter_map.dart';
import 'package:latlong2/latlong.dart';

class RouteMap extends StatelessWidget {
  final List<List<double>> coordinates; // [lng, lat]

  const RouteMap({super.key, required this.coordinates});

  @override
  Widget build(BuildContext context) {
    final points = coordinates.map((p) => LatLng(p[1], p[0])).toList();

    return FlutterMap(
      options: MapOptions(center: points.first, zoom: 12),
      children: [
        TileLayer(
          urlTemplate: 'https://<host>/api/v1/map/tiles/{style}/{z}/{x}/{y}.png',
          additionalOptions: const {'style': 'dark'},
        ),
        PolylineLayer(polylines: [
          Polyline(points: points, strokeWidth: 4, color: Color(0xFF0F766E)),
        ]),
      ],
    );
  }
}
```

### Next.js / React with MapLibre GL

```tsx
"use client";

import { useEffect, useRef } from "react";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

export function RouteMap({ coordinates }: { coordinates: [number, number][] }) {
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!container.current || !coordinates.length) return;
    const map = new maplibregl.Map({
      container: container.current,
      style: "/api/v1/map/styles/dark.json?lang=en&showMainRoads=false",
      center: coordinates[0],
      zoom: 12,
    });
    map.on("load", () => {
      map.addSource("route", {
        type: "geojson",
        data: {
          type: "Feature",
          properties: {},
          geometry: { type: "LineString", coordinates },
        },
      });
      map.addLayer({
        id: "route-line",
        type: "line",
        source: "route",
        layout: { "line-cap": "round", "line-join": "round" },
        paint: { "line-color": "#0f766e", "line-width": 4 },
      });
    });
    return () => map.remove();
  }, [coordinates]);

  return <div ref={container} style={{ height: 360 }} />;
}
```

### Vue 3 with MapLibre GL

```vue
<script setup lang="ts">
import { onMounted, onUnmounted, ref } from "vue";
import maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";

const props = defineProps<{ coordinates: [number, number][] }>();
const container = ref<HTMLDivElement | null>(null);
let map: maplibregl.Map | null = null;

onMounted(() => {
  if (!container.value || !props.coordinates.length) return;
  map = new maplibregl.Map({
    container: container.value,
    style: "/api/v1/map/styles/dark.json?lang=en&showMainRoads=false",
    center: props.coordinates[0],
    zoom: 12,
  });
  map.on("load", () => {
    map?.addSource("route", {
      type: "geojson",
      data: {
        type: "Feature",
        properties: {},
        geometry: { type: "LineString", coordinates: props.coordinates },
      },
    });
    map?.addLayer({
      id: "route-line",
      type: "line",
      source: "route",
      paint: { "line-color": "#0f766e", "line-width": 4 },
    });
  });
});

onUnmounted(() => map?.remove());
</script>

<template>
  <div ref="container" style="height: 360px" />
</template>
```

---

## 6. Integration best practices

1. **Coordinate order:** use `lat/lng` for API point objects; use `[lng,lat]` for GeoJSON, MapLibre, Leaflet, Flutter map centers, and map matching.
2. **Bbox order:** `minLatitude,minLongitude,maxLatitude,maxLongitude`. Warn users that this is a rectangle, not an admin boundary.
3. **Waypoint ordering:** render stops with explicit indices. Do not offer “optimize” unless a future backend contract proves it.
4. **Units:** distances are metres and durations seconds in structured fields. Use localized `*Text` fields for display.
5. **Evidence:** check `meta.degraded`, `state`, `estimatedCells`, `publicFallback`, `assignmentAllowed`, `assignable`, and `locationFreshness` before presenting confidence.
6. **Errors:** branch on HTTP status and actual body shape. Do not assume a single error envelope.
7. **Timeouts:** use `AbortController`/equivalent; show loading, empty, error, and success states separately.
8. **Throttling:** debounce autocomplete 200–300 ms; cache autocomplete by query+filters; cache route by the exact request; respect `Retry-After` on 429.
9. **Credentials:** browser keys must be `pk_live_`, origin-restricted, and limited to browser-safe permissions. Service/admin keys stay on the server in environment variables.
10. **Maps:** render maps only for geographic results: bbox selection, selected places, routes, matrices, and driver candidates. Do not add a map to health/admin/asset endpoints.
11. **Attribution:** keep OpenStreetMap/ODbL attribution for OSM-derived data. Google is disabled; do not add Google content or requests.
12. **Testing:** assert against actual controller output, not stale DTO interfaces or invented examples.

---

## 7. Complete agent instructions

When integrating Open Ethiopia Map into another application:

1. **Discover endpoints.** Read `src/presentation/router.ts` first. Treat controller response mappers and wired use cases as authoritative over comments, DTO interfaces, and older docs. Use this skill for the request/response contract, then verify against the router and controller if the repository version may differ.
2. **Classify access.** Decide whether the caller is browser, trusted backend, or admin. Use a public `pk_live_` key only for search, tiles, compute-only route, and compute-only matrix. Move dispatch, session, telemetry, map-match, saved-place, enrichment, ingest, and admin calls to a server.
3. **Preserve architecture.** Reuse the target app’s existing HTTP client, auth storage, error boundary, state management, and map component. Do not introduce a new API SDK unless the app already uses one.
4. **Avoid dependencies.** Fetch and MapLibre/Leaflet maps need no new API client. Use the map library already present in the app when possible.
5. **Never invent contracts.** Do not add endpoints, fields, optimization flags, fallback success values, or response shapes that are not in the router/controller. Do not claim bbox is an admin boundary or dispatch is pure nearest-distance ranking.
6. **Implement the flow completely.** Loading, empty, error, timeout, selected result, raw response, and success states are all part of the integration. Preserve supplied waypoint order and show evidence fields.
7. **Keep credentials safe.** No service/admin key in a browser bundle, URL, log, metric label, or client-side example. Use headers, not query strings, except for public assets.
8. **Test against reality.** Use the real base URL and a real key with the narrowest permissions. Exercise autocomplete with and without bbox, route with two stops, matrix state fields, and dispatch with a service key. Compare rendered fields to the actual JSON response.
9. **Do not change backend behavior.** If the requested feature is unsupported, report the gap. Do not simulate success to make a UI look complete.
10. **Update documentation with code.** If the contract changes, update this skill, `docs/API_REFERENCE.md`, and the web registry together.

### Agent verification checklist

- [ ] Every documented path exists in `src/presentation/router.ts`.
- [ ] Request fields match DTO/controller validation.
- [ ] Response fields match controller mappers, not stale interfaces.
- [ ] Public/service/admin access is explicit.
- [ ] Bbox order and `[lng,lat]` map order are correct.
- [ ] Route stops are ordered and no optimization is claimed.
- [ ] Dispatch eligibility/evidence fields are respected.
- [ ] No service/admin secret is browser-visible.
- [ ] Loading, empty, error, timeout, and success states are implemented.
- [ ] Tests or smoke requests use real API responses.

---

## 8. References in this repository

- `src/presentation/router.ts` — authoritative route list.
- `src/presentation/dto/*.ts` — request validation and some response interfaces.
- `src/presentation/controllers/*.ts` — authoritative response mappers.
- `docs/API_REFERENCE.md` — full REST reference.
- `docs/REDIS_FOR_AI_AGENTS.md` — cache, stream, telemetry, and Redis degradation rules.
- `web/src/lib/developer-content.ts` — web docs/playground endpoint registry.
- `web/src/app/docs/page.tsx`, `web/src/app/playground/playground-client.tsx` — copyable web surfaces.
