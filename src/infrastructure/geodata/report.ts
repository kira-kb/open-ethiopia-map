import { createHash } from "crypto";
import fs from "fs/promises";
import path from "path";

import type { GeoCoverageReport } from "../../domain/entities/geo-coverage.entity";
import type {
  GazetteerImportCheckpoint,
  GazetteerImportReport,
} from "../../domain/entities/gazetteer-import.entity";
import type { GazetteerReconciliationReport } from "../../domain/entities/gazetteer-reconciliation.entity";
import type { GeoDatasetDownloadReport } from "../../domain/entities/geo-dataset.entity";
import type { GeoSecondaryCopyReport } from "../../domain/entities/geo-secondary-copy.entity";
import { writeJsonAtomic } from "./manifest";
import { safeSegment } from "./path-utils";

export function downloadReportPath(root: string, datasetId: string, version: string): string {
  return path.join(
    path.resolve(root),
    "import-logs",
    `${safeSegment(datasetId, "datasetId")}-${safeSegment(version, "version")}-download-report.json`,
  );
}

/** Writes the operator-facing provenance report without exposing an HTTP API. */
export async function writeDownloadReport(
  root: string,
  report: GeoDatasetDownloadReport,
): Promise<string> {
  const reportPath = downloadReportPath(root, report.datasetId, report.version);
  await writeJsonAtomic(reportPath, report);
  return reportPath;
}

export function coverageReportPath(
  root: string,
  datasetId: string,
  version: string,
  areaId: string,
): string {
  return path.join(
    path.resolve(root),
    "import-logs",
    `${safeSegment(datasetId, "datasetId")}-${safeSegment(version, "version")}-${safeSegment(areaId, "areaId")}-coverage-report.json`,
  );
}

/** Area-specific validation evidence; it must never be presented as nationwide coverage. */
export async function writeCoverageReport(
  root: string,
  report: GeoCoverageReport,
  areaId: string,
): Promise<string> {
  const reportPath = coverageReportPath(root, report.datasetId, report.version, areaId);
  await writeJsonAtomic(reportPath, report);
  return reportPath;
}

export function gazetteerImportReportPath(
  root: string,
  datasetId: string,
  version: string,
): string {
  return path.join(
    path.resolve(root),
    "import-logs",
    `${safeSegment(datasetId, "datasetId")}-${safeSegment(version, "version")}-gazetteer-import-report.json`,
  );
}

export function gazetteerImportCheckpointPath(
  root: string,
  datasetId: string,
  version: string,
): string {
  return path.join(
    path.resolve(root),
    "import-logs",
    `${safeSegment(datasetId, "datasetId")}-${safeSegment(version, "version")}-gazetteer-import-checkpoint.json`,
  );
}

/** Reads bounded resume evidence. A missing checkpoint is a fresh run. */
export async function readGazetteerImportCheckpoint(
  root: string,
  datasetId: string,
  version: string,
): Promise<GazetteerImportCheckpoint | null> {
  const checkpointPath = gazetteerImportCheckpointPath(root, datasetId, version);
  try {
    const raw = await fs.readFile(checkpointPath, "utf8");
    return JSON.parse(raw) as GazetteerImportCheckpoint;
  } catch (err) {
    if (
      typeof err === "object" &&
      err !== null &&
      "code" in err &&
      (err as { code?: string }).code === "ENOENT"
    ) {
      return null;
    }
    throw err;
  }
}

/** Writes resume evidence atomically; it never mutates the archived dataset. */
export async function writeGazetteerImportCheckpoint(
  root: string,
  checkpoint: GazetteerImportCheckpoint,
): Promise<string> {
  const checkpointPath = gazetteerImportCheckpointPath(
    root,
    checkpoint.datasetId,
    checkpoint.version,
  );
  await writeJsonAtomic(checkpointPath, checkpoint);
  return checkpointPath;
}

export function gazetteerReconciliationReportPath(
  root: string,
  inputName: string,
  status: GazetteerReconciliationReport["status"] = "dry_run",
): string {
  const stamp = createHash("sha256").update(inputName).digest("hex").slice(0, 12);
  const suffix = status === "applied" ? "-applied" : "";
  return path.join(
    path.resolve(root),
    "import-logs",
    `gazetteer-reconciliation-${safeSegment(stamp, "inputName")}${suffix}.json`,
  );
}

/**
 * Writes dry-run review evidence or an applied ledger report. The two statuses
 * use distinct filenames so an apply never overwrites the reviewed baseline.
 */
export async function writeGazetteerReconciliationReport(
  root: string,
  report: GazetteerReconciliationReport,
): Promise<string> {
  const reportPath = gazetteerReconciliationReportPath(root, report.inputName, report.status);
  await writeJsonAtomic(reportPath, report);
  return reportPath;
}

/** Reads the reviewed dry-run baseline required by the applied CLI. */
export async function readGazetteerReconciliationReport(
  root: string,
  inputName: string,
): Promise<GazetteerReconciliationReport> {
  const reportPath = gazetteerReconciliationReportPath(root, inputName, "dry_run");
  const raw = await fs.readFile(reportPath, "utf8");
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("Reconciliation baseline report is not valid JSON");
  }
  if (
    typeof parsed !== "object" ||
    parsed === null ||
    Array.isArray(parsed) ||
    (parsed as { schemaVersion?: unknown }).schemaVersion !== 1 ||
    (parsed as { status?: unknown }).status !== "dry_run" ||
    !Array.isArray((parsed as { results?: unknown }).results)
  ) {
    throw new Error("Reconciliation baseline report is missing or invalid");
  }
  return parsed as GazetteerReconciliationReport;
}

/** Bounded dry-run evidence; it is not a database import or recovery record. */
export async function writeGazetteerImportReport(
  root: string,
  report: GazetteerImportReport,
): Promise<string> {
  const reportPath = gazetteerImportReportPath(root, report.datasetId, report.version);
  await writeJsonAtomic(reportPath, report);
  return reportPath;
}

export function secondaryCopyReportPath(
  root: string,
  datasetId: string,
  version: string,
): string {
  return path.join(
    path.resolve(root),
    "import-logs",
    `${safeSegment(datasetId, "datasetId")}-${safeSegment(version, "version")}-secondary-copy-report.json`,
  );
}

/** Local replication evidence; it is not a verified off-site backup or restore. */
export async function writeSecondaryCopyReport(
  root: string,
  report: GeoSecondaryCopyReport,
): Promise<string> {
  const reportPath = secondaryCopyReportPath(root, report.datasetId, report.version);
  await writeJsonAtomic(reportPath, report);
  return reportPath;
}
