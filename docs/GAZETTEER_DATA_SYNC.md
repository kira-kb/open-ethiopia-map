# Gazetteer data sync and file-loss recovery

This runbook is the single source of truth for rebuilding, packaging, and
synchronizing the map gazetteer from the already archived source data. It covers
the full chain: archived PBF → bounded import → source-name sanitization and
refinement → checksummed snapshot → allowlisted online sync → portable backup →
restore.

All commands are run from the repository root. Snapshot and sync are dry-run by
default. No command in this runbook writes credentials into the repository,
downloads a new dataset, calls Google, or embeds a service/admin key in the
browser build.

## 1. Source of truth and hard boundaries

### Archived source dataset

| Field | Value |
|---|---|
| Dataset | `geofabrik-ethiopia-osm` version `2026-11-26` |
| Manifest | `data/geo-archive/manifests/geofabrik-ethiopia-osm/2026-11-26.json` |
| PBF | `data/geo-archive/archive/osm/geofabrik-ethiopia-osm/2026-11-26/ethiopia-latest.osm.pbf` |
| Size | `140662991` bytes |
| SHA-256 | `5a35e5db3f0877c5fa2434af73c26d724c7a4c6af43756d32a9df58ba6bd675d` |
| Original source URL | `https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf` |
| License / attribution | ODbL-1.0; © OpenStreetMap contributors |

Do **not** run `npm run geo:download:ethiopia` as part of recovery. That script
is for creating an archive in the first place. This workflow reuses the checked-in
archive above.

### Companion artifacts

| Artifact | Location | SHA-256 |
|---|---|---|
| Portable bundle | `data/backups/bundles/local-verification-20261130.tar.gz` | `29e63f6d1c93f985b0a68dff3cdf929742b92f99b1ce27c155df30bf0dbfac8b` |
| Passwordless ZIP for manual storage | `data/backups/bundles/open-ethiopia-map-data-20261130.zip` | `3d8786b75e76089de5c17f54a4f1845a6d9188cb91d7cdd1b1bc5558d6a44335` |
| PMTiles source (split for Vercel) | `data/tiles/ethiopia.pmtiles.part-01`, `part-02` | reassembled `165202ba9872e0b18bffa73268e126cf83c4f8630a50b441d56b302a50bcb0e8` |
| Gazetteer snapshot | `data/backups/db-sync/gazetteer-full-20261130/` | `manifest.json.sha256` plus per-file SHA-256 values in `manifest.json` |

There is deliberately no `.sql` file in the codebase. The local database export
is stored as a real `pg_dump -Fc` custom-format binary at
`database/backup.dump` inside the portable bundle above (restore with
`pg_restore`, not `psql`), while the online gazetteer sync export is split into
checksummed per-table CSV files under `data/backups/db-sync/`. Both live under
the gitignored `data/` directory, so they are present on disk but do not appear
in `git status` or code review.

### Boundaries

- Only source-provided names and aliases are copied. No translation, transliteration,
  inferred mapping, synthetic label, or invented endpoint is created.
- The snapshot contains no `.env`, connection string, password, API secret, absolute
  path, Redis data, or generated tile cache. `manifest.json` records
  `noCredentials: true`.
- The browser build contains only the existing `pk_live_` public key. No service or
  admin key is ever written to a browser bundle or snapshot.
- Snapshot and sync are allowlisted. Authentication, admin, user, delivery, saved
  place, route session, search-history, enrichment, reconciliation, and audit tables
  are never exported or written.
- Redis is intentionally empty in production; `/health/ready` honestly reports it as
  unhealthy/degraded. No status is faked.

## 2. Verify the archived dataset

```bash
shasum -a 256 data/geo-archive/archive/osm/geofabrik-ethiopia-osm/2026-11-26/ethiopia-latest.osm.pbf
# expected: 5a35e5db3f0877c5fa2434af73c26d724c7a4c6af43756d32a9df58ba6bd675d

npm run geo:validate:addis -- 2026-11-26
```

`geo:validate:addis` verifies the manifest/checksum and scans the PBF for the
Addis Ababa coordinate rectangle. It is area-specific evidence, not a nationwide
coverage claim.

## 3. Rebuild local database rows from the archive

The importer is bounded and dry-run first. Applied mode is local-Compose only and
requires both apply flags.

```bash
# Dry run; no database write.
npm run geo:import:gazetteer:dry-run -- 2026-11-26
```

