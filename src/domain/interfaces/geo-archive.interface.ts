import type {
  GeoArchiveInventoryItem,
  GeoDatasetDescriptor,
  GeoDatasetManifest,
  GeoStorageReport,
  GeoVerificationResult,
} from "../entities/geo-dataset.entity";

export interface IGeoArchive {
  readonly rootPath: string;
  initialize(): Promise<void>;
  ingestUrl(input: GeoDatasetDescriptor): Promise<GeoDatasetManifest>;
  getManifest(datasetId: string, version: string): Promise<GeoDatasetManifest | null>;
  verifyDataset(datasetId: string, version: string): Promise<GeoVerificationResult>;
  inventory(): Promise<GeoArchiveInventoryItem[]>;
  storageReport(): Promise<GeoStorageReport>;
}
