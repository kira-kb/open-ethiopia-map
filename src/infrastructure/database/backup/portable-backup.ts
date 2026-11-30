import fs from "fs";
import path from "path";

import type {
  PortableBackupEntry,
  PortableBackupManifest,
  PortableBackupReport,
} from "../../../domain/entities/portable-backup.entity";
import { sha256File } from "../../geodata/checksum";
import { safeSegment } from "../../geodata/path-utils";

export const DEFAULT_PORTABLE_BACKUP_SOURCES = [
  "data/geo-archive",
  "data/tiles",
  "assets/sprites",
] as const;

export const PORTABLE_BACKUP_EXCLUSIONS = [
  ".env and .env.* files",
  "data/backups (except the active bundle report and manifest)",
  "data/geo-archive/quarantine",
  "Redis, PostgreSQL, and generated tile-cache directories",
  "partial, temporary, RDB, and dot files",
] as const;

export interface PortableFileSource extends PortableBackupEntry {
  absolutePath: string;
}

export function normalizePortablePath(value: string): string {
  const cleaned = value.replace(/\\/g, "/").replace(/^\.\/+/, "").replace(/^\/+/, "");
  return cleaned.replace(/\/{2,}/g, "/").replace(/\/$/, "");
}

export function isSafePortablePath(value: string): boolean {
  const normalized = normalizePortablePath(value);
  if (!normalized || normalized.startsWith("/") || normalized.includes("\\")) return false;
  if (/[\u0000-\u001f\u007f]/.test(normalized)) return false;
  const segments = normalized.split("/");
  if (segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    return false;
  }
  if (/^[A-Za-z]:/.test(normalized)) return false;
  return true;
}

export function isExcludedPortablePath(value: string): boolean {
  const normalized = normalizePortablePath(value);
  if (!isSafePortablePath(normalized)) return true;
  const basename = path.basename(normalized);
  if (basename === ".env" || basename.startsWith(".env.") || basename.startsWith(".")) return true;
  if (normalized === "data/backups" || normalized.startsWith("data/backups/")) return true;
  if (normalized === "data/geo-archive/quarantine" || normalized.startsWith("data/geo-archive/quarantine/")) {
    return true;
  }
  if (
    normalized === "data/cache" ||
    normalized.startsWith("data/cache/") ||
    normalized === "var/cache" ||
    normalized.startsWith("var/cache/") ||
    normalized === "data/redis" ||
    normalized.startsWith("data/redis/") ||
    normalized === "data/postgres" ||
    normalized.startsWith("data/postgres/")
  ) {
    return true;
  }
  return /\.(part|tmp|rdb)$/i.test(normalized);
}

export function relativePortableDirectory(backupId: string): string {
  return `portable/${safeSegment(backupId, "backupId")}`;
}

export function portableDirectory(root: string, backupId: string): string {
  return path.join(path.resolve(root), "portable", safeSegment(backupId, "backupId"));
}

export function relativeBundlePath(backupId: string): string {
  return `bundles/${safeSegment(backupId, "backupId")}.tar.gz`;
}

export function relativeChecksumPath(backupId: string): string {
  return `${relativeBundlePath(backupId)}.sha256`;
}

export function relativeToWorkspace(filePath: string, workspaceRoot: string): string {
  const relative = path.relative(path.resolve(workspaceRoot), path.resolve(filePath));
  if (!relative || relative.startsWith("..") || path.isAbsolute(relative)) {
    return path.basename(filePath);
  }
  return relative.replace(/\\/g, "/");
}

export async function collectPortableFiles(
  sourceRoot: string,
  includes: readonly string[],
): Promise<PortableFileSource[]> {
  const root = path.resolve(sourceRoot);
  const found = new Map<string, PortableFileSource>();

  for (const include of includes) {
    const relativeInclude = normalizePortablePath(include);
    if (!isSafePortablePath(relativeInclude) || isExcludedPortablePath(relativeInclude)) {
      throw new Error(`Invalid portable backup source: ${include}`);
    }
    const absoluteInclude = path.resolve(root, relativeInclude);
    const relativeFromRoot = path.relative(root, absoluteInclude);
    if (relativeFromRoot.startsWith("..") || path.isAbsolute(relativeFromRoot)) {
      throw new Error("Portable backup source escapes the workspace");
    }
    if (!fs.existsSync(absoluteInclude)) continue;
    await walkPortableDirectory(root, absoluteInclude, found);
  }

  return [...found.values()].sort((a, b) => a.path.localeCompare(b.path));
}

