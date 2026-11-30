import { createHash } from "crypto";
import fs from "fs";
import path from "path";

import {
  GAZETTEER_SYNC_COLUMNS,
  GAZETTEER_SYNC_EXCLUSIONS,
  GAZETTEER_SYNC_FILES,
  GAZETTEER_SYNC_NOTES,
  GAZETTEER_SYNC_TABLES,
  isGazetteerSyncTable,
  type GazetteerSnapshotManifest,
  type GazetteerSyncReport,
  type GazetteerSyncTable,
} from "../../../domain/entities/gazetteer-sync.entity";
import type {
  IGazetteerSyncGateway,
} from "../../../domain/interfaces/gazetteer-sync.interface";

interface SyncGazetteerDependencies {
  root: string;
  gateway: IGazetteerSyncGateway;
  backupId: string;
  execute: boolean;
  confirmRemote: boolean;
  targetUrl: string;
  localDatabaseUrl: string;
  allowLocalTarget: boolean;
  statementTimeoutMs: number;
  sourceLabel: string;
}

type RowCounts = Record<GazetteerSyncTable, number>;

export class SyncGazetteerUseCase {
  constructor(private readonly deps: SyncGazetteerDependencies) {}

  async execute(): Promise<GazetteerSyncReport> {
    const backupId = validateBackupId(this.deps.backupId);
    const snapshotDirectory = path.resolve(this.deps.root, backupId);
    const manifestPath = path.join(snapshotDirectory, "manifest.json");
    const sidecarPath = `${manifestPath}.sha256`;
    const manifest = loadVerifiedManifest(manifestPath, sidecarPath, backupId);
    const expectedRows = verifyFiles(snapshotDirectory, manifest);

    const targetHost = hostOf(this.deps.targetUrl);
    const targetDatabase = databaseOf(this.deps.targetUrl);
    const base: GazetteerSyncReport = {
      schemaVersion: 1,
      backupId,
      status: "dry_run",
      execute: this.deps.execute,
      targetLabel: this.deps.sourceLabel,
      targetHost,
      targetDatabase,
      manifestPath: relativeToWorkspace(manifestPath),
      tables: [...GAZETTEER_SYNC_TABLES],
      expectedRows,
      stagedRows: null,
      beforeRows: null,
      afterRows: null,
      preservedTables: Array.from(GAZETTEER_SYNC_EXCLUSIONS),
      notes: Array.from(GAZETTEER_SYNC_NOTES),
    };

    if (!this.deps.execute) {
      return {
        ...base,
        notes: [
          ...Array.from(GAZETTEER_SYNC_NOTES),
          "Dry run: no target connection, staging table, transaction, or write was attempted.",
        ],
      };
    }
    if (!this.deps.confirmRemote) {
      throw new Error("Executed sync requires MAP_GAZETTEER_SYNC_CONFIRM_REMOTE=true");
    }
    if (!this.deps.targetUrl.trim()) {
      throw new Error("Executed sync requires MAP_GAZETTEER_SYNC_DATABASE_URL");
    }
    if (!targetHost || !targetDatabase) {
      throw new Error("Target database URL must include host and database name");
    }
    if (!this.deps.allowLocalTarget && targetHost === hostOf(this.deps.localDatabaseUrl)) {
      throw new Error(
        "Refusing to sync into the local database host; set MAP_GAZETTEER_SYNC_ALLOW_LOCAL=true only for an isolated rehearsal",
      );
    }

    const preflight = await this.deps.gateway.preflight(this.deps.targetUrl, GAZETTEER_SYNC_TABLES);
    if (preflight.migrations < 1) {
      throw new Error("Target database has no checked-in migrations; refusing to sync");
    }
    const applied = await this.deps.gateway.apply({
      manifest,
      snapshotDirectory,
      targetUrl: this.deps.targetUrl,
      refineRules: manifest.refineRules,
      statementTimeoutMs: this.deps.statementTimeoutMs,
    });

    const stagedRows = applied.stagedRows as RowCounts;
    const afterRows = applied.afterRows as RowCounts;
    for (const table of GAZETTEER_SYNC_TABLES) {
      if (stagedRows[table] !== expectedRows[table]) {
        throw new Error(
          `Staged row count mismatch for ${table}: expected ${expectedRows[table]}, got ${stagedRows[table]}`,
        );
      }
      if (afterRows[table] < expectedRows[table] || afterRows[table] < preflight.counts[table]) {
        throw new Error(
          `Post-sync row count check failed for ${table}: ${afterRows[table]} rows is below the expected snapshot or pre-sync count`,
        );
      }
    }

    return {
      ...base,
      status: "completed",
      targetHost: preflight.host,
      targetDatabase: preflight.database,
      stagedRows,
      beforeRows: preflight.counts,
      afterRows,
      notes: [
        ...Array.from(GAZETTEER_SYNC_NOTES),
        `Applied ${preflight.migrations} migrations were present on the target before sync.`,
      ],
    };
  }
}

