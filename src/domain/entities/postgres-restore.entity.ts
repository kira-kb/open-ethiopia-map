export type PostgresRestoreStatus = "dry_run" | "completed" | "failed";

export interface PostgresRestoreVerification {
  minTables: number;
  tableCount: number | null;
}

export interface PostgresRestoreReport {
  schemaVersion: 1;
  backupId: string;
  attemptId: string;
  status: PostgresRestoreStatus;
  execute: boolean;
  format: "custom";
  sourceChecksum: string | null;
  sizeBytes: number | null;
  backupPath: string;
  metadataPath: string;
  reportPath: string | null;
  verification: PostgresRestoreVerification;
  restoreVerified: boolean;
  issues: string[];
  notes: string[];
  generatedAt: string;
}