async function walkPortableDirectory(
  root: string,
  directory: string,
  found: Map<string, PortableFileSource>,
): Promise<void> {
  const entries = await fs.promises.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    const relativePath = normalizePortablePath(path.relative(root, absolutePath));
    if (!isSafePortablePath(relativePath) || isExcludedPortablePath(relativePath)) continue;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      await walkPortableDirectory(root, absolutePath, found);
      continue;
    }
    if (!entry.isFile() || found.has(relativePath)) continue;
    const stat = await fs.promises.stat(absolutePath);
    found.set(relativePath, {
      path: relativePath,
      absolutePath,
      sizeBytes: stat.size,
      sha256: await sha256File(absolutePath),
    });
  }
}

export async function copyPortableSources(
  sources: readonly PortableFileSource[],
  stagingRoot: string,
): Promise<void> {
  for (const source of sources) {
    const destination = path.join(stagingRoot, source.path);
    await fs.promises.mkdir(path.dirname(destination), { recursive: true });
    await fs.promises.copyFile(source.absolutePath, destination, fs.constants.COPYFILE_EXCL);
  }
}

export function createBundleManifest(input: {
  backupId: string;
  createdAt: string;
  bundleFilename: string;
  includes: readonly string[];
  files: readonly PortableBackupEntry[];
  database: { sizeBytes: number; sha256: string };
}): PortableBackupManifest {
  return {
    schemaVersion: 1,
    backupId: input.backupId,
    createdAt: input.createdAt,
    bundleFilename: input.bundleFilename,
    bundleSha256: null,
    bundleSizeBytes: null,
    includes: [...input.includes],
    exclusions: [...PORTABLE_BACKUP_EXCLUSIONS],
    files: input.files.map((entry) => ({
      path: entry.path,
      sizeBytes: entry.sizeBytes,
      sha256: entry.sha256,
    })),
    database: {
      path: "database/backup.dump",
      metadataPath: "database/metadata.json",
      sizeBytes: input.database.sizeBytes,
      sha256: input.database.sha256,
    },
    notes: [
      "The bundle checksum is stored in the .sha256 sidecar because a manifest cannot contain its own hash.",
      "The manifest itself is included in the archive but is not listed in files.",
      "No .env file, Redis cache, generated tile cache, or quarantined download is included.",
    ],
  };
}

export function createPortableBackupReport(input: {
  backupId: string;
  attemptId: string;
  status: PortableBackupReport["status"];
  execute: boolean;
  databaseSource: PortableBackupReport["databaseSource"];
  databaseLabel: string;
  bundlePath?: string | null;
  checksumPath?: string | null;
  manifestPath?: string | null;
  reportPath?: string | null;
  fileCount?: number | null;
  bundleSha256?: string | null;
  bundleSizeBytes?: number | null;
  copiedToConfiguredDestination?: boolean;
  retention?: { keep: number; removedBundleIds: string[] };
  issues?: string[];
  notes?: string[];
  generatedAt: string;
}): PortableBackupReport {
  return {
    schemaVersion: 1,
    backupId: safeSegment(input.backupId, "backupId"),
    attemptId: safeSegment(input.attemptId, "attemptId"),
    status: input.status,
    execute: input.execute,
    databaseSource: input.databaseSource,
    databaseLabel: input.databaseLabel,
    bundlePath: input.bundlePath ?? null,
    checksumPath: input.checksumPath ?? null,
    manifestPath: input.manifestPath ?? null,
    reportPath: input.reportPath ?? null,
    fileCount: input.fileCount ?? null,
    bundleSha256: input.bundleSha256 ?? null,
    bundleSizeBytes: input.bundleSizeBytes ?? null,
    copiedToConfiguredDestination: input.copiedToConfiguredDestination ?? false,
    retention: {
      keep: input.retention?.keep ?? 0,
      removedBundleIds: input.retention?.removedBundleIds ?? [],
    },
    issues: input.issues ?? [],
    notes:
      input.notes ??
      (input.execute
        ? [
            "Portable bundle creation requires explicit execute opt-in.",
            "Credentials and absolute filesystem paths are excluded from this report.",
            "A created bundle is not a verified restore until the restore CLI succeeds.",
          ]
        : [
            "Dry-run mode: no database dump, file copy, tar command, or retention change was performed.",
            "Execution requires MAP_DATA_BACKUP_EXECUTE=true.",
            "Credentials and absolute filesystem paths are excluded from this report.",
          ]),
    generatedAt: input.generatedAt,
  };
}

