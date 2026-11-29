import type { GeoBoundingBox, GeoCoverageScanResult } from "../entities/geo-coverage.entity";

/** Dependency-free geographic content scanner used for area validation. */
export interface IGeoCoverageScanner {
  scan(filePath: string, bbox: GeoBoundingBox): Promise<GeoCoverageScanResult>;
}
