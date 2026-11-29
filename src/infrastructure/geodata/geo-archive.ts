import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import type {
  GeoArchiveInventoryItem,
  GeoDatasetDescriptor,
  GeoDatasetManifest,
  GeoStorageReport,
  GeoVerificationResult,
} from "../../domain/entities/geo-dataset.entity";
import type { IGeoArchive } from "../../domain/interfaces/geo-archive.interface";
import type { Logger } from "../../domain/interfaces";
import { sha256File } from "./checksum";
import { downloadToFile } from "./downloader";
import {
  datasetDirectory,
  readAllManifests,
  readChecksumFile,
  readManifest,
  writeManifest,
} from "./manifest";
import { assertWithinRoot, safeFilename, safeSegment } from "./path-utils";
import { GeoStorageMonitor } from "./storage-monitor";
import { validateArchivedFile } from "./validate";

export interface GeoArchiveOptions {
  root: string;
  maxDatasetBytes: number;
  maxRootBytes: number;
  alertUsagePercent: number;
  rejectUsagePercent: number;
  downloadTimeoutMs?: number;
  maxDownloadAttempts?: number;
  retryDelayMs?: number;
  sleepImpl?: (ms: number) => Promise<void>;
  fetchImpl?: typeof fetch;
  getAvailableBytes?: () => Promise<number>;
  now?: () => Date;
  logger?: Logger;
}

const ARCHIVE_SUBDIRECTORIES = [
  "archive",
  "processed",
  "manifests",
  "import-logs",
  "quarantine",
  "backups/postgresql",
  "backups/metadata",
  "backups/recovery-reports",
  "tmp",
] as const;

export class GeoArchive implements IGeoArchive {
  private readonly root: string;
  private readonly storageMonitor: GeoStorageMonitor;
  private lastDownloadAttempts = 0;

  constructor(private readonly options: GeoArchiveOptions) {
    this.root = path.resolve(options.root);
    this.storageMonitor = new GeoStorageMonitor(
      {
        root: this.root,
        maxBytes: options.maxRootBytes,
        alertUsagePercent: options.alertUsagePercent,
        rejectUsagePercent: options.rejectUsagePercent,
        getAvailableBytes: options.getAvailableBytes,
      },
      options.logger,
    );
  }

  get rootPath(): string {
    return this.root;
  }

  /** Number of HTTP attempts used by the most recent ingestUrl call. */
  get downloadAttempts(): number {
    return this.lastDownloadAttempts;
  }

  async initialize(): Promise<void> {
    for (const directory of ARCHIVE_SUBDIRECTORIES) {
      await fs.promises.mkdir(path.join(this.root, directory), { recursive: true });
    }
  }

