import path from "path";
import { createHash } from "crypto";

import {
  GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION,
  GAZETTEER_IMPORT_SCHEMA_VERSION,
  gazetteerBoundingBoxKey,
  normalizeGazetteerBoundingBox,
  type GazetteerImportAppliedCounts,
  type GazetteerImportBatchCheckpoint,
  type GazetteerImportBoundingBox,
  type GazetteerImportBatchSummary,
  type GazetteerImportCheckpoint,
  type GazetteerImportProvenance,
  type GazetteerImportReport,
  type GazetteerImportResumeInfo,
} from "../../../domain/entities/gazetteer-import.entity";
import type { IGeoArchive } from "../../../domain/interfaces/geo-archive.interface";
import type { IGazetteerImportSink } from "../../../domain/interfaces/gazetteer-import-sink.interface";
import type {
  IGazetteerRecordReader,
  GazetteerRecordReadResult,
} from "../../../domain/interfaces/gazetteer-record-reader.interface";
import { datasetDirectory } from "../../../infrastructure/geodata/manifest";
import { assertWithinRoot, safeFilename } from "../../../infrastructure/geodata/path-utils";
import {
  gazetteerImportReportPath,
  readGazetteerImportCheckpoint,
  writeGazetteerImportCheckpoint,
  writeGazetteerImportReport,
} from "../../../infrastructure/geodata/report";

export interface ImportGazetteerOptions {
  archive: IGeoArchive;
  reader: IGazetteerRecordReader;
  datasetId: string;
  version: string;
  dryRun?: boolean;
  batchSize?: number;
  maxBatches?: number;
  maxRecords?: number;
  maxConcurrency?: number;
  /** Optional inclusive coordinate filter for a bounded geographic subset. */
  bbox?: GazetteerImportBoundingBox;
  /** Opt-in named way/relation extraction with original geometry preserved. */
  extractGeometry?: boolean;
  /** Emit only way/relation candidates while still indexing node coordinates. */
  geometryOnly?: boolean;
  /** Bounded node-coordinate index used for way/relation geometry. */
  maxGeometryNodes?: number;
  sink?: IGazetteerImportSink;
  /** Opt-in replay of completed batches from a bounded checkpoint file. */
  resume?: boolean;
  now?: () => Date;
  writeReport?: (
    root: string,
    report: GazetteerImportReport,
  ) => Promise<string>;
  readCheckpoint?: (
    root: string,
    datasetId: string,
    version: string,
  ) => Promise<GazetteerImportCheckpoint | null>;
  writeCheckpoint?: (
    root: string,
    checkpoint: GazetteerImportCheckpoint,
  ) => Promise<string>;
}

export interface ImportGazetteerResult {
  report: GazetteerImportReport;
  reportPath: string;
  relativeReportPath: string;
  datasetPath: string;
  relativeDatasetPath: string;
}

/**
 * Verifies one archived dataset version and produces a bounded, provenance-rich
 * import plan. Dry-run is the default and the CLI never supplies a sink, so no
 * production database call is possible from the operator command.
 */
export class ImportGazetteerUseCase {
  private readonly dryRun: boolean;
  private readonly batchSize: number;
  private readonly maxBatches: number;
  private readonly maxRecords: number;
  private readonly maxConcurrency: number;
  private readonly bbox?: GazetteerImportBoundingBox;
  private readonly extractGeometry: boolean;
  private readonly geometryOnly: boolean;
  private readonly maxGeometryNodes: number;
  private readonly resume: boolean;
  private readonly now: () => Date;
  private readonly writeReport: (root: string, report: GazetteerImportReport) => Promise<string>;
  private readonly readCheckpoint: (
    root: string,
    datasetId: string,
    version: string,
  ) => Promise<GazetteerImportCheckpoint | null>;
  private readonly writeCheckpoint: (
    root: string,
    checkpoint: GazetteerImportCheckpoint,
  ) => Promise<string>;

