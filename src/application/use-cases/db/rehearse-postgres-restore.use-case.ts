import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import type {
  PostgresRestoreReport,
} from "../../../domain/entities/postgres-restore.entity";
import type {
  PostgresBackupMetadata,
} from "../../../domain/entities/postgres-backup.entity";
import type { ICommandRunner } from "../../../domain/interfaces/postgres-backup.interface";
import {
  backupDirectory,
  backupFileFingerprint,
  formatUtcTimestamp,
  parsePostgresUrl,
  publicBackupError,
  redactBackupOutput,
  relativeBackupDirectory,
  writeJsonOnce,
} from "../../../infrastructure/database/backup";
import {
  assertIsolatedRestoreTarget,
  buildPgRestoreCommandSpec,
  buildPgVerificationCommandSpec,
  createRestoreReport,
  parseVerificationTableCount,
  restoreReportFilename,
} from "../../../infrastructure/database/restore";

export interface RehearsePostgresRestoreOptions {
  root: string;
  backupId: string;
  targetUrl: string;
  protectedUrl: string;
  execute: boolean;
  confirmIsolated: boolean;
  commandRunner: ICommandRunner;
  attemptId?: string;
  minTables?: number;
  timeoutMs?: number;
  now?: () => Date;
}

export interface RehearsePostgresRestoreResult {
  report: PostgresRestoreReport;
  reportPath: string | null;
  relativeReportPath: string | null;
}

type BackupInspection =
  | { valid: true; metadata: PostgresBackupMetadata; sizeBytes: number; sha256: string }
  | { valid: false; issues: string[] };

/** Restores a verified backup to an explicitly isolated target and checks it. */
export class RehearsePostgresRestoreUseCase {
  private readonly now: () => Date;
  private readonly minTables: number;
  private readonly timeoutMs: number;

  constructor(private readonly options: RehearsePostgresRestoreOptions) {
    if (!options.root.trim()) throw new Error("PostgreSQL restore root is required");
    if (!options.backupId.trim()) throw new Error("Restore backup ID is required");
    if (!options.targetUrl.trim()) throw new Error("Isolated restore target URL is required");
    this.now = options.now ?? (() => new Date());
    this.minTables = options.minTables ?? 1;
    this.timeoutMs = options.timeoutMs ?? 600000;
  }

  async execute(): Promise<RehearsePostgresRestoreResult> {
    const now = this.now();
    const attemptId = this.options.attemptId ?? `${formatUtcTimestamp(now)}-${randomUUID().slice(0, 8)}`;
    const generatedAt = now.toISOString();
    const targetUrl = this.options.targetUrl.trim();
    const parsedTarget = parsePostgresUrl(targetUrl);
    const secrets = [parsedTarget.password, targetUrl, this.options.protectedUrl].filter(
      (value): value is string => Boolean(value),
    );

    if (this.options.execute) {
      assertIsolatedRestoreTarget({
        targetUrl,
        protectedUrl: this.options.protectedUrl,
        confirmIsolated: this.options.confirmIsolated,
      });
    }

    const relativeDirectory = relativeBackupDirectory(this.options.backupId);
    const backupPath = `${relativeDirectory}/backup.dump`;
    const metadataPath = `${relativeDirectory}/metadata.json`;
    const reportRelativePath = `${relativeDirectory}/${restoreReportFilename(attemptId)}`;

    if (!this.options.execute) {
      const report = createRestoreReport({
        backupId: this.options.backupId,
        attemptId,
        status: "dry_run",
        execute: false,
        backupPath,
        metadataPath,
        reportPath: null,
        minTables: this.minTables,
        generatedAt,
      });
      return { report, reportPath: null, relativeReportPath: null };
    }

    const directory = backupDirectory(this.options.root, this.options.backupId);
    const finalBackupPath = path.join(directory, "backup.dump");
    const finalMetadataPath = path.join(directory, "metadata.json");
    const finalReportPath = path.join(directory, restoreReportFilename(attemptId));

    const backup = await inspectBackup(finalBackupPath, finalMetadataPath);
    if (!backup.valid) {
      return this.fail({
        backupId: this.options.backupId,
        attemptId,
        backupPath,
        metadataPath,
        reportPath: reportRelativePath,
        reportAbsolutePath: finalReportPath,
        issues: backup.issues,
        generatedAt,
      });
    }

    let observedTableCount: number | null = null;
    try {
      const restoreSettings = assertIsolatedRestoreTarget({
        targetUrl,
        protectedUrl: this.options.protectedUrl,
        confirmIsolated: this.options.confirmIsolated,
      });
      const restoreSpec = buildPgRestoreCommandSpec(
        restoreSettings,
        finalBackupPath,
        this.timeoutMs,
      );
      const restoreResult = await this.options.commandRunner.run(restoreSpec);
      if (restoreResult.exitCode !== 0) {
        const detail = redactBackupOutput(
          restoreResult.stderr.trim() || restoreResult.stdout.trim(),
          secrets,
        );
        throw new Error(
          detail
            ? `pg_restore failed: ${detail}`
            : `pg_restore failed with exit code ${restoreResult.exitCode}`,
        );
      }

      const verifySpec = buildPgVerificationCommandSpec(restoreSettings, this.timeoutMs);
      const verifyResult = await this.options.commandRunner.run(verifySpec);
      if (verifyResult.exitCode !== 0) {
        const detail = redactBackupOutput(
          verifyResult.stderr.trim() || verifyResult.stdout.trim(),
          secrets,
        );
        throw new Error(
          detail
            ? `Post-restore verification failed: ${detail}`
            : `Post-restore verification failed with exit code ${verifyResult.exitCode}`,
        );
      }

      const tableCount = parseVerificationTableCount(verifyResult.stdout);
      observedTableCount = tableCount;
      if (tableCount === null || tableCount < this.minTables) {
        throw new Error(
          `Post-restore verification found ${tableCount ?? "no valid table count"}; minimum is ${this.minTables}`,
        );
      }

      const report = createRestoreReport({
        backupId: this.options.backupId,
        attemptId,
        status: "completed",
        execute: true,
        sourceChecksum: backup.sha256,
        sizeBytes: backup.sizeBytes,
        backupPath,
        metadataPath,
        reportPath: reportRelativePath,
        minTables: this.minTables,
        tableCount,
        generatedAt,
      });
      await writeJsonOnce(finalReportPath, report);
      return { report, reportPath: finalReportPath, relativeReportPath: reportRelativePath };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const issue = message.startsWith("pg_restore failed:") || message.startsWith("Post-restore verification")
        ? message
        : publicBackupError(err, secrets);
      return this.fail({
        backupId: this.options.backupId,
        attemptId,
        backupPath,
        metadataPath,
        reportPath: reportRelativePath,
        reportAbsolutePath: finalReportPath,
        sourceChecksum: backup.sha256,
        sizeBytes: backup.sizeBytes,
        tableCount: observedTableCount,
        issues: [issue],
        generatedAt,
      });
    }
  }

