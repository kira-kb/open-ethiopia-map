import { createHash } from "crypto";
import fs from "fs";
import path from "path";

import {
  DEFAULT_GAZETTEER_REFINE_RULES,
  GAZETTEER_SYNC_COLUMNS,
  GAZETTEER_SYNC_EXCLUSIONS,
  GAZETTEER_SYNC_FILES,
  GAZETTEER_SYNC_NOTES,
  GAZETTEER_SYNC_TABLES,
  type GazetteerRefineRules,
  type GazetteerSnapshotManifest,
  type GazetteerSnapshotReport,
  type GazetteerSyncTable,
} from "../../../domain/entities/gazetteer-sync.entity";
import type { IGazetteerSnapshotGateway } from "../../../domain/interfaces/gazetteer-sync.interface";
import {
  buildCountSql,
  buildPlainSelectSql,
  buildRefinedPlaceSelectSql,
} from "../../../infrastructure/database/gazetteer-sync/gazetteer-sync-sql";

interface SnapshotGazetteerDependencies {
  root: string;
  gateway: IGazetteerSnapshotGateway;
  execute: boolean;
  backupId: string;
  sourceLabel: string;
  refineRules?: GazetteerRefineRules;
  now?: () => Date;
}

export class SnapshotGazetteerUseCase {
  constructor(private readonly deps: SnapshotGazetteerDependencies) {}

  async execute(): Promise<GazetteerSnapshotReport> {
    const backupId = validateBackupId(this.deps.backupId);
    const root = path.resolve(this.deps.root);
    const finalDirectory = path.join(root, backupId);
    const workDirectory = path.join(root, `${backupId}.partial`);
    const rules = this.deps.refineRules ?? DEFAULT_GAZETTEER_REFINE_RULES;
    const base = {
      schemaVersion: 1 as const,
      backupId,
      execute: this.deps.execute,
      root: relativeToWorkspace(root),
      manifestPath: null,
      checksumPath: null,
      sourceCounts: null,
    };

    if (!this.deps.execute) {
      return {
        ...base,
        status: "dry_run",
        tables: GAZETTEER_SYNC_TABLES.map((table) => ({
          table,
          file: GAZETTEER_SYNC_FILES[table],
          rows: 0,
          bytes: 0,
          sha256: "",
        })),
        notes: [
          ...Array.from(GAZETTEER_SYNC_NOTES),
          "Dry run: no database connection, export, manifest, or checksum was created.",
        ],
      };
    }

    if (fs.existsSync(finalDirectory)) {
      throw new Error(`Snapshot ${backupId} already exists; choose a new backup id`);
    }
    if (fs.existsSync(workDirectory)) {
      throw new Error(`Partial snapshot ${backupId}.partial already exists; inspect or remove it first`);
    }
    fs.mkdirSync(workDirectory, { recursive: true });

    try {
      const sourceCounts = await this.deps.gateway.countAll();
      const entries = [];
      for (const table of GAZETTEER_SYNC_TABLES) {
        const columns = GAZETTEER_SYNC_COLUMNS[table];
        const selectSql = table === "Place"
          ? buildRefinedPlaceSelectSql(rules, columns)
          : buildPlainSelectSql(table, columns);
        const result = await this.deps.gateway.exportCsv({
          table,
          columns,
          outputPath: path.join(workDirectory, GAZETTEER_SYNC_FILES[table]),
          selectSql,
          countSql: buildCountSql(selectSql),
        });
        entries.push({
          table,
          file: GAZETTEER_SYNC_FILES[table],
          columns,
          rows: result.rows,
          bytes: result.bytes,
          sha256: result.sha256,
          query: selectSql,
        });
      }

      const manifest: GazetteerSnapshotManifest = {
        schemaVersion: 1,
        backupId,
        createdAt: (this.deps.now?.() ?? new Date()).toISOString(),
        sourceLabel: this.deps.sourceLabel,
        sourceCounts,
        tables: entries,
        refineRules: rules,
        exclusions: Array.from(GAZETTEER_SYNC_EXCLUSIONS),
        notes: Array.from(GAZETTEER_SYNC_NOTES),
        noCredentials: true,
      };
      const manifestPath = path.join(workDirectory, "manifest.json");
      const rawManifest = `${JSON.stringify(manifest, null, 2)}\n`;
      fs.writeFileSync(manifestPath, rawManifest, { encoding: "utf8", flag: "wx" });
      const manifestSha256 = createHash("sha256").update(rawManifest).digest("hex");
      const checksumPath = path.join(workDirectory, "manifest.json.sha256");
      fs.writeFileSync(checksumPath, `${manifestSha256}  manifest.json\n`, {
        encoding: "utf8",
        flag: "wx",
      });

      fs.renameSync(workDirectory, finalDirectory);
      return {
        ...base,
        status: "completed",
        root: relativeToWorkspace(root),
        manifestPath: relativeToWorkspace(path.join(finalDirectory, "manifest.json")),
        checksumPath: relativeToWorkspace(path.join(finalDirectory, "manifest.json.sha256")),
        sourceCounts,
        tables: entries.map(({ table, file, rows, bytes, sha256 }) => ({
          table,
          file,
          rows,
          bytes,
          sha256,
        })),
        notes: Array.from(GAZETTEER_SYNC_NOTES),
      };
    } catch (error) {
      fs.rmSync(workDirectory, { recursive: true, force: true });
      throw error;
    }
  }
}

function validateBackupId(raw: string): string {
  const value = raw.trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,96}$/.test(value) || value.includes("..")) {
    throw new Error("Backup id must be a short filesystem-safe identifier without path traversal");
  }
  return value;
}

function relativeToWorkspace(target: string): string {
  const relative = path.relative(process.cwd(), path.resolve(target));
  return relative && !relative.startsWith("..") && !path.isAbsolute(relative)
    ? relative
    : "<outside-workspace>";
}
