import type { GeoSecondaryCopyReport } from "../entities/geo-secondary-copy.entity";

export interface GeoSecondaryArtifactInput {
  relativePath: string;
  expectedSha256: string;
  sizeBytes: number;
}

export interface GeoSecondaryCopyInput {
  sourceRoot: string;
  destinationRoot: string;
  datasetId: string;
  version: string;
  sourceChecksum: string;
  archiveVerified: boolean;
  artifacts: GeoSecondaryArtifactInput[];
}

/** Copies verified archive artifacts to a separate local filesystem root. */
export interface IGeoSecondaryCopier {
  copy(input: GeoSecondaryCopyInput): Promise<GeoSecondaryCopyReport>;
}
