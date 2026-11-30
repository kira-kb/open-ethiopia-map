import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import type { PortableBackupManifest } from "../../../domain/entities/portable-backup.entity";
import type { PortableRestoreReport } from "../../../domain/entities/portable-restore.entity";
import type {
  CommandRunResult,
  CommandRunSpec,
  ICommandRunner,
} from "../../../domain/interfaces/postgres-backup.interface";
import {
  formatUtcTimestamp,
  isExcludedPortablePath,
  isSafePortablePath,
  parsePostgresUrl,
  parseSha256Sidecar,
  publicBackupError,
  relativeToWorkspace,
  writeJsonOnce,
} from "../../../infrastructure/database/backup";
import {
  buildDockerCopyInCommandSpec,
  buildDockerPgRestoreCommandSpec,
  buildDockerRemoveCommandSpec,
  buildDockerSeedOsrmCommandSpec,
  buildDockerTableCountCommandSpec,
  buildPgRestoreCommandSpec,
  buildPgVerificationCommandSpec,
  buildTarExtractCommandSpec,
  buildTarListCommandSpec,
  createPortableRestoreReport,
  parseVerificationTableCount,
  validateArchiveMembers,
  validatePortableManifest,
  verifyExtractedBundle,
} from "../../../infrastructure/database/restore";
import { sha256File } from "../../../infrastructure/geodata/checksum";
import { safeSegment } from "../../../infrastructure/geodata/path-utils";

export interface RestorePortableOptions {
  workspaceRoot: string;
  root: string;
  bundlePath: string;
  databaseUrl: string;
  protectedUrl: string;
  databaseName?: string;
  mode: "docker" | "url";
  execute: boolean;
  confirmFresh: boolean;
  allowReplace: boolean;
  commandRunner: ICommandRunner;
  backupId?: string;
  attemptId?: string;
  timeoutMs?: number;
  minTables?: number;
  osrmVolume?: string;
  skipOsrm?: boolean;
  now?: () => Date;
}

export interface RestorePortableResult {
  report: PortableRestoreReport;
  reportPath: string | null;
}

/** Verifies and restores a portable bundle into an explicitly confirmed fresh target. */
export class RestorePortableUseCase {
  private readonly now: () => Date;
  private readonly timeoutMs: number;
  private readonly minTables: number;
  private readonly secrets: string[] = [];

  constructor(private readonly options: RestorePortableOptions) {
    if (!options.workspaceRoot.trim()) throw new Error("Workspace root is required");
    if (!options.root.trim()) throw new Error("Portable restore root is required");
    if (!options.bundlePath.trim()) throw new Error("Portable backup bundle path is required");
    if (!["docker", "url"].includes(options.mode)) throw new Error("Invalid database restore mode");
    if (options.databaseName?.trim()) safeSegment(options.databaseName, "restore database name");
    this.now = options.now ?? (() => new Date());
    this.timeoutMs = options.timeoutMs ?? 600000;
    this.minTables = options.minTables ?? 1;
    if (options.mode === "url" && options.databaseUrl.trim()) {
      const settings = parsePostgresUrl(options.databaseUrl);
      if (settings.password) this.secrets.push(settings.password);
      this.secrets.push(options.databaseUrl);
    }
  }

