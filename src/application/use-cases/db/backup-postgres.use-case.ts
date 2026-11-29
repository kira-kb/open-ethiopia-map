import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import type {
  PostgresBackupMetadata,
  PostgresBackupReport,
} from "../../../domain/entities/postgres-backup.entity";
import type { ICommandRunner } from "../../../domain/interfaces/postgres-backup.interface";
import {
  backupDirectory,
  backupFileFingerprint,
  buildPgDumpCommandSpec,
  createBackupMetadata,
  createBackupReport,
  formatUtcTimestamp,
  linkOnce,
  parsePostgresUrl,
  publicBackupError,
  redactBackupOutput,
  relativeBackupDirectory,
  reportFilename,
  writeJsonOnce,
} from "../../../infrastructure/database/backup";

export interface BackupPostgresOptions {
  root: string;
  databaseUrl: string;
  databaseLabel: string;
  execute: boolean;
  commandRunner: ICommandRunner;
  backupId?: string;
  attemptId?: string;
  timeoutMs?: number;
  now?: () => Date;
}

export interface BackupPostgresResult {
  report: PostgresBackupReport;
  reportPath: string | null;
  relativeReportPath: string | null;
}

type ExistingBackupState =
  | { kind: "none" }
  | { kind: "valid"; sizeBytes: number; sha256: string }
  | { kind: "invalid"; issues: string[] };

/** Creates a pg_dump custom-format backup. A restore is never implied or performed. */
export class BackupPostgresUseCase {
  private readonly now: () => Date;
  private readonly timeoutMs: number;

  constructor(private readonly options: BackupPostgresOptions) {
    if (!options.root.trim()) throw new Error("PostgreSQL backup root is required");
    if (!options.databaseLabel.trim()) throw new Error("PostgreSQL backup label is required");
    this.now = options.now ?? (() => new Date());
    this.timeoutMs = options.timeoutMs ?? 300000;
  }

  async execute(): Promise<BackupPostgresResult> {
    const now = this.now();
    const backupId = this.options.backupId ?? formatUtcTimestamp(now);
    const attemptId =
      this.options.attemptId ?? `${formatUtcTimestamp(now)}-${randomUUID().slice(0, 8)}`;
    const generatedAt = now.toISOString();
    const databaseUrl = this.options.databaseUrl.trim();
    const settings = parsePostgresUrl(databaseUrl);
    const commandSpec = buildPgDumpCommandSpec(settings, "", this.timeoutMs);
    const envKeys = Object.keys(commandSpec.env);

    const relativeDirectory = relativeBackupDirectory(backupId);
    const outputPath = `${relativeDirectory}/backup.dump`;
    const metadataPath = `${relativeDirectory}/metadata.json`;
    const reportPath = `${relativeDirectory}/${reportFilename(attemptId)}`;

    if (!this.options.execute) {
      const report = createBackupReport({
        backupId,
        attemptId,
        status: "dry_run",
        execute: false,
        databaseLabel: this.options.databaseLabel,
        envKeys,
        outputPath,
        metadataPath,
        reportPath: null,
        notes: [
          "Dry-run mode: no database command was executed and no backup files were written.",
          "Execution requires MAP_DB_BACKUP_EXECUTE=true.",
          "Credentials and absolute filesystem paths are excluded from this report.",
          "This is a database backup only. No restore or recovery verification was performed.",
        ],
        generatedAt,
      });
      return { report, reportPath: null, relativeReportPath: null };
    }

    const directory = backupDirectory(this.options.root, backupId);
    const finalBackupPath = path.join(directory, "backup.dump");
    const finalMetadataPath = path.join(directory, "metadata.json");
    const finalReportPath = path.join(directory, reportFilename(attemptId));
    const secrets = [settings.password, databaseUrl].filter((value): value is string => Boolean(value));

    const existing = await inspectExisting(finalBackupPath, finalMetadataPath);
    if (existing.kind === "valid") {
      const report = createBackupReport({
        backupId,
        attemptId,
        status: "verified_existing",
        execute: true,
        databaseLabel: this.options.databaseLabel,
        envKeys,
        sizeBytes: existing.sizeBytes,
        sha256: existing.sha256,
        outputPath,
        metadataPath,
        reportPath,
        notes: [
          "Existing backup metadata and checksum matched; no new pg_dump command was executed.",
          "Credentials and absolute filesystem paths are excluded from this report.",
          "This is a database backup only. No restore or recovery verification was performed.",
        ],
        generatedAt,
      });
      await writeJsonOnce(finalReportPath, report);
      return { report, reportPath: finalReportPath, relativeReportPath: reportPath };
    }
    if (existing.kind === "invalid") {
      return this.fail({
        backupId,
        attemptId,
        envKeys,
        outputPath,
        metadataPath,
        reportPath,
        reportAbsolutePath: finalReportPath,
        issues: existing.issues,
        generatedAt,
      });
    }

    await fs.promises.mkdir(directory, { recursive: true });
    const tempPath = path.join(
      directory,
      `.backup.dump.${process.pid}.${randomUUID()}.part`,
    );
    let createdFinalBackup = false;
    let metadataWritten = false;

    try {
      const commandSpec = buildPgDumpCommandSpec(settings, tempPath, this.timeoutMs);
      const result = await this.options.commandRunner.run(commandSpec);
      if (result.exitCode !== 0) {
        const detail = redactBackupOutput(result.stderr.trim() || result.stdout.trim(), secrets);
        throw new Error(
          detail
            ? `pg_dump failed: ${detail}`
            : `pg_dump failed with exit code ${result.exitCode}`,
        );
      }

      const fingerprint = await backupFileFingerprint(tempPath);
      await linkOnce(tempPath, finalBackupPath);
      createdFinalBackup = true;
      await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);

      const metadata = createBackupMetadata({
        backupId,
        databaseLabel: this.options.databaseLabel,
        sizeBytes: fingerprint.sizeBytes,
        sha256: fingerprint.sha256,
        createdAt: generatedAt,
      });
      await writeJsonOnce(finalMetadataPath, metadata);
      metadataWritten = true;

      const report = createBackupReport({
        backupId,
        attemptId,
        status: "completed",
        execute: true,
        databaseLabel: this.options.databaseLabel,
        envKeys,
        sizeBytes: fingerprint.sizeBytes,
        sha256: fingerprint.sha256,
        outputPath,
        metadataPath,
        reportPath,
        generatedAt,
      });
      await writeJsonOnce(finalReportPath, report);
      return { report, reportPath: finalReportPath, relativeReportPath: reportPath };
    } catch (err) {
      await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
      if (createdFinalBackup && !metadataWritten) {
        await fs.promises.rm(finalBackupPath, { force: true }).catch(() => undefined);
      }

      const message = err instanceof Error ? err.message : String(err);
      const issue = message.startsWith("pg_dump failed:")
        ? message
        : publicBackupError(err, secrets);
      return this.fail({
        backupId,
        attemptId,
        envKeys,
        outputPath,
        metadataPath,
        reportPath,
        reportAbsolutePath: finalReportPath,
        issues: [issue],
        generatedAt,
      });
    }
  }

  private async fail(input: {
    backupId: string;
    attemptId: string;
    envKeys: string[];
    outputPath: string;
    metadataPath: string;
    reportPath: string;
    reportAbsolutePath: string;
    issues: string[];
    generatedAt: string;
  }): Promise<BackupPostgresResult> {
    const report = createBackupReport({
      backupId: input.backupId,
      attemptId: input.attemptId,
      status: "failed",
      execute: true,
      databaseLabel: this.options.databaseLabel,
      envKeys: input.envKeys,
      outputPath: input.outputPath,
      metadataPath: input.metadataPath,
      reportPath: input.reportPath,
      issues: input.issues,
      notes: [
        "Backup failed; existing backup artifacts were not overwritten.",
        "Credentials and absolute filesystem paths are excluded from this report.",
        "This is a database backup only. No restore or recovery verification was performed.",
      ],
      generatedAt: input.generatedAt,
    });
    await writeJsonOnce(input.reportAbsolutePath, report);
    throw new Error(
      `PostgreSQL backup failed (report: ${input.reportPath}): ${input.issues.join("; ")}`,
    );
  }
}

