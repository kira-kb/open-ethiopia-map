import type { PostgresRestoreReport } from "../../../domain/entities/postgres-restore.entity";
import type {
  CommandRunSpec,
  PostgresConnectionSettings,
} from "../../../domain/interfaces/postgres-backup.interface";
import {
  buildPgEnvironment,
  parsePostgresUrl,
} from "../backup";
import { safeSegment } from "../../geodata/path-utils";

export const PG_RESTORE_COMMAND = "pg_restore";
export const PG_VERIFY_COMMAND = "psql";
export const RESTORE_PUBLIC_OPTIONS = [
  "--format=custom",
  "--clean",
  "--if-exists",
  "--no-owner",
  "--no-privileges",
  "--exit-on-error",
] as const;
export const RESTORE_VERIFY_SQL =
  "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public';";

export interface RestoreTargetCheck {
  targetUrl: string;
  protectedUrl: string;
  confirmIsolated: boolean;
}

export function assertIsolatedRestoreTarget(input: RestoreTargetCheck): PostgresConnectionSettings {
  const target = parsePostgresUrl(input.targetUrl);
  if (!input.confirmIsolated) {
    throw new Error("Restore rehearsal requires explicit isolated-target confirmation");
  }
  if (!input.protectedUrl.trim()) {
    throw new Error("A protected database URL is required to verify restore isolation");
  }

  let protectedSettings: PostgresConnectionSettings;
  try {
    protectedSettings = parsePostgresUrl(input.protectedUrl);
  } catch {
    throw new Error("Protected database URL is invalid; cannot verify restore isolation");
  }

  const sameEndpoint =
    target.host === protectedSettings.host &&
    target.port === protectedSettings.port &&
    target.database === protectedSettings.database;
  if (sameEndpoint) {
    throw new Error("Restore target must be isolated from the production database");
  }
  return target;
}

export function buildPgRestoreCommandSpec(
  settings: PostgresConnectionSettings,
  backupPath: string,
  timeoutMs: number,
): CommandRunSpec {
  if (!backupPath.trim()) throw new Error("Backup dump path is required for pg_restore");
  return {
    command: PG_RESTORE_COMMAND,
    args: [...RESTORE_PUBLIC_OPTIONS, `--dbname=${settings.database}`, backupPath],
    env: buildPgEnvironment(settings, "open-ethiopia-map-restore-rehearsal"),
    timeoutMs,
  };
}

export function buildPgVerificationCommandSpec(
  settings: PostgresConnectionSettings,
  timeoutMs: number,
): CommandRunSpec {
  return {
    command: PG_VERIFY_COMMAND,
    args: [
      "--no-psqlrc",
      "--tuples-only",
      "--no-align",
      "--set=ON_ERROR_STOP=1",
      "--command",
      RESTORE_VERIFY_SQL,
    ],
    env: buildPgEnvironment(settings, "open-ethiopia-map-restore-verify"),
    timeoutMs,
  };
}

export function restoreReportFilename(attemptId: string): string {
  return `restore-report-${safeSegment(attemptId, "attemptId")}.json`;
}

export function parseVerificationTableCount(output: string): number | null {
  const match = output.trim().match(/(\d+)\s*$/);
  return match ? Number(match[1]) : null;
}

export function createRestoreReport(input: {
  backupId: string;
  attemptId: string;
  status: PostgresRestoreReport["status"];
  execute: boolean;
  sourceChecksum?: string | null;
  sizeBytes?: number | null;
  backupPath: string;
  metadataPath: string;
  reportPath?: string | null;
  minTables: number;
  tableCount?: number | null;
  issues?: string[];
  notes?: string[];
  generatedAt: string;
}): PostgresRestoreReport {
  return {
    schemaVersion: 1,
    backupId: safeSegment(input.backupId, "backupId"),
    attemptId: safeSegment(input.attemptId, "attemptId"),
    status: input.status,
    execute: input.execute,
    format: "custom",
    sourceChecksum: input.sourceChecksum ?? null,
    sizeBytes: input.sizeBytes ?? null,
    backupPath: input.backupPath,
    metadataPath: input.metadataPath,
    reportPath: input.reportPath ?? null,
    verification: {
      minTables: input.minTables,
      tableCount: input.tableCount ?? null,
    },
    restoreVerified: input.status === "completed",
    issues: input.issues ?? [],
    notes: input.notes ?? restoreNotes(input),
    generatedAt: input.generatedAt,
  };
}

function restoreNotes(input: { status: PostgresRestoreReport["status"]; execute: boolean }): string[] {
  if (!input.execute) {
    return [
      "Dry-run mode: no pg_restore or psql command was executed and no target database was modified.",
      "Credentials and absolute filesystem paths are excluded from this report.",
      "No restore or recovery verification was performed.",
    ];
  }
  if (input.status === "completed") {
    return [
      "pg_restore and a post-restore table-count query succeeded against the explicitly configured isolated target.",
      "Credentials and absolute filesystem paths are excluded from this report.",
      "This result applies only to the rehearsal target and is not a production recovery claim.",
    ];
  }
  return [
    "Restore rehearsal failed; no verified recovery is claimed.",
    "Credentials and absolute filesystem paths are excluded from this report.",
    "No production database was used as a rehearsal target.",
  ];
}