function validateBackupId(raw: string): string {
  const value = raw.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,96}$/.test(value) || value.includes("..")) {
    throw new Error("Backup id must be a short filesystem-safe identifier without path traversal");
  }
  return value;
}

function loadVerifiedManifest(
  manifestPath: string,
  sidecarPath: string,
  backupId: string,
): GazetteerSnapshotManifest {
  if (!fs.existsSync(manifestPath) || !fs.existsSync(sidecarPath)) {
    throw new Error(`Snapshot ${backupId} is incomplete: manifest or checksum is missing`);
  }
  const raw = fs.readFileSync(manifestPath, "utf8");
  const sidecar = fs.readFileSync(sidecarPath, "utf8").trim();
  const match = /^([a-f0-9]{64})\s+manifest\.json$/.exec(sidecar);
  if (!match) throw new Error(`Snapshot ${backupId} has an invalid checksum sidecar`);
  const actual = createHash("sha256").update(raw).digest("hex");
  if (actual !== match[1]) throw new Error(`Snapshot ${backupId} manifest checksum mismatch`);

  let parsed: GazetteerSnapshotManifest;
  try {
    parsed = JSON.parse(raw) as GazetteerSnapshotManifest;
  } catch {
    throw new Error(`Snapshot ${backupId} has an invalid JSON manifest`);
  }
  if (
    parsed.schemaVersion !== 1 ||
    parsed.backupId !== backupId ||
    parsed.noCredentials !== true ||
    !Array.isArray(parsed.tables) ||
    !parsed.refineRules
  ) {
    throw new Error(`Snapshot ${backupId} has an unsupported or unsafe manifest`);
  }
  for (const table of GAZETTEER_SYNC_TABLES) {
    if (!parsed.tables.some((entry) => entry.table === table)) {
      throw new Error(`Snapshot ${backupId} is missing ${table}`);
    }
  }
  if (parsed.tables.length !== GAZETTEER_SYNC_TABLES.length) {
    throw new Error(`Snapshot ${backupId} contains unexpected tables`);
  }
  return parsed;
}

function verifyFiles(snapshotDirectory: string, manifest: GazetteerSnapshotManifest): RowCounts {
  const rows = {} as RowCounts;
  for (const entry of manifest.tables) {
    if (!isGazetteerSyncTable(entry.table)) {
      throw new Error(`Snapshot contains unknown table ${entry.table}`);
    }
    if (entry.file !== GAZETTEER_SYNC_FILES[entry.table]) {
      throw new Error(`Unexpected file name for ${entry.table}: ${entry.file}`);
    }
    if (path.basename(entry.file) !== entry.file || entry.file.includes("..")) {
      throw new Error(`Unsafe file path in snapshot manifest: ${entry.file}`);
    }
    if (
      !Array.isArray(entry.columns) ||
      entry.columns.length !== GAZETTEER_SYNC_COLUMNS[entry.table].length ||
      entry.columns.some((column, index) => column !== GAZETTEER_SYNC_COLUMNS[entry.table][index])
    ) {
      throw new Error(`Column allowlist mismatch for ${entry.table}`);
    }
    const filePath = path.join(snapshotDirectory, entry.file);
    if (!fs.existsSync(filePath)) throw new Error(`Snapshot file is missing: ${entry.file}`);
    const content = fs.readFileSync(filePath);
    const hash = createHash("sha256").update(content).digest("hex");
    if (hash !== entry.sha256 || content.length !== entry.bytes) {
      throw new Error(`Snapshot file checksum or size mismatch: ${entry.file}`);
    }
    if (!Number.isFinite(entry.rows) || entry.rows < 0) {
      throw new Error(`Invalid row count in manifest for ${entry.table}`);
    }
    rows[entry.table] = entry.rows;
  }
  return rows;
}

function hostOf(raw: string): string | null {
  if (!raw.trim()) return null;
  try {
    return new URL(raw).hostname || null;
  } catch {
    return null;
  }
}

function databaseOf(raw: string): string | null {
  if (!raw.trim()) return null;
  try {
    const parsed = new URL(raw);
    return parsed.pathname.length > 1 ? decodeURIComponent(parsed.pathname.slice(1)) : null;
  } catch {
    return null;
  }
}

function relativeToWorkspace(target: string): string {
  const relative = path.relative(process.cwd(), path.resolve(target));
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative)
    ? relative
    : "<outside-workspace>";
}
