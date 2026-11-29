export type PostgresBackupStatus =
  | "dry_run"
  | "completed"
  | "verified_existing"
  | "failed";

export type PostgresBackupFormat = "custom";

export interface PostgresBackupMetadata {
  schemaVersion: 1;
  backupId: string;
  databaseLabel: string;
  format: PostgresBackupFormat;
  filename: "backup.dump";
  sizeBytes: number;
  sha256: string;
  createdAt: string;
  command: "pg_dump";
  options: string[];
  recoveryVerified: false;
  notes: string[];
}

export interface PostgresBackupReport {
  schemaVersion: 1;
  backupId: string;
  attemptId: string;
  status: PostgresBackupStatus;
  execute: boolean;
  databaseLabel: string;
  format: PostgresBackupFormat;
  command: "pg_dump";
  options: string[];
  envKeys: string[];
  sizeBytes: number | null;
  sha256: string | null;
  outputPath: string | null;
  metadataPath: string | null;
  reportPath: string | null;
  issues: string[];
  notes: string[];
  recoveryVerified: false;
  generatedAt: string;
}