Replay the already reviewed bounded batches when reconstructing the curated local
dataset. The exact scopes and results are preserved in `data/geo-archive/import-logs/`.
Representative commands:

```bash
# Gondar bbox, inclusive minLat,minLon,maxLat,maxLon order.
MAP_GAZETTEER_IMPORT_APPLY=true \
MAP_GAZETTEER_IMPORT_CONFIRM_LOCAL=true \
MAP_GAZETTEER_IMPORT_BBOX=12.2,37.2,13.1,38.2 \
MAP_GAZETTEER_IMPORT_BATCH_SIZE=1000 \
MAP_GAZETTEER_IMPORT_MAX_BATCHES=100 \
MAP_GAZETTEER_IMPORT_MAX_RECORDS=100000 \
npm run geo:import:gazetteer:apply -- 2026-11-26

# Addis Ababa bbox. Re-running the same scope is replay-safe; repeat with
# MAP_GAZETTEER_IMPORT_RESUME=true for later name/icon/geometry passes.
MAP_GAZETTEER_IMPORT_APPLY=true \
MAP_GAZETTEER_IMPORT_CONFIRM_LOCAL=true \
MAP_GAZETTEER_IMPORT_BBOX=8.9,38.6,9.1,38.9 \
MAP_GAZETTEER_IMPORT_BATCH_SIZE=1000 \
MAP_GAZETTEER_IMPORT_MAX_BATCHES=100 \
MAP_GAZETTEER_IMPORT_MAX_RECORDS=100000 \
npm run geo:import:gazetteer:apply -- 2026-11-26
```

Geometry-only passes additionally set:

```bash
MAP_GAZETTEER_IMPORT_EXTRACT_GEOMETRY=true \
MAP_GAZETTEER_IMPORT_GEOMETRY_ONLY=true \
MAP_GAZETTEER_IMPORT_MAX_GEOMETRY_NODES=2000000
```

Operator-supplied reconciliation remains separate and reversible. It never mutates
source records:

```bash
npm run geo:reconcile:gazetteer:dry-run -- <input.json>

MAP_GAZETTEER_RECONCILE_APPLY=true \
MAP_GAZETTEER_RECONCILE_CONFIRM_LOCAL=true \
npm run geo:reconcile:gazetteer:apply -- <input.json>
```

If a portable bundle exists, restoring it is faster and also recovers operational
tables that the gazetteer snapshot intentionally excludes; see section 8.

## 4. Sanitization and refinement rules

Snapshot refinement only **removes** rows. It never rewrites a name.

`Place` rows are kept only when:

- `country = 'Ethiopia'`;
- `latitude` is between `3` and `15`;
- `longitude` is between `32` and `45`;
- `length(btrim(normalizedName)) >= 3`;
- the name is not numeric-only, long hex-only, a bare coordinate pair, a single
  plus code, or whitespace-separated plus codes.

Duplicates are collapsed by `normalizedName`, `round(latitude,5)`, and
`round(longitude,5)`, preferring `searchCount DESC`, `selectionCount DESC`, then
`id`. Canonical `Location`, `LocationAlias`, `LocationProviderRecord`,
`LocationGeometry`, `LocationHierarchy`, `LocationAccess`, `LocationConfidence`,
and `LocationRecommendation` rows are copied without name rewriting.

The same rules are encoded in:

- `src/domain/entities/gazetteer-sync.entity.ts`
- `src/infrastructure/database/gazetteer-sync/gazetteer-sync-sql.ts`
- `tests/unit/gazetteer-sync.spec.ts`

## 5. Create a checksummed snapshot

The snapshot root is `data/backups/db-sync/<id>/`. Each table is a separate CSV so
no file approaches Vercel's 100 MiB per-file limit.

```bash
# Plan only: no DB call, file, manifest, or checksum.
npm run gazetteer:snapshot -- gazetteer-full-20261130

# Export from the local Compose database.
MAP_GAZETTEER_SNAPSHOT_EXECUTE=true \
npm run gazetteer:snapshot -- gazetteer-full-20261130
```

Verify the artifact:

```bash
cd data/backups/db-sync/gazetteer-full-20261130
shasum -a 256 -c manifest.json.sha256
```

The current artifact contains:

| Table | Source rows | Exported rows |
|---|---:|---:|
| `Location` | 66,386 | 66,386 |
| `LocationProviderRecord` | 54,664 | 54,664 |
| `LocationAlias` | 57,612 | 57,612 |
| `LocationGeometry` | 26,835 | 26,835 |
| `LocationHierarchy` | 0 | 0 |
| `LocationAccess` | 0 | 0 |
| `LocationConfidence` | 0 | 0 |
| `LocationRecommendation` | 0 | 0 |
| `Place` | 2,192,612 | 37,071 (sanitized/deduplicated) |

