import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import type {
  PortableBackupReport,
  PortableBackupEntry,
} from "../../../domain/entities/portable-backup.entity";
import type {
  CommandRunSpec,
  ICommandRunner,
} from "../../../domain/interfaces/postgres-backup.interface";
import {
  BackupPostgresUseCase,
} from "./backup-postgres.use-case";
import {
  backupDirectory,
  backupFileFingerprint,
  buildDockerCopyOutCommandSpec,
  buildDockerPgDumpCommandSpec,
  buildDockerRemoveCommandSpec,
  buildTarCreateCommandSpec,
  collectPortableFiles,
  copyPortableSources,
  createBackupMetadata,
  createBundleManifest,
  createPortableBackupReport,
  DEFAULT_PORTABLE_BACKUP_SOURCES,
  formatUtcTimestamp,
  linkOnce,
  parsePostgresUrl,
  portableDirectory,
  prunePortableBackups,
  publicBackupError,
  relativeBundlePath,
  relativeChecksumPath,
  relativePortableDirectory,
  relativeToWorkspace,
  writeJsonOnce,
  writeSha256Sidecar,
} from "../../../infrastructure/database/backup";
import { sha256File } from "../../../infrastructure/geodata/checksum";
import { safeSegment } from "../../../infrastructure/geodata/path-utils";

export interface BackupPortableOptions {
  workspaceRoot: string;
  root: string;
  databaseUrl: string;
  databaseLabel: string;
  mode: "docker" | "url";
  execute: boolean;
  commandRunner: ICommandRunner;
  backupId?: string;
  attemptId?: string;
  timeoutMs?: number;
  keep?: number;
  sources?: readonly string[];
  copyTo?: string;
  now?: () => Date;
}

export interface BackupPortableResult {
  report: PortableBackupReport;
  reportPath: string | null;
  bundlePath: string | null;
}

interface DatabaseFingerprint {
  sizeBytes: number;
  sha256: string;
}

/** Builds a checksum-verified, portable bundle without embedding credentials. */
export class BackupPortableUseCase {
  private readonly now: () => Date;
  private readonly timeoutMs: number;
  private readonly keep: number;
  private readonly sources: readonly string[];
  private readonly secrets: string[] = [];

  constructor(private readonly options: BackupPortableOptions) {
    if (!options.workspaceRoot.trim()) throw new Error("Workspace root is required");
    if (!options.root.trim()) throw new Error("Portable backup root is required");
    if (!options.databaseLabel.trim()) throw new Error("Database label is required");
    if (!["docker", "url"].includes(options.mode)) throw new Error("Invalid database backup mode");
    this.now = options.now ?? (() => new Date());
    this.timeoutMs = options.timeoutMs ?? 300000;
    this.keep = options.keep ?? 6;
    this.sources = options.sources?.length ? options.sources : DEFAULT_PORTABLE_BACKUP_SOURCES;
    if (options.mode === "url") {
      const databaseUrl = options.databaseUrl.trim();
      const settings = parsePostgresUrl(databaseUrl);
      if (settings.password) this.secrets.push(settings.password);
      this.secrets.push(databaseUrl);
    }
  }