export function writeSha256Sidecar(filePath: string, sha256: string): Promise<void> {
  return fs.promises.writeFile(`${filePath}.sha256`, `${sha256}  ${path.basename(filePath)}\n`, "utf8");
}

export function parseSha256Sidecar(text: string): string | null {
  const match = text.trim().split(/\s+/, 1)[0] ?? "";
  return /^[a-f0-9]{64}$/i.test(match) ? match.toLowerCase() : null;
}

export async function prunePortableBackups(
  root: string,
  keep: number,
  protectedBackupId: string,
): Promise<{ keep: number; removedBundleIds: string[] }> {
  const bundlesDirectory = path.join(path.resolve(root), "bundles");
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(bundlesDirectory, { withFileTypes: true });
  } catch (err) {
    if (isEnoent(err)) return { keep, removedBundleIds: [] };
    throw err;
  }

  const candidates: Array<{ backupId: string; mtimeMs: number }> = [];
  for (const entry of entries) {
    if (!entry.isFile() || !entry.name.endsWith(".tar.gz")) continue;
    const rawId = entry.name.slice(0, -".tar.gz".length);
    let backupId: string;
    try {
      backupId = safeSegment(rawId, "backupId");
    } catch {
      continue;
    }
    const stat = await fs.promises.stat(path.join(bundlesDirectory, entry.name));
    candidates.push({ backupId, mtimeMs: stat.mtimeMs });
  }

  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs || b.backupId.localeCompare(a.backupId));
  const protectedId = safeSegment(protectedBackupId, "backupId");
  const protectedIsCandidate = candidates.some((candidate) => candidate.backupId === protectedId);
  const removableCount = protectedIsCandidate ? Math.max(0, keep - 1) : keep;
  const removedBundleIds: string[] = [];
  for (const candidate of candidates
    .filter((item) => item.backupId !== protectedId)
    .slice(removableCount)) {
    await fs.promises.rm(path.join(bundlesDirectory, `${candidate.backupId}.tar.gz`), { force: true });
    await fs.promises.rm(path.join(bundlesDirectory, `${candidate.backupId}.tar.gz.sha256`), { force: true });
    await fs.promises.rm(path.join(path.resolve(root), "portable", candidate.backupId), {
      recursive: true,
      force: true,
    });
    await fs.promises.rm(path.join(path.resolve(root), "postgresql", candidate.backupId), {
      recursive: true,
      force: true,
    });
    removedBundleIds.push(candidate.backupId);
  }
  return { keep, removedBundleIds };
}

export function isEnoent(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && err.code === "ENOENT";
}

export function buildTarCreateCommandSpec(
  stagingRoot: string,
  outputPath: string,
  members: readonly string[],
  timeoutMs: number,
): { command: string; args: string[]; env: Record<string, string>; timeoutMs: number } {
  if (!members.length) throw new Error("Portable backup manifest has no files");
  for (const member of members) {
    if (!isSafePortablePath(member) || isExcludedPortablePath(member)) {
      throw new Error(`Refusing to archive unsafe path: ${member}`);
    }
  }
  return {
    command: "tar",
    args: ["--create", "--gzip", `--file=${outputPath}`, "-C", path.resolve(stagingRoot), ...members],
    env: {},
    timeoutMs,
  };
}

export function buildDockerPgDumpCommandSpec(
  containerDumpPath: string,
  timeoutMs: number,
): { command: string; args: string[]; env: Record<string, string>; timeoutMs: number } {
  const shell =
    `pg_dump --format=custom --no-password --username="$POSTGRES_USER" ` +
    `--file=${containerDumpPath} "$POSTGRES_DB"`;
  return {
    command: "docker",
    args: ["compose", "exec", "-T", "map-postgres", "sh", "-c", shell],
    env: {},
    timeoutMs,
  };
}

export function buildDockerCopyOutCommandSpec(
  containerDumpPath: string,
  hostDumpPath: string,
  timeoutMs: number,
): { command: string; args: string[]; env: Record<string, string>; timeoutMs: number } {
  return {
    command: "docker",
    args: ["compose", "cp", `map-postgres:${containerDumpPath}`, hostDumpPath],
    env: {},
    timeoutMs,
  };
}

export function buildDockerRemoveCommandSpec(
  containerDumpPath: string,
  timeoutMs: number,
): { command: string; args: string[]; env: Record<string, string>; timeoutMs: number } {
  return {
    command: "docker",
    args: ["compose", "exec", "-T", "map-postgres", "rm", "-f", containerDumpPath],
    env: {},
    timeoutMs,
  };
}
