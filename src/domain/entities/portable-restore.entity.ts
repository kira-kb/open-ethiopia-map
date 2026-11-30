export type PortableRestoreStatus = "dry_run" | "completed" | "failed";

export type PortableRestoreDatabaseMode = "docker" | "url";

export interface PortableRestoreReport {
  schemaVersion: 1;
  backupId: string;
  attemptId: string;
  status: PortableRestoreStatus;
  execute: boolean;
  databaseMode: PortableRestoreDatabaseMode;
  bundlePath: string;
  manifestFileCount: number | null;
  copiedFileCount: number | null;
  preRestoreTableCount: number | null;
  postRestoreTableCount: number | null;
  osrmSeeded: boolean;
  reportPath: string | null;
  issues: string[];
  notes: string[];
  generatedAt: string;
}