  async execute(): Promise<BackupPortableResult> {
    const now = this.now();
    const backupId = this.options.backupId ?? formatUtcTimestamp(now);
    const attemptId =
      this.options.attemptId ?? `${formatUtcTimestamp(now)}-${randomUUID().slice(0, 8)}`;
    const generatedAt = now.toISOString();
    const relativeDirectory = relativePortableDirectory(backupId);
    const bundlePathRelative = relativeBundlePath(backupId);
    const checksumPathRelative = relativeChecksumPath(backupId);
    const manifestPathRelative = `${relativeDirectory}/manifest.json`;
    const reportPathRelative = `${relativeDirectory}/backup-report-${safeSegment(attemptId, "attemptId")}.json`;

    if (!this.options.execute) {
      return {
        report: createPortableBackupReport({
          backupId,
          attemptId,
          status: "dry_run",
          execute: false,
          databaseSource: this.options.mode,
          databaseLabel: this.options.databaseLabel,
          bundlePath: bundlePathRelative,
          checksumPath: checksumPathRelative,
          manifestPath: manifestPathRelative,
          reportPath: null,
          copiedToConfiguredDestination: false,
          retention: { keep: this.keep, removedBundleIds: [] },
          generatedAt,
        }),
        reportPath: null,
        bundlePath: null,
      };
    }

    const directory = portableDirectory(this.options.root, backupId);
    if (fs.existsSync(directory)) {
      throw new Error("Portable backup staging already exists; choose a new backupId");
    }

    const stagingRoot = path.join(directory, "bundle");
    const databaseDirectory = path.join(stagingRoot, "database");
    const bundlesDirectory = path.join(path.resolve(this.options.root), "bundles");
    const finalBundlePath = path.join(bundlesDirectory, `${safeSegment(backupId, "backupId")}.tar.gz`);
    const finalChecksumPath = `${finalBundlePath}.sha256`;
    const finalReportPath = path.join(directory, path.basename(reportPathRelative));
    const tempBundlePath = path.join(
      bundlesDirectory,
      `.${safeSegment(backupId, "backupId")}.${process.pid}.${randomUUID()}.tar.gz.part`,
    );

    await fs.promises.mkdir(databaseDirectory, { recursive: true });
    await fs.promises.mkdir(bundlesDirectory, { recursive: true });

    try {
      const database = await this.dumpDatabase(databaseDirectory, backupId, attemptId, generatedAt);
      const sourceFiles = await collectPortableFiles(this.options.workspaceRoot, this.sources);
      await copyPortableSources(sourceFiles, stagingRoot);

      const metadataFingerprint = await backupFileFingerprint(path.join(databaseDirectory, "metadata.json"));
      const databaseFiles: PortableBackupEntry[] = [
        {
          path: "database/backup.dump",
          sizeBytes: database.sizeBytes,
          sha256: database.sha256,
        },
        {
          path: "database/metadata.json",
          sizeBytes: metadataFingerprint.sizeBytes,
          sha256: metadataFingerprint.sha256,
        },
      ];
      const files = [
        ...sourceFiles.map((entry) => ({
          path: entry.path,
          sizeBytes: entry.sizeBytes,
          sha256: entry.sha256,
        })),
        ...databaseFiles,
      ].sort((a, b) => a.path.localeCompare(b.path));

      const manifest = createBundleManifest({
        backupId,
        createdAt: generatedAt,
        bundleFilename: path.basename(finalBundlePath),
        includes: this.sources,
        files,
        database,
      });
      await writeJsonOnce(path.join(stagingRoot, "manifest.json"), manifest);

      const tarSpec = buildTarCreateCommandSpec(
        stagingRoot,
        tempBundlePath,
        [...files.map((entry) => entry.path), "manifest.json"],
        this.timeoutMs,
      );
      await this.run(tarSpec);

      const bundleFingerprint = await backupFileFingerprint(tempBundlePath);
      await linkOnce(tempBundlePath, finalBundlePath);
      await fs.promises.rm(tempBundlePath, { force: true });
      await writeSha256Sidecar(finalBundlePath, bundleFingerprint.sha256);
      await writeJsonOnce(path.join(directory, "manifest.json"), manifest);

      const retention = await prunePortableBackups(this.options.root, this.keep, backupId);
      const copiedToConfiguredDestination = await this.copyToConfiguredDestination(finalBundlePath, finalChecksumPath);

      const report = createPortableBackupReport({
        backupId,
        attemptId,
        status: "completed",
        execute: true,
        databaseSource: this.options.mode,
        databaseLabel: this.options.databaseLabel,
        bundlePath: relativeToWorkspace(finalBundlePath, this.options.workspaceRoot),
        checksumPath: relativeToWorkspace(finalChecksumPath, this.options.workspaceRoot),
        manifestPath: manifestPathRelative,
        reportPath: reportPathRelative,
        fileCount: files.length,
        bundleSha256: bundleFingerprint.sha256,
        bundleSizeBytes: bundleFingerprint.sizeBytes,
        copiedToConfiguredDestination,
        retention,
        generatedAt,
      });
      await writeJsonOnce(finalReportPath, report);
      return { report, reportPath: finalReportPath, bundlePath: finalBundlePath };
    } catch (err) {
      await fs.promises.rm(tempBundlePath, { force: true }).catch(() => undefined);
      const issue = publicBackupError(err, this.secrets);
      const report = createPortableBackupReport({
        backupId,
        attemptId,
        status: "failed",
        execute: true,
        databaseSource: this.options.mode,
        databaseLabel: this.options.databaseLabel,
        bundlePath: bundlePathRelative,
        checksumPath: checksumPathRelative,
        manifestPath: manifestPathRelative,
        reportPath: reportPathRelative,
        copiedToConfiguredDestination: false,
        retention: { keep: this.keep, removedBundleIds: [] },
        issues: [issue],
        notes: [
          "Portable backup failed; no completed bundle was claimed.",
          "Credentials and absolute filesystem paths are excluded from this report.",
        ],
        generatedAt,
      });
      await writeJsonOnce(finalReportPath, report).catch(() => undefined);
      await fs.promises.rm(stagingRoot, { recursive: true, force: true }).catch(() => undefined);
      throw new Error(`Portable backup failed (report: ${reportPathRelative}): ${issue}`);
    }
  }