  constructor(private readonly options: ImportGazetteerOptions) {
    this.dryRun = options.dryRun ?? true;
    this.batchSize = clamp(options.batchSize ?? 100, 1, 1000);
    this.maxBatches = clamp(options.maxBatches ?? 10, 1, 100);
    this.maxRecords = clamp(
      options.maxRecords ?? this.batchSize * this.maxBatches,
      1,
      this.batchSize * this.maxBatches,
    );
    // Sequential by default; callers may opt into a small bounded sink pool.
    this.maxConcurrency = clamp(options.maxConcurrency ?? 1, 1, 8);
    this.bbox = normalizeGazetteerBoundingBox(options.bbox);
    this.extractGeometry = options.extractGeometry ?? false;
    this.geometryOnly = this.extractGeometry && (options.geometryOnly ?? false);
    const requestedGeometryNodes = options.maxGeometryNodes ?? 2_000_000;
    this.maxGeometryNodes = Number.isFinite(requestedGeometryNodes)
      ? clamp(requestedGeometryNodes, 1, 20_000_000)
      : 2_000_000;
    this.resume = options.resume ?? false;
    this.now = options.now ?? (() => new Date());
    this.writeReport = options.writeReport ?? writeGazetteerImportReport;
    this.readCheckpoint = options.readCheckpoint ?? readGazetteerImportCheckpoint;
    this.writeCheckpoint = options.writeCheckpoint ?? writeGazetteerImportCheckpoint;
  }

