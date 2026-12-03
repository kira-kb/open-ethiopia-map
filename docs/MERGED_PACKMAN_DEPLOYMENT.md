# Merged PackMan + Map deployment on a small VPS

This is the deployment shape for **6 GB RAM / 2 vCPU / 100 GB disk**. PackMan
and the map service share one Docker network, one PostgreSQL instance (two
databases), and one Redis instance (different DB indexes). They do **not** share
tables or Prisma schemas.

## Layout

```
projects/
  open-ethiopia-map/          # this repository (map service)
  Pack-Man/server/            # PackMan compose stack
```

`Pack-Man/server/docker-compose.yml` builds the map from
`../../open-ethiopia-map` with `Dockerfile.service` (Node only). OSRM remains a
separate container; the all-in-one `open-ethiopia-map/Dockerfile` is still used
for standalone/Hugging Face deployments.

## What the stack creates

| Component | Purpose | Limit |
|---|---|---|
| `packman` database | PackMan application data | existing |
| `packman_maps` database | map locations, route sessions, API keys | created by `map-db-init` |
| Redis DB `0` | PackMan queues, OTP, streams, driver GEO | 512 MB, `volatile-lru` |
| Redis DB `1` | map cache (search, routes, sessions) | same instance |
| `map_data` volume | map tile cache + geo archive | capped in compose |
| `./osrm-map` | OSRM graph (~1 GB on disk) | ~1.5–2 GB RSS |

`volatile-lru` is intentional: only keys with a TTL (cache/OTP) can be evicted.
Queue, stream, DLQ, and driver-state keys have no TTL, so a map cache burst
cannot evict PackMan operational state.

## Host preparation

```bash
# 2 GB swap absorbs OSRM graph loads and Node build spikes.
sudo fallocate -l 2G /swapfile
sudo chmod 600 /swapfile
sudo mkswap /swapfile
sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
echo 'vm.swappiness=10' | sudo tee -a /etc/sysctl.conf
sudo sysctl -p

# Keep Docker logs from filling 100 GB.
# /etc/docker/daemon.json
{
  "log-driver": "json-file",
  "log-opts": { "max-size": "20m", "max-file": "3" }
}
sudo systemctl restart docker
```

Do not run a desktop environment, a local Postgres, or a separate Redis on the
same host.

## Required environment

`Pack-Man/server/.env` is read by Compose. The merged map service needs these
values (the checked-in `.env` already has generated examples; replace them for a
real deployment):

```dotenv
MAP_DB_NAME=packman_maps

# Internal service key used by data-service -> map-service.
MAP_SERVICE_KEY=sk_service_...

# First-party mobile key shipped inside the customer/driver apps. It grants
# routes, sessions, saved places, enrichment, and telemetry, and may assert
# X-User-Id. Do not ship MAP_SERVICE_KEY in an app.
MAP_APP_KEY=pk_app_...

# Optional browser key for the web map/developer portal. Browser-safe scopes
# only (tiles, autocomplete, route preview).
MAP_PUBLIC_KEY=pk_live_...

# Map admin portal (protect it; the portal is reachable through the gateway).
MAP_ADMIN_EMAIL=admin@packman.local
MAP_ADMIN_PASSWORD_SALT=...
MAP_ADMIN_PASSWORD_HASH=...   # pbkdf2(password, salt, 10000, 64, sha512)
ADMIN_JWT_SECRET=...          # >= 32 chars
ALLOWED_ORIGINS=https://your-domain.example,http://localhost:8000
```

Generate the admin hash with Node:

```bash
node -e '
const crypto = require("crypto");
const password = process.argv[1];
const salt = crypto.randomBytes(16).toString("hex");
console.log("MAP_ADMIN_PASSWORD_SALT=" + salt);
console.log("MAP_ADMIN_PASSWORD_HASH=" + crypto.pbkdf2Sync(password, salt, 10000, 64, "sha512").toString("hex"));
' 'your-admin-password'
```

`MAP_SERVICE_KEY` is upserted into the map `ApiKey` table at startup by
`MAP_BOOTSTRAP_API_KEY`, so PackMan data-service can call route-session
endpoints with `X-API-Key`. `MAP_APP_KEY` is upserted the same way by
`MAP_BOOTSTRAP_APP_KEY` with the `app` role. Rotating either env value replaces
the existing row instead of leaving the old secret active.

The `app` key ships inside the customer/driver bundles and is therefore public.
It grants routing, sessions, saved places, enrichment, and telemetry, and it is
allowed to assert `X-User-Id`. Treat saved-place and enrichment ownership as
client-asserted: if that is not sufficient, proxy those two routes through
PackMan (which validates the user JWT) or add a signed user token instead of a
bare header. The service key never belongs in an app bundle.

The map app must use the gateway URL in production, because the map container
only publishes on `127.0.0.1:8084`:

```dotenv
EXPO_PUBLIC_OPEN_ETHIOPIA_MAP_URL=https://your-domain.example
EXPO_PUBLIC_MAP_URL=https://your-domain.example
EXPO_PUBLIC_MAP_API_KEY=pk_app_...
```

## Bring it up