  async ingestUrl(input: GeoDatasetDescriptor): Promise<GeoDatasetManifest> {
    const datasetId = safeSegment(input.datasetId, "datasetId");
    const version = safeSegment(input.version, "version");
    const category = safeSegment(input.category, "category");
    const filename = safeFilename(input.originalFilename);
    if (!input.source || input.source.trim() === "") throw new Error("source is required");
    if (!input.license || input.license.trim() === "") throw new Error("license is required");

    this.lastDownloadAttempts = 0;
    await this.initialize();
    await this.storageMonitor.assertCanWrite(input.expectedSizeBytes ?? 0);

    const tempPath = path.join(this.root, "tmp", `${datasetId}-${version}-${randomUUID()}.part`);
    let download;
    try {
      download = await downloadToFile({
        url: input.sourceUrl,
        destinationPath: tempPath,
        maxBytes: this.options.maxDatasetBytes,
        timeoutMs: this.options.downloadTimeoutMs ?? 60000,
        expectedSizeBytes: input.expectedSizeBytes,
        expectedEtag: input.expectedEtag,
        fetchImpl: this.options.fetchImpl,
        maxAttempts: this.options.maxDownloadAttempts ?? 3,
        retryDelayMs: this.options.retryDelayMs ?? 500,
        sleepImpl: this.options.sleepImpl,
        onAttempt: (attempt) => {
          this.lastDownloadAttempts = attempt;
        },
      });
      this.lastDownloadAttempts = download.attempts;
    } catch (err) {
      await this.quarantine(tempPath, datasetId, version, `download failed: ${errorMessage(err)}`);
      throw err;
    }

    const validation = await validateArchivedFile(tempPath, input.format, {
      expectedSizeBytes: input.expectedSizeBytes,
      expectedSha256: input.expectedSha256 ?? download.providerSha256 ?? undefined,
      maxBytes: this.options.maxDatasetBytes,
    });
    if (!validation.valid) {
      await this.quarantine(tempPath, datasetId, version, `validation failed: ${validation.issues.join("; ")}`);
      throw new Error(`Geographic file validation failed: ${validation.issues.join("; ")}`);
    }

    const existing = await readManifest(this.root, datasetId, version);
    if (existing) {
      if (existing.checksum === validation.sha256 && existing.sizeBytes === validation.sizeBytes) {
        await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
        this.options.logger?.info("Duplicate geographic dataset ignored", {
          datasetId,
          version,
          checksum: validation.sha256,
        });
        return existing;
      }
      await this.quarantine(tempPath, datasetId, version, "duplicate version with different content");
      throw new Error("Dataset version already archived with different content");
    }

    const destinationDirectory = datasetDirectory(this.root, category, datasetId, version);
    const finalPath = path.join(destinationDirectory, filename);
    assertWithinRoot(this.root, finalPath);
    await fs.promises.mkdir(destinationDirectory, { recursive: true });

    if (fs.existsSync(finalPath)) {
      const existingChecksum = await sha256File(finalPath);
      if (existingChecksum === validation.sha256) {
        await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
        const recovered = await this.buildManifest(input, {
          checksum: existingChecksum,
          filename,
          providerEtag: download.providerEtag,
          sizeBytes: validation.sizeBytes,
        });
        await writeManifest(this.root, recovered);
        return recovered;
      }
      await this.quarantine(tempPath, datasetId, version, "destination file conflict");
      throw new Error("Archived destination file already exists with different content");
    }

    const manifest = await this.buildManifest(input, {
      checksum: validation.sha256,
      filename,
      providerEtag: download.providerEtag,
      sizeBytes: validation.sizeBytes,
    });
    const checksumTemp = path.join(destinationDirectory, `checksum.sha256.${randomUUID()}.tmp`);
    const manifestTemp = path.join(destinationDirectory, `manifest.json.${randomUUID()}.tmp`);
    await fs.promises.writeFile(checksumTemp, `${validation.sha256}  ${filename}\n`, "utf8");
    await fs.promises.writeFile(manifestTemp, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

    let promoted = false;
    try {
      await fs.promises.rename(tempPath, finalPath);
      promoted = true;
      await fs.promises.rename(checksumTemp, path.join(destinationDirectory, "checksum.sha256"));
      await fs.promises.rename(manifestTemp, path.join(destinationDirectory, "manifest.json"));
      await writeManifest(this.root, manifest);
    } catch (err) {
      await fs.promises.rm(checksumTemp, { force: true }).catch(() => undefined);
      await fs.promises.rm(manifestTemp, { force: true }).catch(() => undefined);
      if (promoted) {
        await this.quarantine(finalPath, datasetId, version, `promotion failed: ${errorMessage(err)}`);
      }
      throw err;
    }

    this.options.logger?.info("Geographic dataset archived", {
      datasetId,
      version,
      category,
      filename,
      sizeBytes: validation.sizeBytes,
      checksum: validation.sha256,
    });
    return manifest;
  }

  async getManifest(datasetId: string, version: string): Promise<GeoDatasetManifest | null> {
    return readManifest(this.root, safeSegment(datasetId, "datasetId"), safeSegment(version, "version"));
  }

  async verifyDataset(datasetId: string, version: string): Promise<GeoVerificationResult> {
    const safeDatasetId = safeSegment(datasetId, "datasetId");
    const safeVersion = safeSegment(version, "version");
    const manifest = await readManifest(this.root, safeDatasetId, safeVersion);
    if (!manifest) return { valid: false, issues: ["Manifest not found"] };

    const destinationDirectory = datasetDirectory(this.root, manifest.category, safeDatasetId, safeVersion);
    const filePath = path.join(destinationDirectory, manifest.filename);
    try {
      const validation = await validateArchivedFile(filePath, manifest.format, {
        expectedSizeBytes: manifest.sizeBytes,
        expectedSha256: manifest.checksum,
        maxBytes: this.options.maxDatasetBytes,
      });
      const checksumFile = await readChecksumFile(destinationDirectory);
      if (!checksumFile || checksumFile.checksum !== manifest.checksum || checksumFile.filename !== manifest.filename) {
        return {
          valid: false,
          issues: [...validation.issues, "checksum.sha256 does not match manifest"],
          sha256: validation.sha256,
        };
      }
      return validation;
    } catch (err) {
      return { valid: false, issues: [errorMessage(err)] };
    }
  }

  async inventory(): Promise<GeoArchiveInventoryItem[]> {
    const manifests = await readAllManifests(this.root);
    const items: GeoArchiveInventoryItem[] = [];
    for (const manifest of manifests) {
      const destinationDirectory = datasetDirectory(
        this.root,
        manifest.category,
        manifest.datasetId,
        manifest.version,
      );
      const verification = await this.verifyDataset(manifest.datasetId, manifest.version);
      items.push({
        manifest,
        relativePath: path.relative(this.root, path.join(destinationDirectory, manifest.filename)),
        valid: verification.valid,
        issues: verification.issues,
      });
    }
    return items;
  }

  async storageReport(): Promise<GeoStorageReport> {
    const [archiveBytes, quarantineBytes, manifests] = await Promise.all([
      sumFiles(path.join(this.root, "archive")),
      sumFiles(path.join(this.root, "quarantine")),
      readAllManifests(this.root),
    ]);
    return this.storageMonitor.report(archiveBytes, quarantineBytes, manifests.length, manifests.length);
  }

  private async buildManifest(
    input: GeoDatasetDescriptor,
    details: { checksum: string; filename: string; providerEtag: string | null; sizeBytes: number },
  ): Promise<GeoDatasetManifest> {
    const now = this.options.now ? this.options.now() : new Date();
    return {
      schemaVersion: 1,
      datasetId: safeSegment(input.datasetId, "datasetId"),
      version: safeSegment(input.version, "version"),
      category: safeSegment(input.category, "category"),
      source: input.source,
      sourceUrl: input.sourceUrl,
      originalFilename: details.filename,
      filename: details.filename,
      format: input.format,
      downloadedAt: now.toISOString(),
      ...(input.sourcePublishedAt ? { sourcePublishedAt: input.sourcePublishedAt } : {}),
      ...(input.coverage ? { coverage: input.coverage } : {}),
      license: input.license,
      ...(input.licenseUrl ? { licenseUrl: input.licenseUrl } : {}),
      ...(input.attribution ? { attribution: input.attribution } : {}),
      sizeBytes: details.sizeBytes,
      checksumAlgorithm: "sha256",
      checksum: details.checksum,
      ...(details.providerEtag ? { providerEtag: details.providerEtag } : {}),
      status: "archived",
      importStatus: "pending",
      secondaryCopyStatus: "not_applicable",
    };
  }

  private async quarantine(
    sourcePath: string,
    datasetId: string,
    version: string,
    reason: string,
  ): Promise<void> {
    try {
      await fs.promises.stat(sourcePath);
    } catch (err) {
      if (isMissing(err)) return;
      throw err;
    }
    const quarantineDirectory = path.join(this.root, "quarantine", datasetId, version);
    await fs.promises.mkdir(quarantineDirectory, { recursive: true });
    const target = path.join(quarantineDirectory, `${path.basename(sourcePath)}.${randomUUID()}`);
    await fs.promises.rename(sourcePath, target);
    await fs.promises.writeFile(`${target}.reason`, `${reason}\n`, "utf8");
    this.options.logger?.warn("Quarantined failed geographic dataset", {
      datasetId,
      version,
      reason,
    });
  }
}

async function sumFiles(directory: string): Promise<number> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(directory, { withFileTypes: true });
  } catch (err) {
    if (isMissing(err)) return 0;
    throw err;
  }
  let total = 0;
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) total += await sumFiles(entryPath);
    else if (entry.isFile()) total += (await fs.promises.stat(entryPath)).size;
  }
  return total;
}

function isMissing(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "ENOENT";
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
