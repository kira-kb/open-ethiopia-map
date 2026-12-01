# 🇪🇹 Habesha Maps & Routing Engine

An open-source **Map, Routing, Directions & Geocoding Suite** built specifically for Ethiopia.

This platform bundles a motorized **OSRM C++ routing engine** with a **TypeScript Map & Places API**, providing ordered multi-stop routing with GeoJSON line geometry and optional steps, distance and ETA calculations, place autocomplete, reverse geocoding, and a directory of Ethiopian landmarks. Cycling and walking require a profile-capable provider such as GraphHopper.

---

## 🚀 Features

- 🏎️ **Provider-Aware Routing & ETAs**: Ordered routes on the local motorized graph, with profile-capable cycling and walking providers where configured.
- 📍 **Place Autocomplete & Search**: Typeahead search across saved places, gazetteer and location records, recommendations, and a geocoding provider, with an optional coordinate-rectangle bbox filter.
- 🔁 **Reverse Geocoding**: Turn GPS coordinates `(lat, lng)` into street and landmark names.
- ⭐ **Saved Places & History**: Manage user favorite places (*Home*, *Work*, custom bookmarks) and search history.
- ⚡ **Redis & PostgreSQL Caching**: Multi-tiered caching layer ensuring minimal latency on frequent routes.
- 🌐 **100% Standalone & Free to Deploy**: Runs anywhere Docker is supported (Hugging Face Spaces, Oracle Cloud, Render, VPS).

---

## 📦 Architecture Overview

```
                      ┌──────────────────────────────────────────────┐
                      │            Public Clients / Apps             │
                      │         (Pack-Man, Web Apps, cURL)           │
                      └──────────────────────┬───────────────────────┘
                                             │ HTTP / REST (8084 Node, 7860 standalone)
                                             ▼
                      ┌──────────────────────────────────────────────┐
                      │    Node.js Map Service (TypeScript / Express) │
                      │   - Autocomplete & Place Search              │
                      │   - Reverse Geocoding                        │
                      │   - Ordered routing & matrix calculations    │
│   - Route sessions & server-only workflows   │
                      └──────────────┬───────────────────────────────┘
                                     │ HTTP to configured providers
                                     ▼
                      ┌──────────────────────────────────────────────┐
                      │  Motorized OSRM graph + profile-capable       │
                      │  providers (for example GraphHopper bike/foot) │
                      │   - GeoJSON geometry and optional steps       │
                       │   - Structured distance (m) and ETA (s)       │
                      └──────────────────────────────────────────────┘
```

---

## 🛠️ Free 1-Click Cloud Deployment

### Option 1: Hugging Face Spaces (100% Free • 16 GB RAM • No Credit Card)

