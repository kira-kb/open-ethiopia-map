import { randomUUID } from "crypto";
import fs from "fs";
import path from "path";

import type {
  GeoSecondaryArtifactCopy,
  GeoSecondaryCopyReport,
} from "../../../domain/entities/geo-secondary-copy.entity";
import type {
  GeoSecondaryArtifactInput,
  GeoSecondaryCopyInput,
  IGeoSecondaryCopier,
} from "../../../domain/interfaces/geo-secondary-copier.interface";
import { sha256File } from "../checksum";
import { assertWithinRoot, safeSegment } from "../path-utils";

export interface LocalSecondaryCopierOptions {
  now?: () => Date;
}

/**
 * Copies already verified archive artifacts to a separate local filesystem
 * root. A checksum-mismatched destination is never overwritten, and this is
 * not a claim of off-site backup or successful restore.
 */
export class LocalSecondaryCopier implements IGeoSecondaryCopier {
  private readonly now: () => Date;

  constructor(options: LocalSecondaryCopierOptions = {}) {
    this.now = options.now ?? (() => new Date());
  }

  async copy(input: GeoSecondaryCopyInput): Promise<GeoSecondaryCopyReport> {
    const sourceRoot = path.resolve(input.sourceRoot);
    const configuredDestination = path.resolve(input.destinationRoot);
    await fs.promises.mkdir(configuredDestination, { recursive: true });

    const [realSourceRoot, realDestinationRoot] = await Promise.all([
      fs.promises.realpath(sourceRoot),
      fs.promises.realpath(configuredDestination),
    ]);
    assertDistinctRoots(realSourceRoot, realDestinationRoot);

    const artifacts: GeoSecondaryArtifactCopy[] = [];
    const issues: string[] = [];

    for (const item of input.artifacts) {
      let relativePath: string;
      try {
        relativePath = normalizeRelativePath(item.relativePath);
      } catch {
        relativePath = "invalid-artifact-path";
        const issue = "Secondary copy skipped an invalid artifact path";
        issues.push(issue);
        artifacts.push({
          relativePath,
          sizeBytes: item.sizeBytes,
          sha256: item.expectedSha256,
          status: "failed",
          issue,
        });
        continue;
      }

      try {
        const sourcePath = path.join(realSourceRoot, relativePath);
        const destinationPath = path.join(realDestinationRoot, relativePath);
        assertWithinRoot(realSourceRoot, sourcePath);
        assertWithinRoot(realDestinationRoot, destinationPath);

        const sourceHash = await sha256File(sourcePath);
        if (sourceHash.toLowerCase() !== item.expectedSha256.toLowerCase()) {
          throw new Error("source checksum changed since verification");
        }

        await fs.promises.mkdir(path.dirname(destinationPath), { recursive: true });
        const artifact = await this.copyOne(item, relativePath, sourcePath, destinationPath);
        artifacts.push(artifact);
        if (artifact.issue) issues.push(artifact.issue);
      } catch (err) {
        const issue = `Secondary copy failed for ${relativePath}: ${safeError(err)}`;
        issues.push(issue);
        artifacts.push({
          relativePath,
          sizeBytes: item.sizeBytes,
          sha256: item.expectedSha256,
          status: "failed",
          issue,
        });
      }
    }

    if (input.artifacts.length === 0) {
      issues.push("No archive artifacts were supplied for secondary copy");
    }

    return {
      schemaVersion: 1,
      datasetId: input.datasetId,
      version: input.version,
      sourceChecksum: input.sourceChecksum,
      archiveVerified: input.archiveVerified,
      status: issues.length === 0 ? "completed" : "failed",
      copiedCount: artifacts.filter((entry) => entry.status === "copied").length,
      verifiedExistingCount: artifacts.filter((entry) => entry.status === "verified_existing").length,
      failedCount: artifacts.filter((entry) => entry.status === "failed").length,
      issues,
      artifacts,
      notes: [
        "Checksums were compared before and after each local filesystem copy.",
        "Existing destination artifacts are reused only when their SHA-256 matches; mismatches are never overwritten.",
        "This is a local secondary copy only. It is not an off-VPS backup and is not a verified restore.",
        "No import, database write, exposed API, provider call, or source mutation was performed.",
      ],
      generatedAt: this.now().toISOString(),
    };
  }

  private async copyOne(
    item: GeoSecondaryArtifactInput,
    relativePath: string,
    sourcePath: string,
    destinationPath: string,
  ): Promise<GeoSecondaryArtifactCopy> {
    if (fs.existsSync(destinationPath)) {
      const destinationHash = await sha256File(destinationPath);
      if (destinationHash.toLowerCase() === item.expectedSha256.toLowerCase()) {
        return {
          relativePath,
          sizeBytes: item.sizeBytes,
          sha256: item.expectedSha256,
          status: "verified_existing",
        };
      }
      const issue = `Existing destination differs and was not overwritten: ${relativePath}`;
      return {
        relativePath,
        sizeBytes: item.sizeBytes,
        sha256: item.expectedSha256,
        status: "failed",
        issue,
      };
    }

    const tempPath = path.join(
      path.dirname(destinationPath),
      `.${path.basename(destinationPath)}.${randomUUID()}.part`,
    );
    try {
      await fs.promises.copyFile(sourcePath, tempPath, fs.constants.COPYFILE_EXCL);
      const copiedHash = await sha256File(tempPath);
      if (copiedHash.toLowerCase() !== item.expectedSha256.toLowerCase()) {
        throw new Error("copied checksum mismatch");
      }
      const stat = await fs.promises.stat(tempPath);
      if (stat.size !== item.sizeBytes) throw new Error("copied size mismatch");
      await fs.promises.rename(tempPath, destinationPath);
      return {
        relativePath,
        sizeBytes: item.sizeBytes,
        sha256: item.expectedSha256,
        status: "copied",
      };
    } catch (err) {
      await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
      const issue = `Secondary copy failed for ${relativePath}: ${safeError(err)}`;
      return {
        relativePath,
        sizeBytes: item.sizeBytes,
        sha256: item.expectedSha256,
        status: "failed",
        issue,
      };
    }
  }
}

function assertDistinctRoots(sourceRoot: string, destinationRoot: string): void {
  if (sourceRoot === destinationRoot) {
    throw new Error("Secondary root must differ from the primary archive root");
  }
  const sourceIsInsideDestination =
    destinationRoot === path.parse(destinationRoot).root ||
    sourceRoot.startsWith(`${destinationRoot}${path.sep}`);
  if (sourceIsInsideDestination) {
    throw new Error("Secondary root must not contain the primary archive root");
  }
  if (destinationRoot.startsWith(`${sourceRoot}${path.sep}`)) {
    throw new Error("Secondary root must be outside the primary archive root");
  }
}

function normalizeRelativePath(value: string): string {
  const cleaned = value.replace(/\\/g, "/");
  const segments = cleaned.split("/");
  if (cleaned.startsWith("/") || segments.some((segment) => segment.length === 0)) {
    throw new Error("Invalid artifact path");
  }
  for (const segment of segments) safeSegment(segment, "artifact path segment");
  return path.join(...segments);
}

function safeError(err: unknown): string {
  const code =
    typeof err === "object" && err !== null && "code" in err && typeof err.code === "string"
      ? err.code
      : null;
  if (code) return `filesystem error (${code})`;
  const message = err instanceof Error ? err.message : String(err);
  return message.includes("/") || message.includes("\\") ? "filesystem error" : message;
}