async function inspectExisting(
  backupPath: string,
  metadataPath: string,
): Promise<ExistingBackupState> {
  const backupExists = await fileExists(backupPath);
  const metadataExists = await fileExists(metadataPath);
  if (!backupExists && !metadataExists) return { kind: "none" };
  if (!backupExists || !metadataExists) {
    return {
      kind: "invalid",
      issues: ["Existing backup artifacts are incomplete; refusing to overwrite them"],
    };
  }

  let metadata: Partial<PostgresBackupMetadata>;
  try {
    metadata = JSON.parse(await fs.promises.readFile(metadataPath, "utf8")) as Partial<PostgresBackupMetadata>;
  } catch {
    return { kind: "invalid", issues: ["Existing backup metadata is invalid"] };
  }
  if (
    metadata.schemaVersion !== 1 ||
    metadata.filename !== "backup.dump" ||
    typeof metadata.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/i.test(metadata.sha256) ||
    typeof metadata.sizeBytes !== "number" ||
    metadata.sizeBytes <= 0
  ) {
    return { kind: "invalid", issues: ["Existing backup metadata is invalid"] };
  }

  try {
    const fingerprint = await backupFileFingerprint(backupPath);
    if (
      fingerprint.sha256.toLowerCase() !== metadata.sha256.toLowerCase() ||
      fingerprint.sizeBytes !== metadata.sizeBytes
    ) {
      return {
        kind: "invalid",
        issues: ["Existing backup does not match its metadata; refusing to overwrite it"],
      };
    }
    return {
      kind: "valid",
      sizeBytes: fingerprint.sizeBytes,
      sha256: fingerprint.sha256,
    };
  } catch {
    return {
      kind: "invalid",
      issues: ["Existing backup could not be verified; refusing to overwrite it"],
    };
  }
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    const stat = await fs.promises.stat(filePath);
    return stat.isFile();
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === "ENOENT") {
      return false;
    }
    throw err;
  }
}