  async execute(): Promise<RestorePortableResult> {
    const now = this.now();
    const restoreId = formatUtcTimestamp(now);
    const attemptId =
      this.options.attemptId ?? `${formatUtcTimestamp(now)}-${randomUUID().slice(0, 8)}`;
    const generatedAt = now.toISOString();
    const bundlePath = path.isAbsolute(this.options.bundlePath)
      ? path.resolve(this.options.bundlePath)
      : path.resolve(this.options.workspaceRoot, this.options.bundlePath);
    const bundleDisplayPath = relativeToWorkspace(bundlePath, this.options.workspaceRoot);
    const backupId =
      this.options.backupId ??
      safeSegment(
        path.basename(bundlePath).replace(/\.tar\.gz$/, "") || "unknown-backup",
        "backupId",
      );
    const reportDirectory = path.join(path.resolve(this.options.root), "restores", restoreId);
    const reportPathRelative = `restores/${restoreId}/restore-report-${safeSegment(attemptId, "attemptId")}.json`;
    const reportPath = path.join(reportDirectory, path.basename(reportPathRelative));
    const stagingRoot = path.join(reportDirectory, "bundle");

    if (!this.options.execute) {
      return {
        report: createPortableRestoreReport({
          backupId,
          attemptId,
          status: "dry_run",
          execute: false,
          databaseMode: this.options.mode,
          bundlePath: bundleDisplayPath,
          reportPath: null,
          generatedAt,
        }),
        reportPath: null,
      };
    }

    await fs.promises.mkdir(reportDirectory, { recursive: true });
    await fs.promises.mkdir(stagingRoot, { recursive: true });

    let manifestFileCount: number | null = null;
    let copiedFileCount: number | null = null;
    let preRestoreTableCount: number | null = null;
    let postRestoreTableCount: number | null = null;
    let osrmSeeded = false;

    try {
      if (!this.options.confirmFresh) {
        throw new Error("Fresh-VPS restore requires MAP_DATA_RESTORE_CONFIRM_FRESH=true");
      }
      await this.verifyBundleChecksum(bundlePath);

      const listed = await this.run(buildTarListCommandSpec(bundlePath, this.timeoutMs));
      validateArchiveMembers(listed.stdout);
      await this.run(buildTarExtractCommandSpec(bundlePath, stagingRoot, this.timeoutMs));

      const manifestPath = path.join(stagingRoot, "manifest.json");
      const manifest = validatePortableManifest(
        JSON.parse(await fs.promises.readFile(manifestPath, "utf8")) as unknown,
      );
      if (path.basename(bundlePath) !== manifest.bundleFilename) {
        throw new Error("Bundle filename does not match its manifest");
      }
      await verifyExtractedBundle(stagingRoot, manifest);
      manifestFileCount = manifest.files.length;

      copiedFileCount = await this.copyBundleFiles(stagingRoot, manifest);

      const containerDumpPath =
        `/tmp/open-ethiopia-map-restore-${safeSegment(manifest.backupId, "backupId")}-${randomUUID().slice(0, 8)}.dump`;
      if (this.options.mode === "docker") {
        try {
          preRestoreTableCount = await this.dockerTableCount();
          this.assertFreshTarget(preRestoreTableCount);
          await this.run(
            buildDockerCopyInCommandSpec(
              path.join(stagingRoot, manifest.database.path),
              containerDumpPath,
              this.timeoutMs,
            ),
          );
          await this.run(
            buildDockerPgRestoreCommandSpec(
              containerDumpPath,
              this.timeoutMs,
              this.options.databaseName,
            ),
          );
          postRestoreTableCount = await this.dockerTableCount();
        } finally {
          await this.run(buildDockerRemoveCommandSpec(containerDumpPath, this.timeoutMs)).catch(
            () => undefined,
          );
        }
      } else {
        const target = parsePostgresUrl(this.options.databaseUrl.trim());
        this.assertUrlTargetIsAllowed(target);
        preRestoreTableCount = await this.urlTableCount(target);
        this.assertFreshTarget(preRestoreTableCount);
        await this.run(
          buildPgRestoreCommandSpec(
            target,
            path.join(stagingRoot, manifest.database.path),
            this.timeoutMs,
          ),
        );
        postRestoreTableCount = await this.urlTableCount(target);
      }

      if (postRestoreTableCount === null || postRestoreTableCount < this.minTables) {
        throw new Error("Post-restore verification did not find the minimum table count");
      }

      if (!this.options.skipOsrm) {
        await this.seedOsrm(stagingRoot, manifest);
        osrmSeeded = true;
      }

      const report = createPortableRestoreReport({
        backupId: manifest.backupId,
        attemptId,
        status: "completed",
        execute: true,
        databaseMode: this.options.mode,
        bundlePath: bundleDisplayPath,
        manifestFileCount,
        copiedFileCount,
        preRestoreTableCount,
        postRestoreTableCount,
        osrmSeeded,
        reportPath: reportPathRelative,
        issues: [],
        notes: [
          ...(this.options.skipOsrm
            ? ["OSRM seeding was explicitly skipped; the graph must be built or restored separately."]
            : []),
          "Credentials and absolute filesystem paths are excluded from this report.",
          "Verification covers archive checksums, extracted file fingerprints, and table count only.",
        ],
        generatedAt,
      });
      await writeJsonOnce(reportPath, report);
      await fs.promises.rm(stagingRoot, { recursive: true, force: true }).catch(() => undefined);
      return { report, reportPath };
    } catch (err) {
      const issue = publicBackupError(err, this.secrets);
      const report = createPortableRestoreReport({
        backupId,
        attemptId,
        status: "failed",
        execute: true,
        databaseMode: this.options.mode,
        bundlePath: bundleDisplayPath,
        manifestFileCount,
        copiedFileCount,
        preRestoreTableCount,
        postRestoreTableCount,
        osrmSeeded,
        reportPath: reportPathRelative,
        issues: [issue],
        notes: [
          "Restore failed; do not assume the target database or filesystem is complete.",
          "Credentials and absolute filesystem paths are excluded from this report.",
        ],
        generatedAt,
      });
      await writeJsonOnce(reportPath, report).catch(() => undefined);
      throw new Error(`Portable restore failed (report: ${reportPathRelative}): ${issue}`);
    }
  }

