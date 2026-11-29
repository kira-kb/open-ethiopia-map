import { ReconcileGazetteerUseCase } from "../src/application/use-cases/geo/reconcile-gazetteer.use-case";
import { config } from "../src/infrastructure/config";
import { closeDatabase, getSharedPgPool } from "../src/infrastructure/database/prisma.factory";
import { PgGazetteerReconciliationSink } from "../src/infrastructure/database/pg-gazetteer-reconciliation-sink";
import {
  loadGazetteerReconciliationInput,
  readGazetteerReconciliationReport,
} from "../src/infrastructure/geodata";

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

// Fixed, reviewed thresholds. Apply mode never reads overrides from the environment.
const THRESHOLDS = {
  linkedThreshold: 0.82,
  reviewThreshold: 0.55,
  maxLinkDistanceMeters: 25,
  maxReviewDistanceMeters: 250,
  maxConflictingScoreGap: 0.05,
} as const;

async function main(): Promise<void> {
  const inputPath = process.argv[2] ?? process.env.MAP_GAZETTEER_RECONCILE_INPUT ?? "";
  if (!inputPath) {
    throw new Error("Provide a JSON export path or set MAP_GAZETTEER_RECONCILE_INPUT");
  }

  const apply = envBool("MAP_GAZETTEER_RECONCILE_APPLY", false);
  const confirmApply = envBool("MAP_GAZETTEER_RECONCILE_CONFIRM_LOCAL", false);
  if (apply && !confirmApply) {
    throw new Error(
      "Applied reconciliation requires MAP_GAZETTEER_RECONCILE_CONFIRM_LOCAL=true for the explicitly authorized target",
    );
  }

  const maxRecords = envInt("MAP_GAZETTEER_RECONCILE_MAX_RECORDS", 500, 1, 5000);
  const maxComparisons = envInt("MAP_GAZETTEER_RECONCILE_MAX_COMPARISONS", 100000, 1, 1000000);
  const maxResults = envInt("MAP_GAZETTEER_RECONCILE_MAX_RESULTS", 200, 1, 1000);

  try {
    const loaded = await loadGazetteerReconciliationInput(inputPath, maxRecords);
    const baseline = apply
      ? await readGazetteerReconciliationReport(config.geoArchive.root, loaded.inputName)
      : undefined;
    const sink = apply ? new PgGazetteerReconciliationSink(getSharedPgPool()) : undefined;

    const useCase = new ReconcileGazetteerUseCase({
      root: config.geoArchive.root,
      inputName: loaded.inputName,
      existingRecords: loaded.file.existingRecords,
      incomingRecords: loaded.file.incomingRecords,
      failures: loaded.failures,
      inputTruncated: loaded.truncated,
      maxRecords,
      maxComparisons,
      maxResults,
      ...THRESHOLDS,
      apply,
      ...(sink ? { sink } : {}),
      ...(baseline ? { baseline } : {}),
    });
    const { report, relativeReportPath } = await useCase.execute();

    console.log(
      JSON.stringify(
        {
          status: report.status,
          input: report.inputName,
          config: report.config,
          progress: report.progress,
          failureCount: report.failures.length,
          resultCounts: {
            linked: report.progress.linked,
            review: report.progress.review,
            separate: report.progress.separate,
            conflicted: report.progress.conflicted,
          },
          reviewQueueCount: report.reviewQueue.length,
          resultsTruncated: report.resultsTruncated,
          applied: report.applied ?? null,
          report: relativeReportPath,
          scope: apply
            ? "bounded apply over a verified dry-run baseline; reversible ledger links and pending reviews only, no source-record mutation"
            : "bounded dry-run over an operator-supplied JSON export; no live database call, link application, or nationwide coverage claim",
        },
        null,
        2,
      ),
    );
    await closeDatabase();
  } catch (err) {
    console.error(
      JSON.stringify(
        {
          timestamp: new Date().toISOString(),
          level: "error",
          context: "geo-reconcile-gazetteer",
          message: apply ? "Gazetteer reconciliation apply failed" : "Gazetteer reconciliation dry-run failed",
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
      context: "geo-reconcile-gazetteer",
      message: "Gazetteer reconciliation command failed unexpectedly",
      error: publicError(err),
    }),
  );
  process.exitCode = 1;
});