1. Create a free account at [Hugging Face](https://huggingface.co).
2. Click **New Space** $\rightarrow$ Set Name to `ethiopia-map-server`.
3. Choose **Docker (Blank)** and select the **Free (2 vCPU, 16 GB RAM)** tier.
4. Push this repository to your Space git repository:
   ```bash
   git remote add hf https://huggingface.co/spaces/YOUR_USERNAME/ethiopia-map-server
   git push hf main
   ```
5. *(Optional)* Add a free **Supabase / Neon** PostgreSQL connection string in Space **Settings $\rightarrow$ Variables & Secrets** as `MAP_DATABASE_URL` to persist saved places.
6. Your live public API will be accessible at:
   `https://YOUR_USERNAME-ethiopia-map-server.hf.space`

---

### Option 2: Local Docker / Self-Hosted VPS

```bash
# 1. Clone or navigate to the directory
cd open-ethiopia-map

# 2. Copy the environment configuration
cp .env.example .env

# 3. Build and launch all services
docker compose up -d --build

# 4. Check service health
curl http://localhost:7860/health                 # aggregate status (existing shape)
curl http://localhost:7860/health/live            # process-only liveness
curl http://localhost:7860/health/ready           # database/Redis/provider readiness
# Or canonical path:
curl http://localhost:7860/api/v1/map/health

# 5. Read operational metrics (text/plain, no API key required)
curl http://localhost:7860/metrics
```

The container starts its own OSRM C++ engine with the bundled Ethiopia graph
and forces `OSRM_BASE_URL` to `http://127.0.0.1:<OSRM_INTERNAL_PORT>`, so
`driving`, `bajaj`, and `motorcycle` routes are computed by your server. Keep
`OSRM_ALLOW_PUBLIC_FALLBACK=false` (the default) on a VPS; only serverless
deployments that cannot run OSRM should enable it. Confirm after boot:

```bash
curl http://localhost:7860/health/ready   # routeProviders.osrm should be healthy
curl -X POST http://localhost:7860/api/v1/map/route \
  -H 'Content-Type: application/json' -H 'X-API-Key: <your-key>' \
  -d '{"origin":{"lat":9.0054,"lng":38.7636},"destination":{"lat":9.0192,"lng":38.8029},"profile":"driving"}'
```

### Database migrations and rollback

Container startup applies the checked-in Prisma migrations with `npx prisma migrate deploy` and exits before starting the API if any migration fails. `prisma db push` is no longer used for deployment or startup.

To inspect or apply migrations manually from the project directory:

```bash
npm run db:migrate:status
npm run db:migrate:deploy
```

For a database created before migrations were checked in, take a backup, verify that its schema matches `202611260001_phase1_security_tenant`, then baseline that migration once before starting the upgraded container:

```bash
MAP_DATABASE_BASELINE_CONFIRMED=true npm run db:migrate:baseline
npm run db:migrate:status
```

Do not leave `MAP_DATABASE_MIGRATION_MODE=baseline` or `MAP_DATABASE_BASELINE_CONFIRMED=true` enabled in normal deployment environment variables. They are one-time recovery settings for a legacy database only.

There is no automatic down migration. To roll back a failed deployment, stop the upgraded service, restore the pre-deployment PostgreSQL backup, and redeploy the previous application image. Re-run `npm run db:migrate:status` before restarting the upgraded image again.

### Portable data backup and fresh-VPS restore

`npm run data:backup` creates a checksummed bundle containing the PostgreSQL
custom dump, `data/geo-archive`, `data/tiles`, and `assets/sprites`. It is
dry-run by default; set `MAP_DATA_BACKUP_EXECUTE=true` to write a bundle.

On a fresh VPS, `npm run data:restore -- <bundle.tar.gz>` verifies the bundle,
restores PostgreSQL, copies the archived files, and seeds the OSRM volume. It
requires both `MAP_DATA_RESTORE_EXECUTE=true` and
`MAP_DATA_RESTORE_CONFIRM_FRESH=true` before making changes.

Example cron and systemd units for a bi-monthly export are in
`scripts/cron/` and `scripts/systemd/`. See
[docs/DATA_BACKUP_AND_RESTORE.md](docs/DATA_BACKUP_AND_RESTORE.md) for the full
runbook, retention settings, and offsite-copy options.

---

## 📡 API Reference & Endpoints

Base URL: `http://localhost:8084` (or configured `PORT`)
Authentication: Header `X-API-Key: <key>` or `Authorization: Bearer <key>`. Query-string keys are accepted only for public tile, style, and font assets. Manage keys via the Developer Portal at `/portal`.

### 1. Calculate an Ordered Route
```http
POST /api/v1/map/route
Content-Type: application/json
X-API-Key: <PUBLIC_OR_SERVICE_KEY>

{
  "origin": { "lat": 9.0108, "lng": 38.7615 },
  "destination": { "lat": 8.9806, "lng": 38.7578 },
  "stops": [
    { "lat": 9.0040, "lng": 38.7550 },
    { "lat": 8.9910, "lng": 38.7620 }
  ],
  "profile": "driving",
  "lang": "am",
  "steps": true
}
```
`stops` are visited in the order supplied; this endpoint does not optimize their order. Supported profiles are `driving`, `bajaj`, `motorcycle`, `cycling`, and `walking`, with aliases `car`, `automobile`, `auto`, `tuktuk`, `tuk_tuk`, `bike`, `bicycle`, `foot`, `pedestrian`, `moto`, and `motorbike`. The local OSRM graph serves motorized profiles; cycling and walking require a profile-capable provider such as GraphHopper.

**Response:**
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
          "coordinates": [[38.7615, 9.0108], [38.7550, 9.0040]]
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
  "meta": { "cached": false, "processingTime": 86 }
}
```
Geometry coordinates are `[longitude, latitude]`. Structured distances are metres and durations are seconds; `*Text` fields are for display.

### 2. Distance Matrix API ($N \times M$ Durations & Distances)
```http
POST /api/v1/map/matrix
Content-Type: application/json
X-API-Key: <PUBLIC_OR_SERVICE_KEY>