  private async verifyBundleChecksum(bundlePath: string): Promise<void> {
    const sidecarPath = `${bundlePath}.sha256`;
    const expected = parseSha256Sidecar(await fs.promises.readFile(sidecarPath, "utf8"));
    if (!expected) throw new Error("Bundle checksum sidecar is invalid");
    const actual = await sha256File(bundlePath);
    if (actual.toLowerCase() !== expected.toLowerCase()) {
      throw new Error("Bundle checksum does not match its sidecar");
    }
  }

  private async dockerTableCount(): Promise<number> {
    const result = await this.run(
      buildDockerTableCountCommandSpec(this.timeoutMs, this.options.databaseName),
    );
    return this.parseTableCount(result);
  }

  private async urlTableCount(settings: ReturnType<typeof parsePostgresUrl>): Promise<number> {
    const result = await this.run(buildPgVerificationCommandSpec(settings, this.timeoutMs));
    return this.parseTableCount(result);
  }

  private parseTableCount(result: CommandRunResult): number {
    const count = parseVerificationTableCount(result.stdout);
    if (count === null) throw new Error("Could not parse database table count");
    return count;
  }

  private assertFreshTarget(tableCount: number): void {
    if (tableCount > 0 && !this.options.allowReplace) {
      throw new Error("Restore target is not empty; set MAP_DATA_RESTORE_ALLOW_REPLACE=true to replace it");
    }
  }

  private assertUrlTargetIsAllowed(target: ReturnType<typeof parsePostgresUrl>): void {
    if (!this.options.protectedUrl.trim() || this.options.allowReplace) return;
    const protectedSettings = parsePostgresUrl(this.options.protectedUrl);
    const same =
      target.host === protectedSettings.host &&
      target.port === protectedSettings.port &&
      target.database === protectedSettings.database;
    if (same) {
      throw new Error(
        "URL-mode restore target matches the configured application database; set MAP_DATA_RESTORE_ALLOW_REPLACE=true",
      );
    }
  }

  private async copyBundleFiles(
    stagingRoot: string,
    manifest: PortableBackupManifest,
  ): Promise<number> {
    let copied = 0;
    for (const entry of manifest.files) {
      const relative = entry.path;
      if (!isSafePortablePath(relative) || isExcludedPortablePath(relative)) {
        throw new Error(`Refusing to restore unsafe path: ${relative}`);
      }
      const targetBase = relative.startsWith("database/")
        ? path.resolve(this.options.root, "portable", manifest.backupId)
        : path.resolve(this.options.workspaceRoot);
      const destination = path.resolve(targetBase, relative);
      const relativeToBase = path.relative(targetBase, destination);
      if (relativeToBase.startsWith("..") || path.isAbsolute(relativeToBase)) {
        throw new Error(`Restore destination escapes its root: ${relative}`);
      }
      if (path.basename(destination) === ".env" || path.basename(destination).startsWith(".env.")) {
        throw new Error("Portable restore refuses to write .env files");
      }
      await fs.promises.mkdir(path.dirname(destination), { recursive: true });
      await fs.promises.copyFile(path.join(stagingRoot, relative), destination);
      copied += 1;
    }
    return copied;
  }

  private async seedOsrm(
    stagingRoot: string,
    manifest: PortableBackupManifest,
  ): Promise<void> {
    const pbf = manifest.files.find(
      (entry) => path.basename(entry.path).toLowerCase() === "ethiopia-latest.osm.pbf",
    );
    if (!pbf) throw new Error("Portable bundle does not contain the archived OSRM source PBF");
    const sourceDirectory = path.dirname(path.join(stagingRoot, pbf.path));
    await this.run(
      buildDockerSeedOsrmCommandSpec(
        this.options.osrmVolume || "open-ethiopia-map_osrm_data",
        sourceDirectory,
        path.basename(pbf.path),
        this.timeoutMs,
      ),
    );
  }

  private async run(spec: CommandRunSpec): Promise<CommandRunResult> {
    const result = await this.options.commandRunner.run(spec);
    if (result.exitCode === 0) return result;
    const detail = publicBackupError(
      new Error(result.stderr.trim() || result.stdout.trim() || "command failed"),
      this.secrets,
    );
    throw new Error(`${spec.command} failed: ${detail}`);
  }
}
