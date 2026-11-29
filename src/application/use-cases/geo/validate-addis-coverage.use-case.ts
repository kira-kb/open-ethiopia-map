import path from "path";

import type {
  GeoBoundingBox,
  GeoCoverageReport,
  GeoCoverageScanResult,
  GeoCoverageScanStats,
} from "../../../domain/entities/geo-coverage.entity";
import type { IGeoArchive } from "../../../domain/interfaces/geo-archive.interface";
import type { IGeoCoverageScanner } from "../../../domain/interfaces/geo-coverage-scanner.interface";
import { datasetDirectory } from "../../../infrastructure/geodata/manifest";
import { assertWithinRoot, safeFilename } from "../../../infrastructure/geodata/path-utils";
import { writeCoverageReport } from "../../../infrastructure/geodata/report";

export const ADDIS_AREA_ID = "addis-ababa";
export const ADDIS_AREA_NAME = "Addis Ababa";

export interface ValidateAddisCoverageOptions {
  archive: IGeoArchive;
  scanner: IGeoCoverageScanner;
  datasetId: string;
  version: string;
  bbox: GeoBoundingBox;
  now?: () => Date;
  writeReport?: (
    root: string,
    report: GeoCoverageReport,
    areaId: string,
  ) => Promise<string>;
}

export interface ValidateAddisCoverageResult {
  report: GeoCoverageReport;
  valid: boolean;
  reportPath: string;
  relativeReportPath: string;
  datasetPath: string;
  relativeDatasetPath: string;
}

/**
 * Validates one named area against one verified archived PBF dataset.
 * A successful result is area-specific evidence only; it is not a nationwide
 * coverage claim and performs no import, database write, or provider call.
 */
export class ValidateAddisCoverageUseCase {
  private readonly now: () => Date;
  private readonly writeReport: (
    root: string,
    report: GeoCoverageReport,
    areaId: string,
  ) => Promise<string>;

  constructor(private readonly options: ValidateAddisCoverageOptions) {
    this.now = options.now ?? (() => new Date());
    this.writeReport = options.writeReport ?? writeCoverageReport;
  }

  async execute(): Promise<ValidateAddisCoverageResult> {
    const { archive, datasetId, version, bbox, scanner } = this.options;
    const manifest = await archive.getManifest(datasetId, version);
    if (!manifest) throw new Error("Archived dataset manifest not found");

    const verification = await archive.verifyDataset(datasetId, version);
    const issues = [...verification.issues];
    if (manifest.format !== "osm.pbf") issues.push(`Unsupported coverage format: ${manifest.format}`);

    let scan: GeoCoverageScanResult = {
      stats: emptyStats(),
      issues: [],
      samples: [],
    };
    let datasetPath: string | null = null;

    if (verification.valid && manifest.format === "osm.pbf") {
      try {
        const directory = datasetDirectory(
          archive.rootPath,
          manifest.category,
          datasetId,
          version,
        );
        datasetPath = path.join(directory, safeFilename(manifest.filename));
        assertWithinRoot(archive.rootPath, datasetPath);
        scan = await scanner.scan(datasetPath, bbox);
        issues.push(...scan.issues);
        if (scan.stats.nodesInBoundingBox <= 0) {
          issues.push("No decodable OSM nodes found inside the Addis Ababa bounding box");
        }
        if (scan.stats.addisNameHits <= 0) {
          issues.push("No Addis Ababa name marker found in OSM string tables");
        }
      } catch (err) {
        issues.push(`PBF scan failed: ${errorMessage(err)}`);
      }
    }

    const valid = issues.length === 0;
    const report: GeoCoverageReport = {
      schemaVersion: 1,
      datasetId,
      version,
      source: manifest.source,
      sourceUrl: manifest.sourceUrl,
      checksum: manifest.checksum,
      archiveVerified: verification.valid,
      areaName: ADDIS_AREA_NAME,
      bbox,
      valid,
      issues,
      stats: scan.stats,
      samples: scan.samples,
      notes: [
        "Archive checksum and file format were verified before this scan.",
        "Dependency-free PBF inspection provides Addis Ababa presence evidence only; it is not a nationwide coverage claim.",
        "No import, database write, exposed API, or provider call was performed.",
      ],
      generatedAt: this.now().toISOString(),
    };

    const reportPath = await this.writeReport(archive.rootPath, report, ADDIS_AREA_ID);
    const relativeReportPath = path.relative(archive.rootPath, reportPath);
    const relativeDatasetPath = datasetPath ? path.relative(archive.rootPath, datasetPath) : "";

    if (!valid) {
      throw new Error(
        `Addis Ababa coverage validation failed: ${issues.join("; ")} (report: ${relativeReportPath})`,
      );
    }

    return {
      report,
      valid,
      reportPath,
      relativeReportPath,
      datasetPath: datasetPath ?? "",
      relativeDatasetPath,
    };
  }
}

function emptyStats(): GeoCoverageScanStats {
  return {
    blocksScanned: 0,
    blocksDecompressed: 0,
    stringTableEntries: 0,
    addisNameHits: 0,
    nodesDecoded: 0,
    nodesInBoundingBox: 0,
  };
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
