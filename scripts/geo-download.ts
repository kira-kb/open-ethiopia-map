import path from "path";

import { config } from "../src/infrastructure/config";
import {
  createGeoArchive,
  GeofabrikEthiopiaAdapter,
  GEOFABRIK_ETHIOPIA_DATASET_ID,
} from "../src/infrastructure/geodata";
import { StructuredLogger } from "../src/infrastructure/logging/structured.logger";

async function main(): Promise<void> {
  const logger = new StructuredLogger("geo-download", process.env.LOG_LEVEL ?? "info");
  const archive = createGeoArchive(logger);
  const adapter = new GeofabrikEthiopiaAdapter({
    archive,
    sourceUrl: config.geoSources.geofabrikEthiopia.url,
    logger,
  });

  const result = await adapter.download();
  const verification = result.manifest
    ? await archive.verifyDataset(result.manifest.datasetId, result.manifest.version)
    : null;

  console.log(
    JSON.stringify(
      {
        adapter: result.report.adapter,
        datasetId: result.report.datasetId,
        version: result.report.version,
        status: result.report.status,
        duplicate: result.report.duplicate,
        sourceUrl: result.report.sourceUrl,
        sizeBytes: result.report.sizeBytes,
        checksum: result.report.checksum,
        attempts: result.report.attempts,
        verification,
        report: path.relative(archive.rootPath, result.reportPath),
      },
      null,
      2,
    ),
  );

  if (result.report.status !== "duplicate" && (result.report.status !== "archived" || !verification?.valid)) {
    throw new Error("Geographic archive verification did not complete successfully");
  }
}

main().catch((err) => {
  console.error(
    JSON.stringify({
      timestamp: new Date().toISOString(),
      level: "error",
      context: "geo-download",
      message: "Geographic dataset download command failed",
      error: err instanceof Error ? err.message : String(err),
      datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
    }),
  );
  process.exitCode = 1;
});