  async execute(): Promise<ImportGazetteerResult> {
    const { archive, reader, datasetId, version } = this.options;
    const manifest = await archive.getManifest(datasetId, version);
    if (!manifest) throw new Error("Archived dataset manifest not found");
    if (manifest.format !== "osm.pbf") {
      throw new Error(`Unsupported gazetteer source format: ${manifest.format}`);
    }

    const verification = await archive.verifyDataset(datasetId, version);
    if (!verification.valid) {
      throw new Error(`Archived dataset verification failed: ${verification.issues.join("; ")}`);
    }

    if (!this.dryRun && !this.options.sink) {
      throw new Error("Apply mode requires an explicitly configured import sink");
    }

    const directory = datasetDirectory(archive.rootPath, manifest.category, datasetId, version);
    const datasetPath = path.join(directory, safeFilename(manifest.filename));
    assertWithinRoot(archive.rootPath, datasetPath);

    const provenance: GazetteerImportProvenance = {
      datasetId: manifest.datasetId,
      version: manifest.version,
      source: manifest.source,
      sourceUrl: manifest.sourceUrl,
      license: manifest.license,
      ...(manifest.licenseUrl ? { licenseUrl: manifest.licenseUrl } : {}),
      ...(manifest.attribution ? { attribution: manifest.attribution } : {}),
      checksum: manifest.checksum,
    };
    const mode = this.dryRun ? "dry_run" : "applied";
    const configSnapshot = {
      batchSize: this.batchSize,
      maxBatches: this.maxBatches,
      maxRecords: this.maxRecords,
      maxConcurrency: this.maxConcurrency,
      ...(this.bbox ? { bbox: { ...this.bbox } } : {}),
      extractGeometry: this.extractGeometry,
      geometryOnly: this.geometryOnly,
      maxGeometryNodes: this.maxGeometryNodes,
    };
    const importBatchId = stableHash(
      [
        manifest.datasetId,
        manifest.version,
        manifest.checksum,
        mode,
        this.batchSize,
        this.maxBatches,
        this.maxRecords,
        this.maxConcurrency,
        gazetteerBoundingBoxKey(this.bbox),
        this.extractGeometry ? "geometry" : "nodes",
        this.geometryOnly ? "ways-only" : "all-objects",
        this.maxGeometryNodes,
      ].join("|"),
    );

    let priorCheckpoint: GazetteerImportCheckpoint | null = null;
    if (this.resume) {
      priorCheckpoint = await this.readCheckpoint(archive.rootPath, datasetId, version);
      if (priorCheckpoint) {
        assertCheckpointMatches(priorCheckpoint, {
          datasetId: manifest.datasetId,
          version: manifest.version,
          checksum: manifest.checksum,
          importBatchId,
          dryRun: this.dryRun,
          config: configSnapshot,
        });
      }
    }

    const applied: GazetteerImportAppliedCounts = priorCheckpoint
      ? {
          ...priorCheckpoint.applied,
          sinkConfigured: !this.dryRun && Boolean(this.options.sink),
        }
      : {
          sinkConfigured: !this.dryRun && Boolean(this.options.sink),
          inserted: 0,
          skipped: 0,
          failed: 0,
        };
    const completedCheckpointBatches: GazetteerImportBatchCheckpoint[] = [
      ...(priorCheckpoint?.completedBatches ?? []),
    ];
    const batches: GazetteerImportBatchSummary[] = completedCheckpointBatches.map((batch) => ({
      batchNumber: batch.batchNumber,
      candidateCount: batch.candidateCount,
      firstSourceKey: batch.firstSourceKey,
      lastSourceKey: batch.lastSourceKey,
    }));
    const sinkQueue = createBoundedQueue(this.maxConcurrency);
    const sinkTasks: Promise<BoundedQueueResult>[] = [];
    const checkpointErrors: unknown[] = [];
    let checkpointChain: Promise<void> = Promise.resolve();
    let readResult: GazetteerRecordReadResult | null = null;
    let fatalError = "";

    const queueCheckpointWrite = (
      entry: GazetteerImportBatchCheckpoint,
      sinkTask?: Promise<BoundedQueueResult>,
    ): void => {
      if (!this.resume) return;
      checkpointChain = checkpointChain
        .then(async () => {
          if (sinkTask) {
            const sinkResult = await sinkTask;
            if (sinkResult.error) return;
          }
          completedCheckpointBatches.push(entry);
          await this.writeCheckpoint(archive.rootPath, {
            schemaVersion: GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION,
            kind: "gazetteer-import-checkpoint",
            datasetId: manifest.datasetId,
            version: manifest.version,
            datasetChecksum: manifest.checksum,
            importBatchId,
            dryRun: this.dryRun,
            config: configSnapshot,
            completedBatches: [...completedCheckpointBatches],
            candidatesCompleted: completedCheckpointBatches.reduce(
              (total, batch) => total + batch.candidateCount,
              0,
            ),
            applied: { ...applied },
            updatedAt: this.now().toISOString(),
          });
        })
        .catch((err) => {
          checkpointErrors.push(err);
        });
    };

    try {
      readResult = await reader.read({
        filePath: datasetPath,
        importBatchId,
        provenance,
        batchSize: this.batchSize,
        maxBatches: this.maxBatches,
        maxRecords: this.maxRecords,
        ...(this.bbox ? { bbox: { ...this.bbox } } : {}),
        extractGeometry: this.extractGeometry,
        geometryOnly: this.geometryOnly,
        maxGeometryNodes: this.maxGeometryNodes,
        ...(this.resume
          ? {
              resume: {
                completedBatches: priorCheckpoint?.completedBatches.length ?? 0,
                batchCheckpoints: (priorCheckpoint?.completedBatches ?? []).map((batch) => ({
                  batchNumber: batch.batchNumber,
                  lastSourceKey: batch.lastSourceKey,
                })),
              },
            }
          : {}),
        onBatch: async (batch) => {
          // Batch summaries stay in reader order regardless of sink concurrency.
          const summary: GazetteerImportBatchSummary = {
            batchNumber: batch.batchNumber,
            candidateCount: batch.candidates.length,
            firstSourceKey: batch.candidates[0]?.sourceKey ?? "",
            lastSourceKey: batch.candidates[batch.candidates.length - 1]?.sourceKey ?? "",
          };
          batches.push(summary);
          const checkpointEntry: GazetteerImportBatchCheckpoint = {
            batchNumber: summary.batchNumber,
            candidateCount: summary.candidateCount,
            firstSourceKey: summary.firstSourceKey,
            lastSourceKey: summary.lastSourceKey,
          };
          if (this.dryRun || !this.options.sink) {
            queueCheckpointWrite(checkpointEntry);
            return;
          }
          const sinkTask = sinkQueue.enqueue(async () => {
            const sinkResult = await this.options.sink!.applyBatch({ batch, provenance });
            applied.inserted += sinkResult.inserted;
            applied.skipped += sinkResult.skipped;
            applied.failed += sinkResult.failed;
          });
          sinkTasks.push(sinkTask);
          queueCheckpointWrite(checkpointEntry, sinkTask);
        },
      });
    } catch (err) {
      fatalError = err instanceof Error ? err.message : String(err);
    }

    if (sinkTasks.length > 0) {
      const results = await Promise.all(sinkTasks);
      const failure = results.find((result) => result.error !== undefined);
      if (failure?.error !== undefined && !fatalError) {
        fatalError = failure.error instanceof Error
          ? failure.error.message
          : String(failure.error);
      }
    }
    await checkpointChain;
    if (checkpointErrors.length > 0 && !fatalError) {
      const error = checkpointErrors[0];
      fatalError = error instanceof Error ? error.message : String(error);
    }

    const result = readResult ?? {
      progress: {
        blocksScanned: 0,
        blocksDecompressed: 0,
        primitiveGroupsScanned: 0,
        nodesScanned: 0,
        nodesWithNames: 0,
        candidatesQueued: 0,
        duplicatesSuppressed: 0,
        failureCount: 0,
        lastBlockNumber: 0,
        lastSourceKey: "",
        stoppedByLimit: false,
        resumedBatchesSkipped: 0,
        resumedCandidatesSkipped: 0,
        resumedDuplicatesSkipped: 0,
        resumedFailuresSkipped: 0,
      },
      failures: [],
      failuresTruncated: false,
      duplicates: [],
    };
    if (fatalError) {
      result.failures.push({ blockNumber: 0, reason: fatalError });
      result.progress.failureCount += 1;
    }

    const resumeInfo: GazetteerImportResumeInfo | undefined = this.resume
      ? {
          resumed: Boolean(priorCheckpoint),
          checkpointValidated: Boolean(priorCheckpoint),
          completedBatchesBeforeResume: priorCheckpoint?.completedBatches.length ?? 0,
          candidatesCompletedBeforeResume: priorCheckpoint?.candidatesCompleted ?? 0,
          skippedBatches: result.progress.resumedBatchesSkipped ?? 0,
          skippedCandidates: result.progress.resumedCandidatesSkipped ?? 0,
          skippedDuplicates: result.progress.resumedDuplicatesSkipped ?? 0,
          skippedFailures: result.progress.resumedFailuresSkipped ?? 0,
          noNewCandidates: result.progress.candidatesQueued === 0,
        }
      : undefined;

    const report: GazetteerImportReport = {
      schemaVersion: GAZETTEER_IMPORT_SCHEMA_VERSION,
      status: fatalError ? "dry_run" : this.dryRun ? "dry_run" : "applied",
      datasetId: manifest.datasetId,
      version: manifest.version,
      importBatchId,
      datasetChecksum: manifest.checksum,
      source: manifest.source,
      sourceUrl: manifest.sourceUrl,
      license: manifest.license,
      ...(manifest.attribution ? { attribution: manifest.attribution } : {}),
      archiveVerified: verification.valid,
      config: {
        batchSize: this.batchSize,
        maxBatches: this.maxBatches,
        maxRecords: this.maxRecords,
        maxConcurrency: this.maxConcurrency,
        ...(this.bbox ? { bbox: { ...this.bbox } } : {}),
        extractGeometry: this.extractGeometry,
        geometryOnly: this.geometryOnly,
        maxGeometryNodes: this.maxGeometryNodes,
      },
      progress: result.progress,
      batches,
      failures: result.failures,
      duplicates: result.duplicates,
      failuresTruncated: result.failuresTruncated,
      applied,
      ...(resumeInfo ? { resume: resumeInfo } : {}),
      notes: [
        "Archive checksum, format, and file location were verified before reading.",
        this.extractGeometry
          ? `Bounded named way/relation extraction from one archived OSM PBF version${this.geometryOnly ? " (node candidates suppressed)" : ""}; original geometry is preserved and Location coordinates are derived representative points. This is not a nationwide coverage claim.`
          : "Bounded node-only extraction from one archived OSM PBF version; this is not a nationwide coverage claim.",
        ...(this.bbox
          ? [
              `Inclusive coordinate filter applied: ${gazetteerBoundingBoxKey(this.bbox)} (minLatitude,minLongitude,maxLatitude,maxLongitude); it is a coordinate bbox, not an administrative boundary.`,
            ]
          : []),
        "Stable sourceKey and duplicateKey values support replay-safe upsert/skip when a sink is later wired.",
        "Apply-mode sink work is bounded by maxConcurrency and never reorders reported batches.",
        this.extractGeometry
          ? `Way/relation geometry is reconstructed from a bounded node index (${this.maxGeometryNodes} maximum); objects with unresolved members are skipped and counted, not collapsed into points.`
          : "Ways, relations, PostGIS geometry, and live database writes are deliberately out of scope.",
        this.extractGeometry
          ? "Relations are stored as GeometryCollections of resolved members; multipolygon ring assembly is deferred so inner rings are never dropped."
          : "",
        "The original archived dataset is never modified or deleted by import.",
        ...(resumeInfo
          ? [
              "Resume is replay-based: completed batches are validated against stable source keys and skipped without calling a sink.",
              "Resume progress counts only this segment; resume.candidatesCompletedBeforeResume records earlier work.",
            ]
          : []),
        this.dryRun
          ? "Dry-run only: no persistence sink was called."
          : "Apply mode used the explicitly injected sink; imported rows are reversible by deleting only rows with this importBatchId, and no reversal was performed.",
      ],
      generatedAt: this.now().toISOString(),
    };

    const reportPath = await this.writeReport(archive.rootPath, report);
    const relativeReportPath = path.relative(archive.rootPath, reportPath);
    const relativeDatasetPath = path.relative(archive.rootPath, datasetPath);

    if (fatalError) {
      throw new Error(`Gazetteer import failed: ${fatalError} (report: ${relativeReportPath})`);
    }
    const totalCandidates =
      report.progress.candidatesQueued + (priorCheckpoint?.candidatesCompleted ?? 0);
    if (totalCandidates === 0) {
      throw new Error(
        `Gazetteer import produced no named ${this.extractGeometry ? "way/relation" : "node"} candidates (report: ${relativeReportPath})`,
      );
    }

    return { report, reportPath, relativeReportPath, datasetPath, relativeDatasetPath };
  }
}

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.max(min, Math.min(max, Math.trunc(value)));
}

