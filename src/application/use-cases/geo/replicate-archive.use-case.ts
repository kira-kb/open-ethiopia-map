import fs from "fs";
import path from "path";

import type { GeoSecondaryCopyReport } from "../../../domain/entities/geo-secondary-copy.entity";
import type { IGeoArchive } from "../../../domain/interfaces/geo-archive.interface";
import type {
  GeoSecondaryArtifactInput,
  IGeoSecondaryCopier,
} from "../../../domain/interfaces/geo-secondary-copier.interface";
import { sha256File } from "../../../infrastructure/geodata/checksum";
import {
  datasetDirectory,
  manifestPath,
} from "../../../infrastructure/geodata/manifest";
import { assertWithinRoot, safeFilename } from "../../../infrastructure/geodata/path-utils";
import { writeSecondaryCopyReport } from "../../../infrastructure/geodata/report";

export interface ReplicateArchiveOptions {
  archive: IGeoArchive;
  copier: IGeoSecondaryCopier;
  destinationRoot: string;
  datasetId: string;
  version: string;
  writeReport?: (root: string, report: GeoSecondaryCopyReport) => Promise<string>;
}

export interface ReplicateArchiveResult {
  report: GeoSecondaryCopyReport;
  reportPath: string;
  relativeReportPath: string;
}

/** Replicates one verified archived dataset version to a separate local root. */
export class ReplicateArchiveUseCase {
  private readonly writeReport: (root: string, report: GeoSecondaryCopyReport) => Promise<string>;

  constructor(private readonly options: ReplicateArchiveOptions) {
    if (!options.destinationRoot.trim()) throw new Error("Secondary archive root is required");
    this.writeReport = options.writeReport ?? writeSecondaryCopyReport;
  }

  async execute(): Promise<ReplicateArchiveResult> {
    const { archive, copier, datasetId, version, destinationRoot } = this.options;
    const manifest = await archive.getManifest(datasetId, version);
    if (!manifest) throw new Error("Archived dataset manifest not found");

    const verification = await archive.verifyDataset(datasetId, version);
    if (!verification.valid) {
      throw new Error(`Archived dataset verification failed: ${verification.issues.join("; ")}`);
    }

    const sourceRoot = path.resolve(archive.rootPath);
    const artifacts = await collectArtifacts(sourceRoot, manifest, datasetId, version);
    const report = await copier.copy({
      sourceRoot,
      destinationRoot: path.resolve(destinationRoot),
      datasetId,
      version,
      sourceChecksum: manifest.checksum,
      archiveVerified: true,
      artifacts,
    });

    const reportPath = await this.writeReport(archive.rootPath, report);
    const relativeReportPath = path.relative(archive.rootPath, reportPath);

    if (report.status !== "completed") {
      throw new Error(
        `Secondary copy did not complete: ${report.issues.join("; ")} (report: ${relativeReportPath})`,
      );
    }

    return { report, reportPath, relativeReportPath };
  }
}

async function collectArtifacts(
  sourceRoot: string,
  manifest: {
    category: string;
    filename: string;
    checksum: string;
  },
  datasetId: string,
  version: string,
): Promise<GeoSecondaryArtifactInput[]> {
  const artifacts: GeoSecondaryArtifactInput[] = [];
  const datasetDirectoryPath = datasetDirectory(sourceRoot, manifest.category, datasetId, version);
  const datasetRelativeDirectory = path.relative(sourceRoot, datasetDirectoryPath);

  await addArtifact(
    artifacts,
    sourceRoot,
    path.join(datasetRelativeDirectory, safeFilename(manifest.filename)),
    manifest.checksum,
  );
  await addArtifact(artifacts, sourceRoot, path.join(datasetRelativeDirectory, "manifest.json"));
  await addArtifact(artifacts, sourceRoot, path.join(datasetRelativeDirectory, "checksum.sha256"));
  await addArtifact(
    artifacts,
    sourceRoot,
    path.relative(sourceRoot, manifestPath(sourceRoot, datasetId, version)),
  );

  const importLogsDirectory = path.join(sourceRoot, "import-logs");
  const reportNames = await readDirectoryNames(importLogsDirectory);
  const prefix = `${datasetId}-${version}-`;
  for (const name of reportNames.filter(
    (entry) =>
      entry.startsWith(prefix) &&
      entry.endsWith(".json") &&
      !entry.endsWith("-secondary-copy-report.json"),
  ).sort()) {
    await addArtifact(artifacts, sourceRoot, path.join("import-logs", name));
  }

  return artifacts;
}

async function addArtifact(
  artifacts: GeoSecondaryArtifactInput[],
  sourceRoot: string,
  relativePath: string,
  expectedSha256?: string,
): Promise<void> {
  const absolutePath = path.join(sourceRoot, relativePath);
  assertWithinRoot(sourceRoot, absolutePath);
  const stat = await fs.promises.stat(absolutePath);
  if (!stat.isFile()) throw new Error(`Archive artifact is not a regular file: ${relativePath}`);

  const checksum = await sha256File(absolutePath);
  if (expectedSha256 && checksum.toLowerCase() !== expectedSha256.toLowerCase()) {
    throw new Error(`Archive artifact checksum mismatch: ${relativePath}`);
  }

  artifacts.push({
    relativePath: relativePath.split(path.sep).join("/"),
    expectedSha256: checksum,
    sizeBytes: stat.size,
  });
}

async function readDirectoryNames(directory: string): Promise<string[]> {
  try {
    return await fs.promises.readdir(directory);
  } catch (err) {
    if (typeof err === "object" && err !== null && "code" in err && err.code === "ENOENT") {
      return [];
    }
    throw err;
  }
}