Per-file SHA-256 values are recorded in `manifest.json`:

| File | SHA-256 |
|---|---|
| `location.csv` | `f2b704e54461802ba8a69017c6ca814c641a5f86488ac2a151b5ed8e24341fc5` |
| `location-provider-record.csv` | `3d4e72e76e9424866b22b66de34f7fb9ecc2c134bbda03777fc24b7a82840a95` |
| `location-alias.csv` | `0ca0e67ced7a9044410eafee1fa17ff1e3361fd9dcc3978ad91d8d7010c5ad81` |
| `location-geometry.csv` | `05fac24b727e4fd8299e971548a3adbec1a12d53a8df52d44e8cb352ed12c2fd` |
| `place.csv` | `fcfbad8825e29fe4d3c9d0787214967e34efa96cf77a28d30c45ddc923b451a3` |

The largest file is about 38 MiB and total CSV size is about 113 MB.

## 6. Sync to the online database

### Target selection

The active Vercel project is `open-ethiopia-map-nufk`. Its runtime
`DATABASE_URL`/`MAP_DATABASE_URL` values are sensitive and cannot be pulled. The
active database was identified from the readable Vercel Config integration URL
(`DATABASE_URL_DATABASE_URL`, host `db.prisma.io`), then confirmed by checking that
the single `ApiKey` row's `keyPrefix` matches the public key prefix and that all
seven checked-in migrations were present.

Never print, commit, or paste the target URL. Pull it into a temporary file, read
only that key, pass it through the environment, and delete the file:

```bash
TMP_ENV="$(mktemp)"
vercel env pull "$TMP_ENV" --environment production --yes \
  --project open-ethiopia-map-nufk
# The CLI writes [SENSITIVE] for secret values; use only the config URL key.
TARGET_URL="$(node -e '
const fs=require("fs"),dotenv=require("dotenv");
const p=dotenv.parse(fs.readFileSync(process.argv[1]));
const u=p.DATABASE_URL_DATABASE_URL||p.DATABASE_URL_POSTGRES_URL;
if(!u||!u.startsWith("postgres")) process.exit(1);
process.stdout.write(u);' "$TMP_ENV")"
rm -f "$TMP_ENV"
```

Dry run first. It verifies the manifest and files but makes no target connection:

```bash
npm run gazetteer:sync -- gazetteer-full-20261130
```

Execute only with both explicit confirmations:

```bash
MAP_GAZETTEER_SYNC_EXECUTE=true \
MAP_GAZETTEER_SYNC_CONFIRM_REMOTE=true \
MAP_GAZETTEER_SYNC_DATABASE_URL="$TARGET_URL" \
MAP_GAZETTEER_SYNC_STATEMENT_TIMEOUT_MS=1800000 \
MAP_GAZETTEER_SYNC_TARGET_LABEL="vercel-production-config-db" \
npm run gazetteer:sync -- gazetteer-full-20261130
unset TARGET_URL
```

### Safety properties

- Manifest checksum, per-file SHA-256, size, row count, table allowlist, and column
  allowlist are verified before any connection is made.
- Sync refuses a local host unless `MAP_GAZETTEER_SYNC_ALLOW_LOCAL=true` is set for
  an explicitly isolated rehearsal.
- Setup creates temporary staging tables inside one transaction. CSV is streamed
  with `COPY ... FROM STDIN`; a `\.` line inside CSV is rejected before streaming.
- Upserts never drop, clean, truncate, or delete live tables.
- `LocationConfidence` and `LocationRecommendation` use
  `ON CONFLICT (tenantId, coordHash) DO NOTHING` so remote outcome data wins.
- Staged counts must equal the manifest, and post-sync counts must not fall below
  either the snapshot or the pre-sync count.
- Excluded tables include `ApiKey`, `ApiKeyUsage`, `ApiKeyAudit`, `AdminUser`,
  `AdminSession`, `ProcessedDeliveryEvent`, `LocationEnrichment`,
  `LocationSearchHistory`, `SavedPlace`, `SearchHistory`, `RouteSession`,
  `RouteRevision`, `RouteHistory`, `ProviderHealth`, `CacheStatistics`,
  `ImportJob`, `ImportAudit`, `ScraperRun`, `ScraperAudit`, `TrafficSegment`,
  `GazetteerReconciliationLink`, `GazetteerReconciliationReview`,
  `RecommendCache`, and `PlaceConfirmation`.