function sameBoundingBox(
  left?: GazetteerImportBoundingBox,
  right?: GazetteerImportBoundingBox,
): boolean {
  if (!left || !right) return left === right;
  return gazetteerBoundingBoxKey(left) === gazetteerBoundingBoxKey(right);
}

interface BoundedQueueResult {
  error?: unknown;
}

/** Small FIFO worker pool for optional sink batches; reader emission stays sequential. */
function createBoundedQueue(maxConcurrency: number) {
  const pending: Array<() => void> = [];
  let active = 0;

  const drain = (): void => {
    while (active < maxConcurrency && pending.length > 0) {
      const job = pending.shift()!;
      active++;
      job();
    }
  };

  return {
    enqueue(task: () => Promise<void>): Promise<BoundedQueueResult> {
      // Resolve with an error payload instead of rejecting so callers can attach
      // aggregation handlers after the reader finishes without unhandled rejections.
      return new Promise((resolve) => {
        pending.push(async () => {
          try {
            await task();
            resolve({});
          } catch (err) {
            resolve({ error: err });
          } finally {
            active--;
            drain();
          }
        });
        drain();
      });
    },
  };
}

function assertCheckpointMatches(
  checkpoint: GazetteerImportCheckpoint,
  expected: {
    datasetId: string;
    version: string;
    checksum: string;
    importBatchId: string;
    dryRun: boolean;
    config: GazetteerImportCheckpoint["config"];
  },
): void {
  const mismatch =
    checkpoint.schemaVersion !== GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION ||
    checkpoint.kind !== "gazetteer-import-checkpoint" ||
    checkpoint.datasetId !== expected.datasetId ||
    checkpoint.version !== expected.version ||
    checkpoint.datasetChecksum !== expected.checksum ||
    checkpoint.importBatchId !== expected.importBatchId ||
    checkpoint.dryRun !== expected.dryRun ||
    checkpoint.config.batchSize !== expected.config.batchSize ||
    checkpoint.config.maxBatches !== expected.config.maxBatches ||
    checkpoint.config.maxRecords !== expected.config.maxRecords ||
    checkpoint.config.maxConcurrency !== expected.config.maxConcurrency ||
    !sameBoundingBox(checkpoint.config.bbox, expected.config.bbox) ||
    Boolean(checkpoint.config.extractGeometry) !== expected.config.extractGeometry ||
    Boolean(checkpoint.config.geometryOnly) !== expected.config.geometryOnly ||
    (checkpoint.config.maxGeometryNodes === undefined
      ? 2_000_000
      : checkpoint.config.maxGeometryNodes) !== expected.config.maxGeometryNodes ||
    !Array.isArray(checkpoint.completedBatches) ||
    !Number.isSafeInteger(checkpoint.candidatesCompleted) ||
    checkpoint.candidatesCompleted < 0 ||
    !checkpoint.applied ||
    typeof checkpoint.applied.inserted !== "number" ||
    typeof checkpoint.applied.skipped !== "number" ||
    typeof checkpoint.applied.failed !== "number";

  if (mismatch) {
    throw new Error(
      "Gazetteer import checkpoint does not match dataset/config; remove it explicitly before resuming",
    );
  }

  let counted = 0;
  for (let index = 0; index < checkpoint.completedBatches.length; index += 1) {
    const batch = checkpoint.completedBatches[index];
    if (
      batch.batchNumber !== index + 1 ||
      !Number.isSafeInteger(batch.candidateCount) ||
      batch.candidateCount <= 0 ||
      typeof batch.firstSourceKey !== "string" ||
      batch.firstSourceKey.length === 0 ||
      typeof batch.lastSourceKey !== "string" ||
      batch.lastSourceKey.length === 0
    ) {
      throw new Error("Gazetteer import checkpoint contains invalid batch evidence");
    }
    counted += batch.candidateCount;
  }
  if (counted !== checkpoint.candidatesCompleted) {
    throw new Error("Gazetteer import checkpoint candidate count does not match its batches");
  }
}

function stableHash(value: string): string {
  return createHash("sha256").update(value).digest("hex").slice(0, 24);
}

export { gazetteerImportReportPath };
