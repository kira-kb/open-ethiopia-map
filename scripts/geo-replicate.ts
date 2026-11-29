import path from "path";

import { ReplicateArchiveUseCase } from "../src/application/use-cases/geo/replicate-archive.use-case";
import { config } from "../src/infrastructure/config";
import {
  createGeoArchive,
  GEOFABRIK_ETHIOPIA_DATASET_ID,
  LocalSecondaryCopier,
  secondaryCopyReportPath,
} from "../src/infrastructure/geodata";
import { StructuredLogger } from "../src/infrastructure/logging/structured.logger";

async function main(): Promise<void> {
  const logger = new StructuredLogger("geo-replicate", process.env.LOG_LEVEL ?? "info");
  const archive = createGeoArchive(logger);
  let version = process.argv[2] ?? process.env.MAP_GEO_VALIDATE_VERSION ?? "";

  try {
    if (!config.geoSecondary.enabled || !config.geoSecondary.root) {
      throw new Error("MAP_GEO_SECONDARY_ROOT is not configured");
    }
    if (!version) {
      const inventory = await archive.inventory();
      const candidates = inventory
        .filter((item) => item.manifest.datasetId === GEOFABRIK_ETHIOPIA_DATASET_ID && item.valid)
        .map((item) => item.manifest.version)
        .sort();
      const latest = candidates[candidates.length - 1];
      if (!latest) {
        throw new Error("No verified Geofabrik Ethiopia dataset is available for replication");
      }
      version = latest;
    }

    const useCase = new ReplicateArchiveUseCase({
      archive,
      copier: new LocalSecondaryCopier(),
      destinationRoot: config.geoSecondary.root,
      datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
      version,
    });
    const result = await useCase.execute();

    console.log(
      JSON.stringify(
        {
          datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
          version,
          status: result.report.status,
          archiveVerified: result.report.archiveVerified,
          copiedCount: result.report.copiedCount,
          verifiedExistingCount: result.report.verifiedExistingCount,
          failedCount: result.report.failedCount,
          issues: result.report.issues,
          artifacts: result.report.artifacts.map((artifact) => ({
            relativePath: artifact.relativePath,
            status: artifact.status,
          })),
          report: result.relativeReportPath,
          destination: "configured-local-secondary-root",
          scope: "local secondary copy only; not an off-site backup and not a verified restore",
        },
        null,
        2,
      ),
    );
  } catch (err) {
    const report = version
      ? path.relative(
          archive.rootPath,
          secondaryCopyReportPath(archive.rootPath, GEOFABRIK_ETHIOPIA_DATASET_ID, version),
        )
      : null;
    console.error(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          level: "error",
          context: "geo-replicate",
          message: "Local secondary archive copy command failed",
          datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
          version: version || null,
          report,
          error: publicError(err),
        },
        null,
        2,
      ),
    );
    process.exitCode = 1;
  }
}

function publicError(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/\/Users\/\S+|\/private\/var\/\S+|\/data\/\S+/g, "<path>");
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      context: "geo-replicate",
      message: "Local secondary archive copy command failed unexpectedly",
      error: publicError(err),
    }),
  );
  process.exitCode = 1;
});