```bash
cd Pack-Man/server
docker compose config >/dev/null          # validate interpolation
docker compose build map-service
docker compose up -d postgres redis map-db-init
docker compose up -d map-service
docker compose up -d
docker compose ps
curl -fsS http://127.0.0.1:8084/health/ready
```

The map container runs checked-in Prisma migrations
(`scripts/migrate.sh` -> `prisma migrate deploy`) before it starts listening.
`prisma db push` is not used for the map database.

First boot of the map applies the trigram indexes for autocomplete. On an
existing large `Location` table this can take a minute; it is a one-time cost.

## Cut over the existing map data

The stale `server/map-service` container was pointed at the Neon map database.
The merged stack creates an empty `packman_maps`, so copy the data across once
or autocomplete will have no local results and will depend on Photon for every
query.

```bash
# 1. Create the empty database and start the map dependencies.
docker compose up -d postgres map-db-init

# 2. Build the schema from this repository's migrations, not from the old dump.
docker compose run --rm --entrypoint sh map-service -c './scripts/migrate.sh'

# 3. Copy data only from the old database. --disable-triggers needs the
#    postgres superuser, which is the default in this stack.
pg_dump --data-only --no-owner --disable-triggers \
  --exclude-table=_prisma_migrations "$OLD_MAP_DATABASE_URL" \
  | docker compose exec -T postgres psql -U postgres -d packman_maps
```

Loading data after the full schema exists keeps `_prisma_migrations` owned by
this repository and avoids guessing which schema version Neon was on. If the
old database has tables or columns that no longer exist here, exclude them with
`--exclude-table` (or drop them before dumping); new `NOT NULL` columns need a
value or a default in the dump. Take a `pg_dump` of the old database first so the
copy is reversible.

## Autocomplete behaviour

The search pipeline no longer calls every source serially:

- local sources run in parallel (saved places, gazetteer, recommendations);
- each source has `AUTOCOMPLETE_SOURCE_TIMEOUT_MS` (default 500 ms);
- the whole request has `AUTOCOMPLETE_TOTAL_BUDGET_MS` (default 900 ms);
- Photon/provider fallback is skipped when local sources return at least
  `AUTOCOMPLETE_FALLBACK_MIN_LOCAL_RESULTS` (default 4);
- degraded and empty answers are cached for 30 s / 60 s, not 30 minutes;
- gazetteer SQL is bounded to 1000 candidate ids and 1500 ms.

If the VPS is cold or the gazetteer table is huge, keep the defaults. Raising
the budgets hides a missing index instead of fixing it.

## Disk budget (100 GB)

| Item | Target |
|---|---|
| OS + Docker images | 15 GB |
| OSRM graph (`osrm-map`) | 1 GB |
| PostgreSQL data + WAL | 20 GB |
| Redis AOF | 1 GB |
| Map geo archive (`map_data`) | 10 GB max in compose |
| Map tile cache | 256 MB max in compose |
| PackMan uploads / MinIO | remainder |

The compose file caps `MAP_TILE_CACHE_MAX_BYTES`,
`MAP_TILE_CACHE_MAX_FILES`, `MAP_GEO_ARCHIVE_MAX_DATASET_BYTES`, and
`MAP_GEO_ARCHIVE_MAX_ROOT_BYTES`. Adjust the archive cap only if the disk has
headroom. Do not put the geo archive or tile cache in the image layer.

## Verification checklist

```bash
# Map startup and schema
docker compose logs map-service | grep -E "migrations|provisioned|listening"
docker compose exec map-service npx prisma migrate status

# API key works for PackMan internal calls
docker compose exec data-service node -e "
fetch('http://map-service:8084/api/v1/map/autocomplete?q=bole&limit=3', {
  headers: { 'X-API-Key': process.env.MAP_SERVICE_KEY }
}).then(async r => console.log(r.status, await r.text()));
"

# App key works for session/user-scoped calls
docker compose exec data-service node -e "
fetch('http://map-service:8084/api/v1/map/routes/session/does-not-exist', {
  headers: { 'X-API-Key': process.env.MAP_APP_KEY, 'X-User-Id': 'smoke-test-user' }
}).then(async r => console.log(r.status, await r.text()));
"

# Saved places with the app key (expects 200 with an empty list, not 401/403)
docker compose exec data-service node -e "
fetch('http://map-service:8084/api/v1/map/saved-places', {
  headers: { 'X-API-Key': process.env.MAP_APP_KEY, 'X-User-Id': 'smoke-test-user' }
}).then(async r => console.log(r.status, await r.text()));
"

# Gateway path
curl -fsS 'http://127.0.0.1:8000/api/v1/map/autocomplete?q=bole&limit=3' \
  -H "X-API-Key: $MAP_APP_KEY"
```

## Backups

Back up both databases and the OSRM graph, not the tile cache:

```bash
docker compose exec -T postgres pg_dump -U postgres packman | gzip > packman.sql.gz
docker compose exec -T postgres pg_dump -U postgres packman_maps | gzip > packman_maps.sql.gz
tar -czf osrm-graph.tgz -C Pack-Man/server osrm-map
```

Store them off the VPS. Redis is cache + queue state; losing it is recoverable,
but in-flight delivery events should be drained first during planned downtime.