{
  "origins": [
    { "latitude": 9.0120, "longitude": 38.7600 },
    { "latitude": 9.0150, "longitude": 38.7700 }
  ],
  "destinations": [
    { "latitude": 9.0108, "longitude": 38.7615 }
  ],
  "profile": "bajaj"
}
```
**Response:**
```json
{
  "success": true,
  "lang": "en",
  "durations": [[180], [420]],
  "distances": [[1200], [2800]],
  "durationsFormatted": [["3 min"], ["7 min"]],
  "distancesFormatted": [["1.2 km"], ["2.8 km"]],
  "sources": [
    { "latitude": 9.0120, "longitude": 38.7600 },
    { "latitude": 9.0150, "longitude": 38.7700 }
  ],
  "destinations": [{ "latitude": 9.0108, "longitude": 38.7615 }],
  "profile": "bajaj",
  "provider": "osrm",
  "state": "real",
  "estimatedCells": [[false], [false]],
  "unavailableCells": [[false], [false]],
  "publicFallback": false
}
```
Check `state`, `estimatedCells`, `unavailableCells`, and `publicFallback` before presenting an ETA as a real road-network result. `state` can be `real`, `estimated`, `partial`, or `unavailable`.

### 3. Production Dispatch API (Service/Admin Candidate Ranking)
```http
POST /api/v1/map/dispatch/nearby
Content-Type: application/json
X-API-Key: <YOUR_SERVICE_KEY>

{
  "pickup": { "latitude": 9.0108, "longitude": 38.7615 },
  "vehicleType": "bajaj",
  "deliveryId": "del_109283",
  "radiusKm": 5,
  "limit": 10
}
```
Requires `dispatch:write`; a browser key cannot call it. Results include `state`, `partial`, `assignmentAllowed`, `rankingSource`, `confidence`, `fallbackUsed`, `cacheHitCount`, `rejectedCandidates`, and per-candidate `estimated`, `assignable`, `locationFreshness`, `etaText`, `roadDistanceText`, and `rankingScore`. This is evidence-based candidate ranking, not a claim that the first result is geographically closest; callers must honour the eligibility fields.

### 4. Map Matching / Snap-to-Roads API
```http
POST /api/v1/map/match
Content-Type: application/json
X-API-Key: <YOUR_SERVICE_KEY>

{
  "coordinates": [
    [38.7615, 9.0108],
    [38.7620, 9.0112]
  ],
  "timestamps": [1711200000, 1711200005],
  "profile": "driving"
}
```
Coordinates use `[longitude, latitude]` order; `timestamps` are optional integer seconds and must match the coordinate count.

### 5. Dynamic Fleet Speed Telemetry
```http
POST /api/v1/map/traffic/telemetry
Content-Type: application/json
X-API-Key: <YOUR_SERVICE_KEY>

{
  "driverId": "drv_4821",
  "profile": "car",
  "pings": [
    { "lat": 9.0108, "lng": 38.7615, "speedKmh": 18.5, "bearing": 92 },
    { "lat": 9.0109, "lng": 38.7616, "speedKmh": 12.0 }
  ]
}
```

Pings are aggregated by tenant, profile, cell, and time bucket; stale/future samples are rejected, and Redis failures are reported instead of silently dropped. Redis clients use bounded reconnect/backoff, explicit failure states, command timeouts, and no offline command queue. Legacy delivery pub/sub messages are enqueued into `delivery:lifecycle:stream` with a stable event ID and are processed only by the consumer group; malformed or retry-exhausted messages are dead-lettered with tenant, delivery, event, and error metadata. Delivery stream/DLQ retention is bounded by the `MAP_EVENT_*` settings; stream sweeps preserve pending and never-delivered entries and report trims through structured logs and metrics. Operational metrics are served from `GET /metrics` by a bounded in-process registry with low-cardinality labels only; tenant, key, cell, and delivery identifiers are never metric labels.

### 6. Vector Tile Server (PMTiles)
```http
GET /api/v1/map/tiles/vector/{z}/{x}/{y}.pbf?key=<PUBLIC_KEY>
GET /api/v1/map/styles/{style}.json?key=<PUBLIC_KEY>
```

### 7. Place Autocomplete & Reverse Geocoding
```http
GET /api/v1/map/autocomplete?q=Bole+Medhanialem&limit=5&bbox=12.2,37.2,13.1,38.2
X-API-Key: <PUBLIC_OR_SERVICE_KEY>