### Completed 2026-11-30 evidence

| Check | Result |
|---|---|
| Target | `db.prisma.io`, database `postgres`, 7 migrations present |
| Staged vs manifest | exact match for all 9 tables |
| Gazetteer counts after sync | `Location` 66,386; aliases 57,612; provider records 54,664; geometries 26,835; `Place` 37,071 |
| Operational rows | `ApiKey` 1, matching public key prefix 1; route sessions/revisions, saved places, and enrichments all 0 and unchanged |
| Autocomplete before | `q=2nd home` returned `{"places":[]}` |
| Autocomplete after | `q=2nd home` returned 1 `GAZETTEER_LOCATIONS` result named `2nd home` |

Verification used `vercel curl ... --deployment dpl_G8biga52XTvc5cm2WS1f82KMqQ4C`
because Deployment Protection is enabled.

## 7. Create a portable backup after syncing

The portable bundle includes the database dump, archived PBF, PMTiles, sprites,
and checksums. It is the only artifact here that can also restore operational
tables.

```bash
npm run data:backup
MAP_DATA_BACKUP_EXECUTE=true npm run data:backup
```

The verified bundle is
`data/backups/bundles/local-verification-20261130.tar.gz` with SHA-256
`29e63f6d1c93f985b0a68dff3cdf929742b92f99b1ce27c155df30bf0dbfac8b`. See
`docs/DATA_BACKUP_AND_RESTORE.md` for options and scheduling examples.

## 8. Restore and file-loss recovery

### Case A — snapshot CSV files were deleted, local database still exists

Re-create a new snapshot from the local Compose database using section 5 with a
new id. Do not overwrite or hand-edit `manifest.json.sha256`.

### Case B — local database was lost, snapshot still exists

Start only the database, apply migrations, then sync from the snapshot to an
isolated target first:

```bash
docker compose up -d map-postgres
npm run db:migrate:deploy

npm run gazetteer:sync -- <snapshot-id>

MAP_GAZETTEER_SYNC_EXECUTE=true \
MAP_GAZETTEER_SYNC_CONFIRM_REMOTE=true \
MAP_GAZETTEER_SYNC_ALLOW_LOCAL=true \
MAP_GAZETTEER_SYNC_DATABASE_URL='<isolated-target-url>' \
npm run gazetteer:sync -- <snapshot-id>
```

Only after the isolated rehearsal passes should section 6 be used against the
online target.

### Case C — both local database and snapshot were lost, bundle exists

Follow `docs/DATA_BACKUP_AND_RESTORE.md`. In short:

```bash
docker compose up -d map-postgres map-redis
npm run data:restore -- ./data/backups/bundles/local-verification-20261130.tar.gz
MAP_DATA_RESTORE_EXECUTE=true MAP_DATA_RESTORE_CONFIRM_FRESH=true \
  npm run data:restore -- ./data/backups/bundles/local-verification-20261130.tar.gz
docker compose up -d --build
```

Then create a fresh snapshot and re-run section 6.

### Case D — bundle, local database, and snapshot were all lost

Restore the archived PBF from version control or a secondary copy, verify the
checksum in section 1, replay the bounded imports in section 3, then run sections
4–7. This rebuilds gazetteer reference data only. API keys, admin users, delivery
events, route sessions, saved places, enrichment, and confidence outcomes cannot
be reconstructed from the gazetteer snapshot; they require an operational backup
or their authoritative external producers.

### Case E — online gazetteer needs to be re-applied

The sync is idempotent for these allowlisted tables. Re-run section 6 with the
same snapshot. Operational rows are untouched, and confidence/recommendation
conflicts preserve the remote row.

## 9. Limitations

- This is a full local gazetteer coverage sync, not a claim of nationwide OSM
  completeness. Provider-backed autocomplete remains a separate source.
- The archived PBF is from `2026-11-26`; no newer OSM data was fetched.
- No Google key, Google content, or Google request is used anywhere.
- External delivery producers still need stable event IDs so confidence events are
  exactly once end to end; the gazetteer snapshot does not create delivery outcomes.
- OSRM remains unreachable from Vercel and Redis is intentionally empty. The sync
  does not change those dependency states.
- All changes remain uncommitted and unpushed unless a separate, explicit user
  instruction is given.
