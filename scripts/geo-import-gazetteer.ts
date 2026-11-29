import path from "path";

import { ImportGazetteerUseCase } from "../src/application/use-cases/geo/import-gazetteer.use-case";
import {
  gazetteerBoundingBoxKey,
  normalizeGazetteerBoundingBox,
  type GazetteerImportBoundingBox,
} from "../src/domain/entities/gazetteer-import.entity";
import { config } from "../src/infrastructure/config";
import { closeDatabase, getSharedPgPool } from "../src/infrastructure/database/prisma.factory";
import { PgGazetteerImportSink } from "../src/infrastructure/database/pg-gazetteer-import-sink";
import {
  createGeoArchive,
  GEOFABRIK_ETHIOPIA_DATASET_ID,
  PbfGazetteerReader,
} from "../src/infrastructure/geodata";
import { StructuredLogger } from "../src/infrastructure/logging/structured.logger";

function envInt(key: string, fallback: number, min: number, max: number): number {
  const raw = process.env[key];
  const parsed = raw ? Number.parseInt(raw, 10) : fallback;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

function envBool(key: string, fallback: boolean): boolean {
  const raw = process.env[key]?.trim().toLowerCase();
  if (!raw) return fallback;
  return raw === "1" || raw === "true" || raw === "yes";
}

/**
 * Optional geographic scope: minLatitude,minLongitude,maxLatitude,maxLongitude.
 * The order is explicit in reports so a bbox can never be silently transposed.
 */
function envBbox(key: string): GazetteerImportBoundingBox | undefined {
  const raw = process.env[key]?.trim();
  if (!raw) return undefined;
  const parts = raw.split(",").map((part) => part.trim());
  if (parts.length !== 4 || parts.some((part) => part.length === 0)) {
    throw new Error(`${key} must be minLatitude,minLongitude,maxLatitude,maxLongitude`);
  }
  const values = parts.map((part) => Number(part));
  if (values.some((value) => !Number.isFinite(value))) {
    throw new Error(`${key} coordinates must be finite numbers`);
  }
  return normalizeGazetteerBoundingBox({
    minLatitude: values[0],
    minLongitude: values[1],
    maxLatitude: values[2],
    maxLongitude: values[3],
  });
}

async function main(): Promise<void> {
  const logger = new StructuredLogger("geo-import-gazetteer", process.env.LOG_LEVEL ?? "info");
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
        throw new Error("No verified Geofabrik Ethiopia dataset is available for gazetteer import");
      }
      version = latest;
    }

    const apply = envBool("MAP_GAZETTEER_IMPORT_APPLY", false);
    const confirmApply = envBool("MAP_GAZETTEER_IMPORT_CONFIRM_LOCAL", false);
    if (apply && !confirmApply) {
      throw new Error(
        "Applied import requires MAP_GAZETTEER_IMPORT_CONFIRM_LOCAL=true for the explicitly authorized target",
      );
    }

    const batchSize = envInt("MAP_GAZETTEER_IMPORT_BATCH_SIZE", 100, 1, 1000);
    const maxBatches = envInt("MAP_GAZETTEER_IMPORT_MAX_BATCHES", 5, 1, 100);
    const maxRecords = Math.min(
      envInt("MAP_GAZETTEER_IMPORT_MAX_RECORDS", batchSize * maxBatches, 1, 100000),
      batchSize * maxBatches,
    );

    const bbox = envBbox("MAP_GAZETTEER_IMPORT_BBOX");
    const extractGeometry = envBool("MAP_GAZETTEER_IMPORT_EXTRACT_GEOMETRY", false);
    const geometryOnly = envBool("MAP_GAZETTEER_IMPORT_GEOMETRY_ONLY", false);
    const maxGeometryNodes = envInt("MAP_GAZETTEER_IMPORT_MAX_GEOMETRY_NODES", 2_000_000, 1, 20_000_000);
    // An explicit scope guard: geometry-only runs still need geometry enabled.
    if (geometryOnly && !extractGeometry) {
      throw new Error(
        "MAP_GAZETTEER_IMPORT_GEOMETRY_ONLY requires MAP_GAZETTEER_IMPORT_EXTRACT_GEOMETRY=true",
      );
    }

    const useCase = new ImportGazetteerUseCase({
      archive,
      reader: new PbfGazetteerReader(),
      datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
      version,
      dryRun: !apply,
      batchSize,
      maxBatches,
      maxRecords,
      maxConcurrency: config.import.maxConcurrency,
      ...(bbox ? { bbox } : {}),
      extractGeometry,
      geometryOnly,
      maxGeometryNodes,
      resume: envBool("MAP_GAZETTEER_IMPORT_RESUME", false),
      ...(apply ? { sink: new PgGazetteerImportSink(getSharedPgPool()) } : {}),
    });
    const result = await useCase.execute();
    const { report } = result;

    console.log(
      JSON.stringify(
        {
          datasetId: report.datasetId,
          version: report.version,
          status: report.status,
          importBatchId: report.importBatchId,
          datasetChecksum: report.datasetChecksum,
          archiveVerified: report.archiveVerified,
          config: report.config,
          progress: report.progress,
          batches: report.batches,
          failureCount: report.failures.length,
          parseFailureCount: report.progress.failureCount,
          incompleteGeometryCount: report.progress.objectsWithIncompleteGeometry ?? 0,
          duplicateCount: report.duplicates.length,
          applied: report.applied,
          resume: report.resume ?? null,
          dataset: result.relativeDatasetPath,
          report: result.relativeReportPath,
          bbox: bbox ? gazetteerBoundingBoxKey(bbox) : null,
          geometry: {
            extractGeometry: report.config.extractGeometry ?? false,
            geometryOnly: report.config.geometryOnly ?? false,
            maxGeometryNodes: report.config.maxGeometryNodes ?? 2_000_000,
          },
          scope: `${apply
            ? "bounded applied import from one archived dataset version into the explicitly confirmed target"
            : "bounded dry-run from one archived dataset version"}${bbox
            ? ` filtered by inclusive coordinate bbox ${gazetteerBoundingBoxKey(bbox)} (minLatitude,minLongitude,maxLatitude,maxLongitude)`
            : ""}; not a nationwide coverage claim${apply ? "" : " or database import"}`,
        },
        null,
        2,
      ),
    );
    await closeDatabase();
  } catch (err) {
    const report = version
      ? path.relative(
          archive.rootPath,
          path.join(
            "import-logs",
            `${GEOFABRIK_ETHIOPIA_DATASET_ID}-${version}-gazetteer-import-report.json`,
          ),
        )
      : null;
    console.error(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          level: "error",
          context: "geo-import-gazetteer",
          message: "Gazetteer import command failed",
          datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
          version: version || null,
          report,
          error: publicError(err),
        },
        null,
        2,
      ),
    );
    await closeDatabase().catch(() => undefined);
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
      context: "geo-import-gazetteer",
      message: "Gazetteer dry-run import command failed unexpectedly",
      error: publicError(err),
    }),
  );
  process.exitCode = 1;
});
