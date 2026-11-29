export interface GeoBoundingBox {
  minLat: number;
  maxLat: number;
  minLon: number;
  maxLon: number;
}

export interface GeoCoverageScanStats {
  blocksScanned: number;
  blocksDecompressed: number;
  stringTableEntries: number;
  addisNameHits: number;
  nodesDecoded: number;
  nodesInBoundingBox: number;
}

export interface GeoCoverageScanResult {
  stats: GeoCoverageScanStats;
  issues: string[];
  samples: string[];
}

/** Area-specific validation evidence. One report must never become a nationwide coverage claim. */
export interface GeoCoverageReport {
  schemaVersion: 1;
  datasetId: string;
  version: string;
  source: string;
  sourceUrl: string;
  checksum: string;
  archiveVerified: boolean;
  areaName: string;
  bbox: GeoBoundingBox;
  valid: boolean;
  issues: string[];
  stats: GeoCoverageScanStats;
  samples: string[];
  notes: string[];
  generatedAt: string;
}
