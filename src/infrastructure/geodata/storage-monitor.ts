import fs from "fs";

import type { GeoStorageReport } from "../../domain/entities/geo-dataset.entity";
import type { Logger } from "../../domain/interfaces";

export interface GeoStorageMonitorOptions {
  root: string;
  maxBytes: number;
  alertUsagePercent: number;
  rejectUsagePercent: number;
  getAvailableBytes?: () => Promise<number>;
}

export class GeoStorageMonitor {
  constructor(
    private readonly options: GeoStorageMonitorOptions,
    private readonly logger?: Logger,
  ) {}

  async availableBytes(): Promise<number> {
    if (this.options.getAvailableBytes) return this.options.getAvailableBytes();
    const stats = await fs.promises.statfs(this.options.root);
    return stats.bavail * stats.bsize;
  }

  async assertCanWrite(requiredBytes = 0): Promise<void> {
    const freeBytes = await this.availableBytes();
    if (!Number.isFinite(freeBytes) || freeBytes < 0) {
      throw new Error("Unable to determine available archive storage");
    }
    if (requiredBytes < 0 || !Number.isFinite(requiredBytes)) {
      throw new Error("Invalid required archive byte count");
    }

    const usedBytes = await this.usedBytes();
    const maxBytes = this.options.maxBytes;
    if (maxBytes > 0 && usedBytes / maxBytes >= this.options.rejectUsagePercent / 100) {
      throw new Error(
        `Archive storage reject threshold reached (${this.options.rejectUsagePercent}% of ${maxBytes} bytes)`,
      );
    }
    if (maxBytes > 0 && requiredBytes > maxBytes - usedBytes) {
      throw new Error("Archive storage limit would be exceeded by this dataset");
    }
    if (requiredBytes > freeBytes) {
      throw new Error("Insufficient free disk space for dataset download");
    }
    if (maxBytes > 0 && usedBytes / maxBytes >= this.options.alertUsagePercent / 100) {
      this.logger?.warn("Archive storage alert threshold reached", {
        usedBytes,
        maxBytes,
        alertUsagePercent: this.options.alertUsagePercent,
      });
    }
  }

  async usedBytes(): Promise<number> {
    const archiveBytes = await sumFiles(`${this.options.root}/archive`);
    const quarantineBytes = await sumFiles(`${this.options.root}/quarantine`);
    return archiveBytes + quarantineBytes;
  }

  async report(
    archiveBytes: number,
    quarantineBytes: number,
    manifestCount: number,
    datasetCount: number,
  ): Promise<GeoStorageReport> {
    const usedBytes = archiveBytes + quarantineBytes;
    const maxBytes = this.options.maxBytes;
    const usagePercent = maxBytes > 0 ? (usedBytes / maxBytes) * 100 : 100;
    const freeBytes = await this.availableBytes();
    return {
      root: this.options.root,
      archiveBytes,
      quarantineBytes,
      usedBytes,
      manifestCount,
      datasetCount,
      freeBytes,
      maxBytes,
      usagePercent,
      alert: usagePercent >= this.options.alertUsagePercent,
      rejectDownloads: usagePercent >= this.options.rejectUsagePercent,
    };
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
    const entryPath = `${directory}/${entry.name}`;
    if (entry.isDirectory()) {
      total += await sumFiles(entryPath);
    } else if (entry.isFile()) {
      total += (await fs.promises.stat(entryPath)).size;
    }
  }
  return total;
}

function isMissing(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "ENOENT";
}