  private async fail(input: {
    backupId: string;
    attemptId: string;
    backupPath: string;
    metadataPath: string;
    reportPath: string;
    reportAbsolutePath: string;
    sourceChecksum?: string;
    sizeBytes?: number;
    tableCount?: number | null;
    issues: string[];
    generatedAt: string;
  }): Promise<RehearsePostgresRestoreResult> {
    const report = createRestoreReport({
      backupId: input.backupId,
      attemptId: input.attemptId,
      status: "failed",
      execute: true,
      sourceChecksum: input.sourceChecksum ?? null,
      sizeBytes: input.sizeBytes ?? null,
      backupPath: input.backupPath,
      metadataPath: input.metadataPath,
      reportPath: input.reportPath,
      minTables: this.minTables,
      tableCount: input.tableCount ?? null,
      issues: input.issues,
      generatedAt: input.generatedAt,
    });
    await writeJsonOnce(input.reportAbsolutePath, report);
    throw new Error(
      `PostgreSQL restore rehearsal failed (report: ${input.reportPath}): ${input.issues.join("; ")}`,
    );
  }
}

async function inspectBackup(
  backupPath: string,
  metadataPath: string,
): Promise<BackupInspection> {
  let metadata: Partial<PostgresBackupMetadata>;
  try {
    metadata = JSON.parse(await fs.promises.readFile(metadataPath, "utf8")) as Partial<PostgresBackupMetadata>;
  } catch {
    return { valid: false, issues: ["Backup metadata is missing or invalid"] };
  }
  if (
    metadata.schemaVersion !== 1 ||
    metadata.filename !== "backup.dump" ||
    typeof metadata.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/i.test(metadata.sha256) ||
    typeof metadata.sizeBytes !== "number" ||
    metadata.sizeBytes <= 0
  ) {
    return { valid: false, issues: ["Backup metadata is missing or invalid"] };
  }

  try {
    const fingerprint = await backupFileFingerprint(backupPath);
    if (
      fingerprint.sha256.toLowerCase() !== metadata.sha256.toLowerCase() ||
      fingerprint.sizeBytes !== metadata.sizeBytes
    ) {
      return { valid: false, issues: ["Backup does not match its metadata; refusing to restore"] };
    }
    return {
      valid: true,
      metadata: metadata as PostgresBackupMetadata,
      sizeBytes: fingerprint.sizeBytes,
      sha256: fingerprint.sha256,
    };
  } catch {
    return { valid: false, issues: ["Backup could not be verified; refusing to restore"] };
  }
}
