export type PortableBackupStatus = "dry_run" | "completed" | "failed";

export type PortableBackupDatabaseSource = "docker" | "url";

export interface PortableBackupEntry {
  path: string;
  sizeBytes: number;
  sha256: string;
}

export interface PortableBackupManifest {
  schemaVersion: 1;
  backupId: string;
  createdAt: string;
  bundleFilename: string;
  bundleSha256: null;
  bundleSizeBytes: null;
  includes: string[];
  exclusions: string[];
  files: PortableBackupEntry[];
  database: {
    path: "database/backup.dump";
    metadataPath: "database/metadata.json";
    sizeBytes: number;
    sha256: string;
  };
  notes: string[];
}

export interface PortableBackupRetention {
  keep: number;
  removedBundleIds: string[];
}

export interface PortableBackupReport {
  schemaVersion: 1;
  backupId: string;
  attemptId: string;
  status: PortableBackupStatus;
  execute: boolean;
  databaseSource: PortableBackupDatabaseSource;
  databaseLabel: string;
  bundlePath: string | null;
  checksumPath: string | null;
  manifestPath: string | null;
  reportPath: string | null;
  fileCount: number | null;
  bundleSha256: string | null;
  bundleSizeBytes: number | null;
  copiedToConfiguredDestination: boolean;
  retention: PortableBackupRetention;
  issues: string[];
  notes: string[];
  generatedAt: string;
}
