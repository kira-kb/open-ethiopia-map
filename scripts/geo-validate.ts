import path from "path";

import {
  ADDIS_AREA_ID,
  ValidateAddisCoverageUseCase,
} from "../src/application/use-cases/geo/validate-addis-coverage.use-case";
import {
  ADDIS_ABABA_BBOX,
  coverageReportPath,
  createGeoArchive,
  GEOFABRIK_ETHIOPIA_DATASET_ID,
  PbfCoverageScanner,
} from "../src/infrastructure/geodata";
import { StructuredLogger } from "../src/infrastructure/logging/structured.logger";

async function main(): Promise<void> {
  const logger = new StructuredLogger("geo-validate", process.env.LOG_LEVEL ?? "info");
  const archive = createGeoArchive(logger);
  let version = process.argv[2] ?? process.env.MAP_GEO_VALIDATE_VERSION ?? "";

  try {
    if (!version) {
      const inventory = await archive.inventory();
      const candidates = inventory
        .filter((item) => item.manifest.datasetId === GEOFABRIK_ETHIOPIA_DATASET_ID && item.valid)
        .map((item) => item.manifest.version)
        .sort();
      const latest = candidates[candidates.length - 1];
      if (!latest) {
        throw new Error("No verified Geofabrik Ethiopia dataset is available for validation");
      }
      version = latest;
    }

    const useCase = new ValidateAddisCoverageUseCase({
      archive,
      scanner: new PbfCoverageScanner(),
      datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
      version,
      bbox: ADDIS_ABABA_BBOX,
    });
    const result = await useCase.execute();

    console.log(
      JSON.stringify(
        {
          datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
          version,
          valid: result.valid,
          areaName: result.report.areaName,
          bbox: result.report.bbox,
          archiveVerified: result.report.archiveVerified,
          stats: result.report.stats,
          issues: result.report.issues,
          samples: result.report.samples,
          dataset: result.relativeDatasetPath,
          report: result.relativeReportPath,
          scope: "area-specific evidence only; not a nationwide coverage claim",
        },
        null,
        2,
      ),
    );
  } catch (err) {
    const report = version
      ? path.relative(
          archive.rootPath,
          coverageReportPath(archive.rootPath, GEOFABRIK_ETHIOPIA_DATASET_ID, version, ADDIS_AREA_ID),
        )
      : null;
    console.error(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          level: "error",
          context: "geo-validate",
          message: "Addis Ababa coverage validation command failed",
          datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
          version: version || null,
          report,
          error: err instanceof Error ? err.message : String(err),
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      context: "geo-validate",
      message: "Addis Ababa coverage validation command failed unexpectedly",
      error: err instanceof Error ? err.message : String(err),
    }),
  );
  process.exitCode = 1;
});