  private async dumpDatabase(
    databaseDirectory: string,
    backupId: string,
    attemptId: string,
    generatedAt: string,
  ): Promise<DatabaseFingerprint> {
    if (this.options.mode === "url") {
      const source = await new BackupPostgresUseCase({
        root: path.resolve(this.options.root),
        databaseUrl: this.options.databaseUrl,
        databaseLabel: this.options.databaseLabel,
        execute: true,
        commandRunner: this.options.commandRunner,
        backupId,
        attemptId: `${attemptId}-portable`,
        timeoutMs: this.timeoutMs,
        now: () => new Date(generatedAt),
      }).execute();
      if (source.report.status === "failed") {
        throw new Error(source.report.issues.join("; ") || "PostgreSQL backup failed");
      }
      const sourceDirectory = backupDirectory(this.options.root, backupId);
      await fs.promises.copyFile(
        path.join(sourceDirectory, "backup.dump"),
        path.join(databaseDirectory, "backup.dump"),
        fs.constants.COPYFILE_EXCL,
      );
      await fs.promises.copyFile(
        path.join(sourceDirectory, "metadata.json"),
        path.join(databaseDirectory, "metadata.json"),
        fs.constants.COPYFILE_EXCL,
      );
      return backupFileFingerprint(path.join(databaseDirectory, "backup.dump"));
    }

    const containerDumpPath = `/tmp/open-ethiopia-map-backup-${safeSegment(backupId, "backupId")}-${randomUUID().slice(0, 8)}.dump`;
    const hostTempPath = path.join(databaseDirectory, `.backup.dump.${randomUUID()}.part`);
    try {
      await this.run(buildDockerPgDumpCommandSpec(containerDumpPath, this.timeoutMs));
      await this.run(buildDockerCopyOutCommandSpec(containerDumpPath, hostTempPath, this.timeoutMs));
      const fingerprint = await backupFileFingerprint(hostTempPath);
      await linkOnce(hostTempPath, path.join(databaseDirectory, "backup.dump"));
      await fs.promises.rm(hostTempPath, { force: true });
      const metadata = createBackupMetadata({
        backupId,
        databaseLabel: this.options.databaseLabel,
        sizeBytes: fingerprint.sizeBytes,
        sha256: fingerprint.sha256,
        createdAt: generatedAt,
      });
      await writeJsonOnce(path.join(databaseDirectory, "metadata.json"), {
        ...metadata,
        notes: [
          ...metadata.notes,
          "pg_dump was invoked inside the map-postgres container through docker compose exec.",
          "No .env file or credential is stored in the portable bundle.",
        ],
      });
      return fingerprint;
    } finally {
      await fs.promises.rm(hostTempPath, { force: true }).catch(() => undefined);
      await this.run(buildDockerRemoveCommandSpec(containerDumpPath, this.timeoutMs)).catch(
        () => undefined,
      );
    }
  }

  private async copyToConfiguredDestination(bundlePath: string, checksumPath: string): Promise<boolean> {
    const destination = this.options.copyTo?.trim();
    if (!destination) return false;
    await fs.promises.mkdir(path.resolve(destination), { recursive: true });
    await fs.promises.copyFile(
      bundlePath,
      path.join(path.resolve(destination), path.basename(bundlePath)),
      fs.constants.COPYFILE_EXCL,
    );
    await fs.promises.copyFile(
      checksumPath,
      path.join(path.resolve(destination), path.basename(checksumPath)),
      fs.constants.COPYFILE_EXCL,
    );
    return true;
  }

  private async run(spec: CommandRunSpec): Promise<void> {
    const result = await this.options.commandRunner.run(spec);
    if (result.exitCode === 0) return;
    const detail = publicBackupError(
      new Error(result.stderr.trim() || result.stdout.trim() || "command failed"),
      this.secrets,
    );
    throw new Error(`${spec.command} failed: ${detail}`);
  }
}
