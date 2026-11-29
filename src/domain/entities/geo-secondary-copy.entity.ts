export type GeoSecondaryArtifactStatus = "copied" | "verified_existing" | "failed";
export type GeoSecondaryReplicationStatus = "completed" | "failed";

export interface GeoSecondaryArtifactCopy {
  relativePath: string;
  sizeBytes: number;
  sha256: string;
  status: GeoSecondaryArtifactStatus;
  issue?: string;
}

export interface GeoSecondaryCopyReport {
  schemaVersion: 1;
  datasetId: string;
  version: string;
  sourceChecksum: string;
  archiveVerified: boolean;
  status: GeoSecondaryReplicationStatus;
  copiedCount: number;
  verifiedExistingCount: number;
  failedCount: number;
  issues: string[];
  artifacts: GeoSecondaryArtifactCopy[];
  notes: string[];
  generatedAt: string;
}
