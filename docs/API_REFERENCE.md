# 🇪🇹 Open Ethiopia Map & Spatial Engine — API Reference Manual
> **Version**: 1.0.0 • **Protocol**: HTTP/1.1 REST • **Encoding**: UTF-8 • **Format**: JSON / Protobuf (Vector Tiles)  
> **Service Ports**: `8084` (Node.js API) • `7860` (Standalone Container Port)
> **Routing Profiles**: `driving` (`car`), `bajaj` (`tuktuk`), `motorcycle` (`moto`) on the motorized graph; `cycling` (`bike`) and `walking` (`foot`) require a profile-capable provider such as GraphHopper.

---

## 📑 Table of Contents

1. [Quickstart (30 Seconds)](#1-quickstart-30-seconds)
2. [Authentication & Authorization](#2-authentication--authorization)
3. [API Endpoints Reference](#3-api-endpoints-reference)
   - [3.1 Point-to-Point Routing & Amharic Maneuvers](#31-point-to-point-routing--turn-by-turn-navigation)
   - [3.2 $N \times M$ Distance & Duration Matrix](#32-n--m-distance--duration-matrix)
   - [3.3 Production Dispatch Engine (Two-Stage Driver Filter)](#33-production-dispatch-engine)
   - [3.4 Snap-to-Roads / GPS Map-Matching](#34-snap-to-roads--gps-map-matching)
   - [3.5 Dynamic Fleet Telemetry Ingestion](#35-dynamic-fleet-telemetry-ingestion)
   - [3.6 Canonical Route Sessions (Audited Deliveries)](#36-canonical-route-sessions)
   - [3.7 Self-Hosted Vector Tiles & MapLibre Styles](#37-self-hosted-vector-tiles--maplibre-styles)
   - [3.8 Places Autocomplete, Reverse Geocoding & Nearby](#38-places-autocomplete-reverse-geocoding--nearby)
   - [3.9 Admin & API Key Management](#39-admin--api-key-management)
   - [3.10 Health & Metrics](#310-health--metrics)
4. [Status Codes & Error Dictionary](#4-status-codes--error-dictionary)
5. [Client SDK Snippets (cURL, TypeScript, Flutter, React Native)](#5-client-sdk-snippets)
6. [Interactive API Playground & Developer Portal](#6-interactive-api-playground--developer-portal)
7. [Redis Guide for AI Agents](#7-redis-guide-for-ai-agents)

---

## 1. Quickstart (30 Seconds)

### Base URLs
* **Local Development**: `http://localhost:8084`
* **Docker Container Default**: `http://localhost:7860`
* **Deployment-Specific Base URL**: supplied by the operator; this repository does not ship a production host.

### Test Route Calculation with a Service Key
```bash
curl -X POST "http://localhost:8084/api/v1/map/route" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $MAP_SERVICE_KEY" \
  -d '{
    "origin": { "latitude": 9.0108, "longitude": 38.7615 },
    "destination": { "latitude": 8.9806, "longitude": 38.7578 },
    "profile": "car",
    "lang": "am",
    "steps": true
  }'
```

---

## 2. Authentication & Authorization

Every API request except `/`, `/health`, `/health/live`, `/health/ready`, `/metrics`, `/docs`, `/playground`, `/portal`, admin login, and public tile/style/font/sprite assets requires a valid API key.

### Supplying the Key
Protected endpoints accept only:
1. **Header (Recommended)**: `X-API-Key: $MAP_SERVICE_KEY`
2. **Bearer Authorization**: `Authorization: Bearer $MAP_SERVICE_KEY`
3. **Public rendering assets only**: `?key=$MAP_PUBLIC_KEY` on `/api/v1/map/tiles/*`, `/api/v1/map/styles/*`, `/api/v1/map/fonts/*`, and `/api/v1/map/sprites/*`. These assets also work without a key because MapLibre cannot set headers.

Query-string keys are rejected on all other endpoints. Browser-safe public keys (`pk_live_...`) are restricted to `search:read`, `tiles:read`, `route:read`, `route:write`, and `matrix:read`. The two write/compute permissions permit only non-persisting route and matrix calculations for the developer playground; they do not allow sessions, saved places, dispatch, telemetry, matching, ingest, POI mutation, scraper runs, or admin APIs. Public keys can read `GET /api/v1/map/scrapers` and `GET /api/v1/map/scrapers/status` because those are `search:read` lookups. Public keys must have an explicit allowed-origin list. Admin creation rejects any public key with a permission outside that set. `/api/v1/admin/*` requires an admin session token; API keys do not unlock it. `X-User-Id` is ignored on public keys; only `service` and `admin` keys may assert an end-user identity.

### Permissions
Access is granted by explicit permission, not by role name alone.

| Permission | Example endpoints |
|---|---|
| `tiles:read` | `/tiles/*`, `/styles/*`, `/fonts/*`, `/sprites/*` |
| `search:read` | `/autocomplete`, `/nearby`, `/reverse-geocode`, `/places/:id`, `/places/:id/hierarchy`, `/scrapers` (list) |
| `route:write` | `POST /route` (compute-only; browser-safe public keys may use it) |
| `matrix:read` | `POST /matrix` (compute-only; browser-safe public keys may use it) |
| `dispatch:write` | `POST /dispatch/nearby` |
| `session:read`, `session:write` | `/routes/*` |
| `saved-places:read`, `saved-places:write` | `/saved-places`, `/location-enrichment` |
| `telemetry:write`, `map:match` | `/traffic/telemetry`, `/match` |
| `poi:write` | POI ingest and scraper run (an admin/service key with this permission or an admin session satisfies the additional guard) |
| `admin:keys` | `/api/v1/admin/api-keys` |

The effective per-key request limit is `min(apiKey.rateLimit, routeClassCap)`: route 60/min, matrix 120/min, dispatch 120/min, sessions 300/min, assets 1200/min with a key (or 60/min keyless), and default 600/min. The route-class value is a cap, not a promise that every key receives that rate.

Keys are created in the Developer Portal, stored as salted hashes in PostgreSQL, and returned only once. Previously exposed keys are revoked and must not be reused.

---

## 3. API Endpoints Reference

### 3.1 Point-to-Point Routing & Turn-by-Turn Navigation

Calculates a route using a provider that actually supports the requested profile. The local OSRM graph is built from `ethiopia-unified.lua`, a motorized-only profile; it serves `driving`, `bajaj`, and `motorcycle`. `cycling` and `walking` are routed only through a profile-capable provider such as GraphHopper (`bike`/`foot`). If no capable provider is available, the API returns an explicit `PROFILE_NOT_SUPPORTED` or `ROUTING_UNAVAILABLE` error; it never returns driving geometry for a pedestrian or bicycle request.

Motorized routes automatically apply:
* **Road Surface Penalties**: Realistic speeds for cobblestone (*chigign*), gravel, and dirt.
* **Elevation Grade**: Slowdown factors on steep hills (e.g. Gondar Arada/Goha).
* **Congestion Multipliers**: Peak rush hour dampening for Gotera, Meskel Sq, and Megenagna.

Cycling and walking keep the provider-supplied duration for the actual bicycle/pedestrian profile. Static driving rush-hour multipliers are not applied to them; only fresh, profile-specific observed telemetry may adjust their ETA.

* **Endpoint**: `POST /api/v1/map/route`
* **Access**: `service`, `admin`, or an origin-restricted browser-safe `public` key
* **Rate class**: `route` (60 requests/minute per key)

#### Request Headers:
```http
Content-Type: application/json
X-API-Key: $MAP_PUBLIC_KEY
```

#### Request Body Schema:
```json
{
  "origin": { "lat": 9.0108, "lng": 38.7615 },
  "destination": { "lat": 8.9806, "lng": 38.7578 },
  "stops": [
    { "lat": 9.0040, "lng": 38.7550 },
    { "lat": 8.9910, "lng": 38.7620 }
  ],
  "profile": "bajaj",
  "lang": "am",
  "steps": true,
  "alternatives": 1
}
```
* `origin`, `destination`, and each entry in `stops` accept `{ latitude, longitude }` or `{ lat, lng }`. `stops` is optional and ordered; it enables multi-point routes. The endpoint preserves supplied order and does not optimize it. The total point count is bounded by `OSRM_MAX_ROUTE_POINTS` (default 25, so at most 23 stops).
* `profile`: `"driving"` (default), `"bajaj"`, `"motorcycle"`, `"cycling"`, or `"walking"`. Aliases `car`, `automobile`, `auto`, `tuktuk`, `tuk_tuk`, `bike`, `bicycle`, `foot`, `pedestrian`, `moto`, and `motorbike` are normalized to those canonical values. `cycling` and `walking` require a configured profile-capable provider such as GraphHopper.
* `lang`: `"en"` | `"am"` (default: `"en"`). Resolution prefers query `?lang=am`, then `X-Lang` / `Accept-Language`; the JSON body field is also accepted. When Amharic is resolved, step instructions and display text are localized.
* `steps`: optional boolean; pass `true` to include step objects when the provider supplies them.
* `alternatives`: optional integer `0`–`3`.

#### Success Response (`200 OK`):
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
          "coordinates": [
            [38.7615, 9.0108],
            [38.7550, 9.0040]
          ]
        },
        "waypoints": [
          { "index": 0, "lat": 9.0108, "lng": 38.7615, "snapDistance": 2.4 },
          { "index": 1, "lat": 9.0040, "lng": 38.7550, "snapDistance": 1.8 }
        ],
        "steps": [
          {
            "instruction": "Continue on Debre Zeit Road",
            "distance": { "value": 1200, "unit": "m" },
            "duration": { "value": 180, "unit": "s" },
            "distanceText": "1.2 km",
            "durationText": "3 min",
            "type": "turn",
            "modifier": "straight"
          }
        ],
        "provider": "osrm"
      }
    ]
  },
  "meta": {
    "cached": false,
    "processingTime": 86
  }
}
```
`geometry.coordinates` are `[longitude, latitude]`. Structured distances are metres and durations are seconds. There is no top-level scalar `distance`/`duration`, no `instructions` array, no `legs` array, no `optimize` field, and no encoded-polyline response.

---

### 3.2 $N \times M$ Distance & Duration Matrix

Computes travel times and driving distances between multiple origin points and multiple destination points in a single $< 15\text{ ms}$ call. Crucial for matching available couriers/drivers to customer orders.

* **Endpoint**: `POST /api/v1/map/matrix`
* **Access**: `service`, `admin`, or an origin-restricted browser-safe `public` key
* **Rate class**: `matrix` (120 requests/minute per key)

#### Request Body Schema:
```json
{
  "origins": [
    { "latitude": 9.0120, "longitude": 38.7600 },
    { "latitude": 9.0150, "longitude": 38.7700 },
    { "latitude": 9.0200, "longitude": 38.7800 }
  ],
  "destinations": [
    { "latitude": 9.0108, "longitude": 38.7615 }
  ],
  "profile": "car",
  "annotations": ["duration", "distance"]
}
```

#### Matrix Response (`200 OK`):
```json
{
  "success": true,
  "lang": "en",
  "state": "real",
  "durations": [[185], [340], [520]],
  "distances": [[1250], [2400], [3900]],
  "durationsFormatted": [["3 min"], ["6 min"], ["9 min"]],
  "distancesFormatted": [["1.3 km"], ["2.4 km"], ["3.9 km"]],
  "estimatedCells": [[false], [false], [false]],
  "unavailableCells": [[false], [false], [false]],
  "publicFallback": false,
  "profile": "car",
  "provider": "osrm",
  "sources": [
    { "latitude": 9.0120, "longitude": 38.7600 },
    { "latitude": 9.0150, "longitude": 38.7700 },
    { "latitude": 9.0200, "longitude": 38.7800 }
  ],
  "destinations": [
    { "latitude": 9.0108, "longitude": 38.7615 }
  ]
}
```
*Note: `durations` are in seconds and `distances` are in metres; the `*Formatted` grids are display strings. `state` is `real`, `estimated`, `partial`, or `unavailable`; `success` is false for `partial` and `unavailable`. Profile-adjusted durations, calibrated fallback, and the optional public OSRM graph are reported as `estimated`. `reason` is additive when the service can explain a non-real state. Requests above the configured cell cap (`MAP_MATRIX_MAX_CELLS`, default 1000) return 400.*

---

### 3.3 Production Dispatch Engine

High-performance two-stage dispatch filter. It accepts an explicit driver list or discovers drivers from the shared Redis GEO index, validates and deduplicates candidates, caps/chunks large lists, and ranks candidates by **true road-network ETA**.

* **Endpoint**: `POST /api/v1/map/dispatch/nearby`
* **Access**: `service` only

#### Candidate source modes

| `mode` | Behavior |
|---|---|
| `auto` *(default)* | Use `candidates` if present, otherwise query Redis |
| `explicit` | Use only the submitted `candidates` |
| `redis` | Ignore `candidates` and query the shared Redis GEO index |
| `hybrid` | Merge submitted candidates with Redis candidates, deduplicated by `driverId` |

The default is backward-compatible with Pack-Man’s existing explicit-candidate flow.

#### Request Body Schema (Stateless Candidate Ranking):
```json
{
  "pickup": {
    "latitude": 9.0108,
    "longitude": 38.7615
  },
  "vehicleType": "bajaj",
  "mode": "explicit",
  "traceId": "del_109283_dispatch_1",
  "ranking": {
    "maxCandidates": 30,
    "chunkSize": 15,
    "maxLocationAgeSeconds": 300,
    "ttlSeconds": 30
  },
  "deliveryId": "del_109283",
  "radiusKm": 5.0,
  "limit": 10,
  "candidates": [
    {
      "driverId": "drv_01",
      "latitude": 9.0130,
      "longitude": 38.7615,
      "vehicleType": "BAJAJ",
      "lastSeenAt": "2026-11-26T10:22:31.000Z",
      "metadata": {
        "vehiclePlate": "AA-1234",
        "rating": 4.8
      }
    },
    {
      "driverId": "drv_02",
      "latitude": 9.0180,
      "longitude": 38.7615,
      "vehicleType": "BAJAJ"
    }
  ]
}
```

`mode`, `traceId`, `ranking`, `lastSeenAt`, and `metadata` are optional. Existing callers can omit them.

The authenticated tenant is taken from the API key context, never from the request body. It scopes Redis candidate keys, matrix cache keys, and observed-traffic telemetry lookups. A request without authenticated tenant context is rejected with `400 VALIDATION_ERROR` instead of falling back to `default`.

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "state": "real",
  "partial": false,
  "assignmentAllowed": true,
  "pickup": { "latitude": 9.0108, "longitude": 38.7615 },
  "requestedVehicleType": "bajaj",
  "mode": "explicit",
  "count": 2,
  "rankingSource": "osrm",
  "confidence": "high",
  "fallbackUsed": false,
  "traceId": "del_109283_dispatch_1",
  "cacheHitCount": 0,
  "candidates": [
    {
      "driverId": "drv_01",
      "vehicleType": "BAJAJ",
      "source": "explicit",
      "coordinates": { "latitude": 9.0130, "longitude": 38.7615 },
      "straightDistanceMeters": 245,
      "roadDistanceMeters": 320,
      "roadDurationSeconds": 58,
      "etaMinutes": 1.0,
      "rankingScore": 1,
      "estimated": false,
      "locationFreshness": "fresh",
      "assignable": true,
      "locationAgeSeconds": 4,
      "metadata": {
        "vehiclePlate": "AA-1234",
        "rating": 4.8
      }
    },
    {
      "driverId": "drv_02",
      "vehicleType": "BAJAJ",
      "source": "explicit",
      "coordinates": { "latitude": 9.0180, "longitude": 38.7615 },
      "straightDistanceMeters": 801,
      "roadDistanceMeters": 1080,
      "roadDurationSeconds": 194,
      "etaMinutes": 3.2,
      "rankingScore": 0.299,
      "estimated": false,
      "locationFreshness": "unknown",
      "assignable": false
    }
  ]
}
```

`state` is `real`, `estimated`, `partial`, or `unavailable`. `success` is false for `partial` and `unavailable`. `assignmentAllowed` is true only for complete, high-confidence, fresh real OSRM results; callers must not assign when it is false. `rankingSource` is one of `none`, `osrm`, `cache`, `calibrated`, or `euclidean`. `confidence` is `high`, `medium`, or `low`. Candidates carry `estimated`, `locationFreshness`, and `assignable`; an unknown GPS age or any fallback ETA makes the candidate non-assignable. Invalid, stale, duplicate, unsupported-vehicle, mismatched-vehicle, and over-cap candidates are returned in `rejectedCandidates` with a reason code. Unsupported request/candidate vehicle types return 400; `vehicleType` accepts `any`, `car`, `bajaj`, `bike`, and `truck` plus documented aliases.

---

### 3.4 Snap-to-Roads / GPS Map-Matching

Snaps noisy, raw GPS breadcrumb coordinates (recorded every 3–5 seconds from mobile apps) onto the true OpenStreetMap road centerline and calculates smoothed bearings.

* **Endpoint**: `POST /api/v1/map/match`
* **Access**: `service` or `admin` (`map:match`); browser-safe public keys cannot call this endpoint

#### Request Body Schema:
```json
{
  "coordinates": [
    [38.7615, 9.0108],
    [38.7620, 9.0112],
    [38.7625, 9.0118]
  ],
  "timestamps": [1711200000, 1711200005, 1711200010],
  "profile": "car"
}
```
Coordinates use `[longitude, latitude]` order. `timestamps` are optional integer seconds and must match the coordinate count.

#### Response (`200 OK`):
```json
{
  "success": true,
  "data": {
    "success": true,
    "status": "matched",
    "confidence": 0.94,
    "matchedCoordinates": [
      [38.761498, 9.010812],
      [38.762002, 9.011195],
      [38.762491, 9.011789]
    ],
    "inputCoordinates": [
      [38.7615, 9.0108],
      [38.7620, 9.0112],
      [38.7625, 9.0118]
    ],
    "distanceMeters": 320,
    "durationSeconds": 74,
    "matchCount": 1,
    "profile": "driving",
    "profileAdjusted": false
  }
}
```

`status` is `matched`, `partial`, `unmatched`, or `unavailable`; top-level `success` is false for `unmatched` and `unavailable`. Failure responses keep HTTP 200 for compatibility but return `matchedCoordinates: []`, `matchCount: 0`, `confidence: 0`, and a `reason` such as `OSRM_MATCH_UNAVAILABLE`, `OSRM_NoMatch`, or `PROFILE_NOT_SUPPORTED`. Original GPS points are returned only as `inputCoordinates`, never presented as matched geometry. `profile` accepts routing profiles and the canonical vehicle classes; `bajaj`, `truck`, `any`, and `motorcycle` map to OSRM driving with `profileAdjusted: true`. Cycling/walking (including `bike`/`foot` aliases) are explicitly unavailable because the bundled OSRM graph is motorized-only; no request is sent to `/match/v1/cycling` or `/match/v1/walking` under that graph.

---

### 3.5 Dynamic Fleet Telemetry Ingestion

Allows active drivers to stream batches of speed and heading pings. Samples are atomically aggregated in Redis by authenticated tenant, profile, spatial cell, and fixed time bucket. Each aggregate stores observation count, speed sum/min/max, first/last observed times, and a retention TTL. Fresh, sufficiently sampled cells are used to adjust route and matrix ETAs; otherwise the static rush-hour model remains the fallback.

* **Endpoint**: `POST /api/v1/map/traffic/telemetry`
* **Access**: `service` only
* **Limits**: 1–100 pings per request; stale and future timestamps are rejected.

#### Request Body:
```json
{
  "driverId": "drv_eth_882",
  "profile": "car",
  "pings": [
    {
      "lat": 9.0108,
      "lng": 38.7615,
      "speedKmh": 18.5,
      "bearing": 85,
      "timestamp": 1764163200000
    },
    {
      "lat": 9.0109,
      "lng": 38.7616,
      "speedKmh": 12.0,
      "timestamp": 1764163205000
    }
  ]
}
```

`timestamp` is optional Unix milliseconds; when omitted the server receipt time is used. `profile` accepts the canonical routing/vehicle profiles and aliases; they are normalized to the canonical routing profile before cells are written or read. Cell retention is at least the bucket width plus the configured freshness and future-skew windows.

#### Success Response (`200 OK`):
```json
{
  "success": true,
  "data": {
    "success": true,
    "driverId": "drv_eth_882",
    "processedPings": 2,
    "averageSpeedKmh": 15.3,
    "congestedSegmentsRecorded": 1
  }
}
```

Invalid payloads return `400`. Stale/future timestamps return `400` with code `STALE_TELEMETRY` or `FUTURE_TELEMETRY`; Redis unavailability returns `503` with code `TELEMETRY_UNAVAILABLE` rather than reporting a false success.

---

### 3.6 Canonical Route Sessions

Creates an immutable, versioned audit trail for a delivery ride from pickup to dropoff. Ensures the customer, courier, and backend share the exact same canonical path.

* `POST /api/v1/map/routes/create` — Create session for a delivery.
* `GET /api/v1/map/routes/session/:id` — Retrieve session details.
* `GET /api/v1/map/routes/delivery/:deliveryId` — Retrieve active session by delivery ID through the write-through session cache (24h fixed TTL).
* `POST /api/v1/map/routes/session/:id/check-deviation` — Check if driver is $> 100\text{m}$ off-route.
* `POST /api/v1/map/routes/session/:id/replan` — Create immutable `RouteRevision v2`.
* `POST /api/v1/map/routes/session/:id/close` — Mark delivery `"completed"` or `"cancelled"`.
* `GET /api/v1/map/routes/session/:id/history` — Audit trail of all route revisions. Each returned revision includes additive `previousRevisionId` (`null` for v1), allowing the immutable chain to be verified over HTTP. Accepts bounded `limit` (1–100, default 20) and `offset` (0–10000) and returns `meta: { total, limit, offset }`.

#### Example: Check Deviation
```bash
curl -X POST "http://localhost:8084/api/v1/map/routes/session/sess_99812/check-deviation" \
  -H "Content-Type: application/json" \
  -H "X-API-Key: $MAP_SERVICE_KEY" \
  -d '{
    "latitude": 9.0145,
    "longitude": 38.7690
  }'
```
**Response:**
```json
{
  "success": true,
  "data": {
    "status": "off_route",
    "deviationMeters": 143,
    "thresholdMeters": 100,
    "message": "Driver is off route by 143m"
  }
}
```

The body accepts `latitude`/`longitude` or `lat`/`lng`, plus optional `thresholdMeters` (default 100, non-negative). `data` may include an additive `reason`. Invalid coordinates return `400` with `{ "success": false, "message": "valid finite latitude and longitude (or lat and lng) required" }`; an invalid threshold returns `400` with `{ "success": false, "message": "thresholdMeters must be non-negative" }`. `status` is `on_route`, `off_route`, `no_session`, or `unavailable`; `success` is true only for `on_route` and `off_route`. A closed/missing session returns `no_session`; inactive geometry with fewer than two usable points returns `unavailable`.

---

### 3.7 Self-Hosted Vector Tiles & MapLibre Styles

Vector tiles are extracted from `ethiopia.pmtiles` on-the-fly using HTTP range reading.

* **Vector Tile URL**: `GET /api/v1/map/tiles/vector/{z}/{x}/{y}.pbf?key=<PUBLIC_KEY>`
* **MapLibre Style JSON**: `GET /api/v1/map/styles/{style}.json?key=<PUBLIC_KEY>`

The query key is optional for these public rendering assets. Protected endpoints use headers only.

* **Raster Tile URL**: `GET /api/v1/map/tiles/{style}/{z}/{x}/{y}.png?key=<PUBLIC_KEY>`
  * Styles are restricted to `dark`, `light`, `voyager`, `street`, `osm`, `standard`, `satellite`, and `topo`; unknown styles return `400`.
  * Use `satellite` on this raster route for imagery. `/api/v1/map/styles/satellite.json` produces light vector cartography, not satellite imagery.
  * The satellite upstream provides real imagery through zoom `19`; higher zooms may be an upstream placeholder, and the route rejects `21+` as out of range.
  * Zoom is `0–20`, and `x`/`y` must be within `0..2^z-1`; invalid coordinates return `400`.
  * Operator-managed `data/tiles` files are served first and are never evicted.
  * Upstream responses must be valid PNG/JPEG bytes within `MAP_TILE_CACHE_MAX_OBJECT_BYTES`; invalid payloads return `502` and are never cached. An upstream timeout returns `504`.
  * Additive header `X-Tile-Cache-Status` is `hit`, `miss`, or `unavailable`. `X-Tile-Source` remains `self-hosted-disk-cache` or `write-through-cache`.
  * The write-through cache is bounded by `MAP_TILE_CACHE_MAX_FILES`, `MAP_TILE_CACHE_MAX_BYTES`, and `MAP_TILE_CACHE_TTL_SECONDS`, with expired/least-recently-accessed eviction.

---

### 3.8 Places Autocomplete, Reverse Geocoding & Nearby

All three endpoints require `search:read` and accept the key in `X-API-Key` or `Authorization: Bearer`, never in the query string.

* **Autocomplete Search**:
  ```http
  GET /api/v1/map/autocomplete?q=Bole+Medhanialem&limit=5
  X-API-Key: $MAP_PUBLIC_KEY
  ```
  Optional `lat`/`lng` bias results and return distance metadata. Optional `bbox` restricts results to an inclusive rectangle in `minLatitude,minLongitude,maxLatitude,maxLongitude` order, for example `GET /api/v1/map/autocomplete?q=Bole&bbox=12.2,37.2,13.1,38.2` for the Gondar area. The filter applies to all search sources, is included in the cache key, and is reported as `meta.filters.bbox`; it is a coordinate rectangle, not an administrative boundary.
* **Reverse Geocode (Lat/Lng $\rightarrow$ Street Address)**:
  ```http
  GET /api/v1/map/reverse-geocode?lat=9.0108&lng=38.7615
  X-API-Key: $MAP_PUBLIC_KEY
  ```
* **Nearby POI Search**:
  ```http
  GET /api/v1/map/nearby?lat=9.0108&lng=38.7615&radius=1000&category=fuel
  X-API-Key: $MAP_PUBLIC_KEY
  ```

Autocomplete `meta` includes `degraded` and `degradedSources`. `degraded` is true when one or more search sources failed; `degradedSources` contains only fixed source labels (never tenant, key, or request identifiers). Existing `sources`, `cached`, `total`, and `processingTime` fields are unchanged.

Reverse geocoding returns optional `adminLevels` and `hierarchy` evidence metadata. `hierarchy.status` is `verified`, `none`, `missing_link`, or `unavailable`; only `verified` means a source-attributed admin record was read. Missing address fields stay missing: verified levels are never promoted into `address.city`/`region`, and a failed hierarchy lookup never produces guessed levels.

Read-only gazetteer lookups by place ID also require `search:read` and an authenticated tenant context. They do not call external providers and do not mutate search/selection counters:

* `GET /api/v1/map/places/:id` — bounded place detail projection with optional verified `adminLevels` and matching `meta`. Returns `404 NOT_FOUND` for an unknown ID and `400 VALIDATION_ERROR` for a malformed ID.
* `GET /api/v1/map/places/:id/hierarchy?radius=50` — verified point-to-record admin evidence read through the place's exact `locationId` bridge. The radius is clamped by configuration and `meta` explicitly states that no polygon containment is claimed. A place without a location link returns `meta.status: "missing_link"`; a failed evidence lookup returns `meta.status: "unavailable"` with no levels. Missing tenant context returns `401 UNAUTHORIZED`; no tenant selector is accepted from query or body.

`GET /api/v1/map/saved-places` accepts the same bounded `limit`/`offset` contract and returns `meta: { total, limit, offset }`. `Place` records are global gazetteer rows without a tenant column; these lookups require tenant authentication but do not invent row-level tenant scoping.

---

### 3.9 Admin & API Key Management

* **Embedded Web Portal**: `http://localhost:8084/portal`
* **Admin Login**: `POST /api/v1/admin/auth/login` using `MAP_ADMIN_EMAIL` and the password represented by `MAP_ADMIN_PASSWORD_HASH` / `MAP_ADMIN_PASSWORD_SALT`
* **List Keys**: `GET /api/v1/admin/api-keys` (Bearer token)
* **Create Key**: `POST /api/v1/admin/api-keys`
* **Update Key**: `PUT /api/v1/admin/api-keys/:id` — accepts any subset of `name`, `rateLimit`, `allowedOrigins`, `permissions`, and `isActive`; public keys cannot be given permissions outside the browser-safe set
* **Rotate Key**: `POST /api/v1/admin/api-keys/:id/rotate`
* **Revoke Key**: `DELETE /api/v1/admin/api-keys/:id`

Read-only dry-run gazetteer artifact projections require an admin session; map API keys cannot reach them and no filesystem path is accepted or returned:

* `GET /api/v1/admin/gazetteer/imports/:datasetId/:version` — bounded import summary from the existing `import-logs` artifact. Dataset ID and version are logical identifiers only; traversal-like values return `400`.
* `GET /api/v1/admin/gazetteer/reconciliation/review?inputName=<basename>&decision=review&limit=20&offset=0` — bounded dry-run review items from the existing reconciliation report. `decision` accepts `linked`, `review` (default), or `separate`. `status` remains `dry_run`; no link, alias, merge, delete, apply, import, backup, or restore action exists on these routes.

Both projections omit report/source paths, source-internal keys, raw notes, and reversal/apply metadata. Missing artifacts return `404 NOT_FOUND`; invalid or oversized artifacts fail closed with `503 REPORT_UNAVAILABLE`.

---

### 3.10 Health & Metrics

* `GET /health` (also `GET /api/v1/map/health`) is a basic process summary (`status`, `version`, `uptime`) with `status: "ok"` and HTTP 200. It performs no dependency probes; use `/health/live` for liveness and `/health/ready` for dependency truth.
* `GET /health/live` is process-only and performs no dependency I/O. It returns HTTP 200 with `status: "live"` while the Node process can serve requests.
* `GET /health/ready` probes PostgreSQL (`SELECT 1`) and Redis (`PING`) and checks the event bridge and route providers. It returns HTTP 200 with `status: "ready"` or `"degraded"`, and HTTP 503 with `status: "not_ready"` only when PostgreSQL is unavailable. Missing Redis, event bridge, or route providers remain truthfully reported as `unhealthy`/`degraded` in `checks` but do not mark the HTTP service not ready. Redis reconnect attempts are intentionally bounded by `MAP_REDIS_MAX_RECONNECT_ATTEMPTS`; an outage longer than that budget can leave Redis and the event bridge unhealthy until the process restarts or the budget is raised. It is a public exact path; query parameters never change authorization.
* Every response includes `x-correlation-id`. Structured logs include correlation ID, tenant, and a hashed key identifier; these values are never metric labels.
* `GET /metrics` returns a read-only Prometheus-style text exposition (`text/plain; version=0.0.4`) with no API key. It includes HTTP request counts/latency, route cache/overlay outcomes, provider attempts/failures, telemetry fan-out and ingest latency, matrix/dispatch outcomes, cache operation outcomes, and delivery-event processing/lag counters.
* Metric labels are bounded and low cardinality. Tenant IDs, API key IDs, delivery/session IDs, cache keys, telemetry cell keys, and raw request paths are never emitted as labels; they remain available only in structured logs where appropriate.
* For AI agents and operators, `docs/REDIS_FOR_AI_AGENTS.md` is the canonical explanation of cache prefixes/TTLs, graceful degradation, connection states, delivery lifecycle streams/DLQ, stable event IDs, telemetry aggregation, and the metrics to watch.
* The API starts only after checked-in Prisma migrations are applied successfully. Startup uses `prisma migrate deploy`, never `prisma db push`; a migration failure exits the process before the HTTP listener is created. Use `npm run db:migrate:status` to inspect applied migrations. Legacy databases without migration history require the one-time `npm run db:migrate:baseline` recovery procedure documented in `README.md`.
* Production startup fails closed when `GRAPHHOPPER_API_KEY` is empty because the default fallback provider is GraphHopper. Set `GRAPHHOPPER_API_KEY` (and optionally `GRAPHHOPPER_BASE_URL`) or explicitly change both `MAP_ROUTE_PROVIDER` and `MAP_ROUTE_PROVIDER_FALLBACK` to a configured provider before running Compose. `MAP_REQUIRE_API_KEY` is validated as `true` in production; API-key middleware is mounted unconditionally on protected map routes in all environments.

---

## 4. Status Codes & Error Dictionary

There is no single universal error envelope. Many wired handlers use the shared `errorResponse` shape; others return simpler bodies such as `{ "error": "...", "details": [...] }` or `{ "error": "...", "message": "..." }`. Branch on HTTP status and inspect the actual body.

Canonical shared shape:
```json
{
  "success": false,
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Invalid request",
    "details": []
  }
}
```

| HTTP Status | Reason | How to Resolve |
|---|---|---|
| `400 Bad Request` | Missing or invalid coordinates, unsupported profile | Check request JSON against Zod schema |
| `401 Unauthorized` | Missing, deactivated, or invalid API key | Pass valid `X-API-Key` or `Authorization: Bearer` |
| `403 Forbidden` | Key lacks the endpoint permission, or a public key was used outside the browser-safe allowlist | Use the embedded `pk_live_` key for search/tiles/route/matrix and public scraper-list/status reads; use a server-side `service` key for sessions, saved places, dispatch, match, telemetry, ingest, POI mutation, or scraper runs; admin pages require an admin session |
| `404 Not Found` | Route session or location ID not found in database | Verify ID or query `/api/v1/map/routes/delivery/:id` |
| `429 Too Many Requests`| Exceeded the effective limit `min(apiKey.rateLimit, routeClassCap)`: route 60/min, matrix 120/min, dispatch 120/min, sessions 300/min, assets 1200/min with key or 60/min keyless, default 600/min | Implement client backoff or increase the key's limit in the portal |
| `500 Server Error` | Internal exception | Check structured logs with the returned correlation ID |
| `503 Service Unavailable` | Provider exhaustion, telemetry unavailability, or failed dependency | Verify provider/Redis/PostgreSQL state and `/health/ready` |

---

## 5. Client SDK Snippets

### Flutter SDK (Ride-Hailing & Driver App)
```dart
import 'dart:convert';
import 'package:http/http.dart' as http;

Future<Map<String, dynamic>> calculateRoute({
  required double originLat,
  required double originLng,
  required double destLat,
  required double destLng,
  String profile = 'car',
  String lang = 'am',
}) async {
  final url = Uri.parse('http://localhost:8084/api/v1/map/route');
  final response = await http.post(
    url,
    headers: {
      'Content-Type': 'application/json',
      'X-API-Key': const String.fromEnvironment('MAP_SERVICE_KEY'),
    },
    body: jsonEncode({
      'origin': {'latitude': originLat, 'longitude': originLng},
      'destination': {'latitude': destLat, 'longitude': destLng},
      'profile': profile,
      'lang': lang,
      'steps': true,
    }),
  );

  return jsonDecode(response.body);
}
```

### TypeScript / Node.js SDK (Pack-Man Backend)
```typescript
export async function getRoadEta(
  pickupLat: number,
  pickupLng: number,
  driverLat: number,
  driverLng: number,
  vehicleType: "bajaj" | "car" = "bajaj"
): Promise<{ etaMinutes: number; roadMeters: number; estimated: boolean }> {
  const res = await fetch("http://localhost:8084/api/v1/map/matrix", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-Key": process.env.MAP_SERVICE_KEY || "",
    },
    body: JSON.stringify({
      origins: [{ latitude: driverLat, longitude: driverLng }],
      destinations: [{ latitude: pickupLat, longitude: pickupLng }],
      profile: vehicleType,
    }),
  });

  const data = await res.json();
  if (!res.ok || data.state === "unavailable" || data.state === "partial") {
    throw new Error(data.reason ?? data.message ?? "Matrix unavailable");
  }

  const durationSec = data.durations[0][0];
  const distanceMeters = data.distances[0][0];
  if (!Number.isFinite(durationSec) || !Number.isFinite(distanceMeters)) {
    throw new Error("Matrix cell is unavailable");
  }

  return {
    etaMinutes: Math.round((durationSec / 60) * 10) / 10,
    roadMeters: distanceMeters,
    estimated: Boolean(data.estimatedCells[0][0] ?? data.publicFallback),
  };
}
```

---

## 6. Interactive API Playground & Developer Portal

Developers can test endpoints without writing code:

* **Developer documentation**: `http://localhost:7860/docs` — complete endpoint catalogue with auth, rate class, parameters, response examples, deep links, a Redis-for-AI-agents guide, a copyable agent skill, and a language selector for integration examples.
* **Web playground**: `http://localhost:7860/playground` — registry-driven request builder with an embedded origin-restricted `pk_live_` public key. Search, tiles, route (including `stops`), and matrix requests work immediately. Service/admin-only endpoints display the required permission and a sample server-side request.
* **Copyable agent skill**: [`docs/skill.md`](./skill.md) is canonical. `/docs#agent-skill` copies the same text, `/docs#integration-examples` selects a language example, and `/agent-skill.md` serves the raw download.
* **Key management portal**: `http://localhost:7860/portal` — admin login and API key lifecycle.
* **Microservice defaults**: the Node service also listens on `8084`; standalone Compose exposes `7860` and maps `3000` to the same service.
* **Embedded browser key**: the local developer key is `pk_live_a7f165ef3edea72e95b960b16cbe9bf494c009e75791b4b5`, origin-scoped to `http://localhost:7860`, `http://127.0.0.1:7860`, `http://localhost:3000`, and `http://127.0.0.1:3000`. It carries only `search:read`, `tiles:read`, `route:read`, `route:write`, and `matrix:read` (the last two are compute-only, non-persisting endpoints). Never embed service/admin keys in browser builds.
* **Final local verification**: web TypeScript and static export passed; the runtime image was rebuilt and only `map-server` was recreated; the embedded key returned Gondar-bbox autocomplete results, a two-stop route with four waypoints, and a real 2×2 matrix, while saved-places correctly returned 403. `/health/ready` was `ready` and `/metrics` exposed cache/provider metric families.
* **Admin Login**: configured through `MAP_ADMIN_EMAIL`, `MAP_ADMIN_PASSWORD_HASH`, and `MAP_ADMIN_PASSWORD_SALT`; no default credentials are shipped.

---

## 7. Redis Guide for AI Agents

The canonical agent-facing Redis documentation is [`docs/REDIS_FOR_AI_AGENTS.md`](./REDIS_FOR_AI_AGENTS.md). It explains what Redis is and is not in this architecture, cache namespaces and TTLs, graceful degradation, reconnect states, delivery-lifecycle stream/consumer-group/DLQ behavior, stable event IDs, telemetry aggregation, and the `/metrics` signals an agent should watch. The developer portal's docs page mirrors the operational rules and links back to that file.