GET /api/v1/map/reverse-geocode?lat=9.0108&lng=38.7615
X-API-Key: <PUBLIC_OR_SERVICE_KEY>
```

`bbox` is an inclusive coordinate rectangle in `minLatitude,minLongitude,maxLatitude,maxLongitude` order. It is not an administrative boundary. Query-string keys are accepted only for public tile, style, and font assets.

### Developer docs, playground, and agent skill

- Local docs: `http://localhost:7860/docs` (or `http://localhost:8084/docs`)
- Live playground: `http://localhost:7860/playground` (or `http://localhost:8084/playground`)
- Canonical copyable integration instructions: [`docs/skill.md`](docs/skill.md)

---

## 🛠️ Production Operations

- **Database pooling**: all repositories share one Prisma client and one `pg.Pool`. Tune with `MAP_DATABASE_POOL_MAX`, `MAP_DATABASE_POOL_IDLE_TIMEOUT_MS`, `MAP_DATABASE_POOL_CONNECTION_TIMEOUT_MS`, and `MAP_DATABASE_STATEMENT_TIMEOUT_MS`.
- **Resource measurement**: `npm run geo:query-plan` and `npm run geo:perf:benchmark` are dry-run by default. Execution requires dedicated isolated target URLs and explicit `*_CONFIRM_ISOLATED` flags; they never fall back to service URLs and never call route providers. Existing synthetic search benchmarks remain in `tests/benchmark/search-performance.spec.ts`.
- **Route profiles**: the bundled OSRM graph is motorized-only (`driving`, `bajaj`, `motorcycle`). Cycling and walking require GraphHopper with `GRAPHHOPPER_API_KEY`; those modes use its `bike`/`foot` profiles and fail explicitly if no capable provider is available. Old cached routes are invalidated by the v2 route-cache namespace.
- **Health checks**: `/health` is a process-only summary; `/health/live` performs no dependency I/O. `/health/ready` probes PostgreSQL, Redis, the event bridge, and route providers; Docker Compose uses it as the container healthcheck. It returns `503` with `status: "not_ready"` only when PostgreSQL is unavailable; absent optional dependencies are reported truthfully as `degraded` with HTTP 200.
- **Graceful restart**: on `SIGTERM`/`SIGINT` the service stops accepting connections, stops the Redis event bridge, closes the database pool, and exits. Compose uses `restart: unless-stopped`.
- **Correlation logs**: every response returns `x-correlation-id`; accepted `x-correlation-id` headers are reused. Completed-request and error logs include correlation ID, tenant, and a hashed key identifier. Tenants, keys, raw paths, and entity IDs are never metric labels.
- **Raster tile cache**: operator-managed `data/tiles` files are served first and never evicted. Upstream tiles are validated as PNG/JPEG bytes, bounded by `MAP_TILE_CACHE_MAX_OBJECT_BYTES`, and stored in a bounded cache controlled by `MAP_TILE_CACHE_*`. Cache hits add `X-Tile-Cache-Status: hit`; misses add `miss`; unavailable upstreams return explicit `502`/`504` and are never cached. Unknown styles and out-of-range coordinates return `400`.
- **Browser configuration**: the web app calls same-origin API URLs by default. Only set `NEXT_PUBLIC_MAP_API_URL` for an explicit split-host deployment. `NEXT_PUBLIC_MAP_PUBLIC_API_KEY` must be an origin-restricted `pk_live_...` key; service/admin keys are rejected at build time.

---

## 🔐 Developer Portal & API Key Management

Access the embedded Web Developer Portal at:
`http://localhost:8084/portal`

- **Login Credentials**: configured via `MAP_ADMIN_EMAIL` and `MAP_ADMIN_PASSWORD_HASH` / `MAP_ADMIN_PASSWORD_SALT`; no default credentials are shipped.
- Create, inspect, roll, and revoke API keys (`service` vs `public`). Secrets are shown once and stored as salted hashes.
- Browser-safe public keys are restricted to `search:read`, `tiles:read`, `route:read`, `route:write`, and `matrix:read`; route and matrix access are compute-only and do not persist a session.
- Service/admin keys are required for route sessions, saved places, dispatch, telemetry, map matching, ingestion, and key management.

---

## 🤝 How to Contribute

We welcome contributions from the Ethiopian tech community!

1. **Custom Vehicle Profiles**:
   - Add `.lua` profiles for **Bajaj** (3-wheelers avoiding highways) or **Motorbikes** in `/profiles`.
2. **Landmark Data**:
   - Add missing Ethiopian landmarks, condominiums, hospitals, and points of interest to `src/infrastructure/search-sources/`.
3. **Speed & Traffic Calibrations**:
   - Tune road speeds for cobblestone, gravel, and newly paved Addis Ababa avenues.

---

## 📄 License
MIT License. OpenStreetMap data is available under the Open Database License (ODbL).
