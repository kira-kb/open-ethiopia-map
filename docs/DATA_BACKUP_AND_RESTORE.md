# Portable data backup and fresh-VPS restore

This runbook covers the checked-in data backup and restore CLIs. They are
dry-run by default and never write credentials, absolute paths, `.env`, Redis
cache, or generated tile cache into a bundle.

## What is in a bundle

Each bundle is a `.tar.gz` plus a `.sha256` sidecar. It contains:

- `database/backup.dump` — PostgreSQL custom-format dump from `pg_dump`.
- `database/metadata.json` — schema v1 dump metadata with dump checksum.
- `manifest.json` — relative paths, sizes, and SHA-256 values for every file.
- `data/geo-archive/` — archived OSM PBF, checksums, and import logs.
- `data/tiles/ethiopia.pmtiles` — local PMTiles archive.
- `assets/sprites/` — self-hosted POI sprite assets.

Excluded: `.env`, `.env.*`, `data/backups`, `data/geo-archive/quarantine`,
PostgreSQL/Redis data directories, generated tile cache, partial/temporary
files, RDB files, and dot files.

### Passwordless ZIP for manual storage

A ready-to-store, unencrypted ZIP was created from the verified local bundle:

| File | Size | SHA-256 |
|---|---:|---|
| `data/backups/bundles/open-ethiopia-map-data-20261130.zip` | 502,232,579 bytes | `3d8786b75e76089de5c17f54a4f1845a6d9188cb91d7cdd1b1bc5558d6a44335` |

It contains the inner `local-verification-20261130.tar.gz`, its `.sha256`
sidecar, and `RESTORE_FIRST.md`. The ZIP has no password; anyone holding it can
restore the database. `data/` is gitignored, so the ZIP is not tracked and must
be stored privately outside Git. The inner bundle includes operational tables
such as API-key hashes, admin records, and session/audit data; do not publish it
in a public repository.

To verify and unpack:

```bash
shasum -a 256 data/backups/bundles/open-ethiopia-map-data-20261130.zip
unzip -t data/backups/bundles/open-ethiopia-map-data-20261130.zip
unzip data/backups/bundles/open-ethiopia-map-data-20261130.zip -d ./offline-backup
cd ./offline-backup
shasum -a 256 -c local-verification-20261130.tar.gz.sha256
```

Then follow `RESTORE_FIRST.md` or the restore steps below from the repository
root.

## Create a backup

On the running VPS, from the repository root:

```bash
# Plan only. No dump, copy, tar, or retention change.
npm run data:backup

# Create the bundle.
MAP_DATA_BACKUP_EXECUTE=true npm run data:backup
```

By default `MAP_DATA_BACKUP_MODE=docker`, so `pg_dump` runs inside the running
`map-postgres` container and the dump is copied out through `docker compose cp`.
This avoids requiring a host-installed `pg_dump` or a published database port.

Useful options:

```bash
# Copy the completed bundle and checksum to a mounted backup destination.
MAP_DATA_BACKUP_COPY_TO=/mnt/backups/open-ethiopia-map \
  MAP_DATA_BACKUP_EXECUTE=true npm run data:backup

# Keep more than the default six bundles.
MAP_DATA_BACKUP_KEEP=12 MAP_DATA_BACKUP_EXECUTE=true npm run data:backup
```

Output is JSON. The report path is relative to the repository root and contains
no credentials or absolute paths. Retention removes only generated bundle IDs,
their checksum sidecars, and matching staging databases beyond the keep count.

## Restore on a fresh VPS

1. Clone the repository, copy `.env.example` to `.env`, and place the bundle and
   `.sha256` sidecar somewhere accessible.
2. Start PostgreSQL and Redis only; do not start the app before restore:

   ```bash
   docker compose up -d map-postgres map-redis
   ```

3. Preview the restore:

   ```bash
   npm run data:restore -- ./data/backups/bundles/<backup-id>.tar.gz
   ```

4. Execute the restore:

   ```bash
   MAP_DATA_RESTORE_EXECUTE=true \
   MAP_DATA_RESTORE_CONFIRM_FRESH=true \
   npm run data:restore -- ./data/backups/bundles/<backup-id>.tar.gz
   ```

The restore CLI verifies the sidecar checksum, validates every tar member before
extraction, verifies every extracted file against the manifest, refuses `.env`
paths and symlinks, checks that the target database is empty, runs `pg_restore`
with `--clean --if-exists --no-owner --no-privileges`, checks the post-restore
table count, copies the archived files, and seeds the `osrm_data` Docker volume
from the archived `ethiopia-latest.osm.pbf`.

Start the full stack afterward. `scripts/start.sh` will rebuild the OSRM graph
from the seeded PBF if no current compiled graph exists:

```bash
docker compose up -d --build
```

For an isolated rehearsal inside the same Compose PostgreSQL container, create
a separate database and set `MAP_DATA_RESTORE_DATABASE_NAME` to that name. Empty
uses the Compose `POSTGRES_DB` value. To replace a non-empty target deliberately,
add `MAP_DATA_RESTORE_ALLOW_REPLACE=true`. To skip OSRM volume seeding, add
`MAP_DATA_RESTORE_SKIP_OSRM=true`.

### URL-mode restore

If `pg_restore`/`psql` are installed on the host, set
`MAP_DATA_RESTORE_MODE=url` and `MAP_DATA_RESTORE_DATABASE_URL`. URL mode refuses
to restore into the same endpoint as `MAP_DATABASE_URL` unless
`MAP_DATA_RESTORE_ALLOW_REPLACE=true`.

## Bi-monthly schedule

Schedule files are examples only; nothing is installed automatically.

- Cron: `scripts/cron/data-backup.cron` runs at 03:15 on day 1 of January,
  March, May, July, September, and November.
- systemd: copy `scripts/systemd/open-ethiopia-map-backup.service` and
  `.timer` to `/etc/systemd/system/`, then run
  `systemctl daemon-reload && systemctl enable --now open-ethiopia-map-backup.timer`.

Set `MAP_DATA_BACKUP_COPY_TO` in `.env` (or in the systemd unit) to place each
bundle on a mounted offsite volume. No cloud provider is assumed.
