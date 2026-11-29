export type GeoArchiveFormat =
  | "osm.pbf"
  | "geojson"
  | "json"
  | "gpkg"
  | "shp"
  | "zip"
  | "tif"
  | "tiff"
  | "csv"
  | "parquet"
  | "pmtiles"
  | "unknown";

export type GeoDatasetStatus = "archived" | "quarantined";
export type GeoImportStatus = "pending" | "imported" | "failed" | "not_applicable";
export type GeoSecondaryCopyStatus = "not_applicable" | "pending" | "copied";

/**
 * File-based provenance record for one immutable source dataset version.
 * Large source files stay on disk; PostgreSQL references are added in a later phase.
 */
export interface GeoDatasetManifest {
  schemaVersion: 1;
  datasetId: string;
  version: string;
  category: string;
  source: string;
  sourceUrl: string;
  originalFilename: string;
  filename: string;
  format: GeoArchiveFormat;
  downloadedAt: string;
  sourcePublishedAt?: string;
  coverage?: string;
  license: string;
  licenseUrl?: string;
  attribution?: string;
  sizeBytes: number;
  checksumAlgorithm: "sha256";
  checksum: string;
  providerEtag?: string;
  status: GeoDatasetStatus;
  importStatus: GeoImportStatus;
  processingStatus?: string;
  importerVersion?: string;
  processingConfig?: Record<string, unknown>;
  databaseSchemaVersion?: string;
  secondaryCopyStatus: GeoSecondaryCopyStatus;
}

/** Metadata supplied by a download adapter before the file is archived. */
export interface GeoDatasetDescriptor {
  datasetId: string;
  version: string;
  category: string;
  source: string;
  sourceUrl: string;
  originalFilename: string;
  format: GeoArchiveFormat;
  license: string;
  licenseUrl?: string;
  attribution?: string;
  sourcePublishedAt?: string;
  coverage?: string;
  expectedSizeBytes?: number;
  expectedSha256?: string;
  expectedEtag?: string;
}

export interface GeoVerificationResult {
  valid: boolean;
  issues: string[];
  sha256?: string;
}

export interface GeoArchiveInventoryItem {
  manifest: GeoDatasetManifest;
  relativePath: string;
  valid: boolean;
  issues: string[];
}

export interface GeoDatasetDownloadReport {
  adapter: string;
  datasetId: string;
  version: string;
  sourceUrl: string;
  status: "archived" | "duplicate" | "failed";
  duplicate: boolean;
  http: {
    contentLength: number | null;
    etag: string | null;
    lastModified: string | null;
  };
  checksum: string;
  sizeBytes: number;
  generatedAt: string;
  attempts: number;
  notes: string[];
}

export interface GeoDownloadAdapterResult {
  manifest: GeoDatasetManifest | null;
  report: GeoDatasetDownloadReport;
  reportPath: string;
  duplicate: boolean;
}

export interface GeoStorageReport {
  root: string;
  archiveBytes: number;
  quarantineBytes: number;
  usedBytes: number;
  manifestCount: number;
  datasetCount: number;
  freeBytes: number;
  maxBytes: number;
  usagePercent: number;
  alert: boolean;
  rejectDownloads: boolean;
}
