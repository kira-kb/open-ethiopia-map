import fs from "fs";
import path from "path";

import type {
  PortableBackupManifest,
  PortableBackupEntry,
} from "../../../domain/entities/portable-backup.entity";
import type { PortableRestoreReport } from "../../../domain/entities/portable-restore.entity";
import type { CommandRunSpec } from "../../../domain/interfaces/postgres-backup.interface";
import { sha256File } from "../../geodata/checksum";
import { safeSegment } from "../../geodata/path-utils";
import {
  isExcludedPortablePath,
  isSafePortablePath,
  normalizePortablePath,
} from "../backup/portable-backup";
import { RESTORE_VERIFY_SQL } from "./postgres-restore";

export function buildTarListCommandSpec(
  bundlePath: string,
  timeoutMs: number,
): CommandRunSpec {
  return {
    command: "tar",
    args: ["--list", "--gzip", `--file=${path.resolve(bundlePath)}`],
    env: {},
    timeoutMs,
  };
}

export function buildTarExtractCommandSpec(
  bundlePath: string,
  destination: string,
  timeoutMs: number,
): CommandRunSpec {
  return {
    command: "tar",
    args: [
      "--extract",
      "--gzip",
      `--file=${path.resolve(bundlePath)}`,
      "-C",
      path.resolve(destination),
      "--no-same-owner",
    ],
    env: {},
    timeoutMs,
  };
}

export function validateArchiveMembers(output: string): string[] {
  const members = output
    .split("\n")
    .map((line) => normalizePortablePath(line.trim()))
    .filter(Boolean);
  if (!members.length) throw new Error("Bundle archive contains no members");

  const unique = new Set<string>();
  for (const member of members) {
    if (!isSafePortablePath(member) || isExcludedPortablePath(member) || member.endsWith("/")) {
      throw new Error("Bundle contains an unsafe archive member");
    }
    if (
      member !== "manifest.json" &&
      !member.startsWith("database/") &&
      !member.startsWith("data/") &&
      !member.startsWith("assets/")
    ) {
      throw new Error("Bundle contains an unexpected archive member");
    }
    unique.add(member);
  }

  for (const required of ["manifest.json", "database/backup.dump", "database/metadata.json"]) {
    if (!unique.has(required)) throw new Error(`Bundle is missing ${required}`);
  }
  return [...unique].sort();
}

export function validatePortableManifest(value: unknown): PortableBackupManifest {
  if (!isRecord(value) || value.schemaVersion !== 1) {
    throw new Error("Bundle manifest is invalid");
  }
  if (typeof value.backupId !== "string" || !safeSegment(value.backupId, "backupId")) {
    throw new Error("Bundle manifest has an invalid backupId");
  }
  if (typeof value.bundleFilename !== "string" || !value.bundleFilename.endsWith(".tar.gz")) {
    throw new Error("Bundle manifest has an invalid bundleFilename");
  }
  if (typeof value.createdAt !== "string" || !Array.isArray(value.includes)) {
    throw new Error("Bundle manifest is incomplete");
  }
  if (!Array.isArray(value.files) || value.files.length === 0) {
    throw new Error("Bundle manifest has no verified files");
  }

  const seen = new Set<string>();
  const files: PortableBackupEntry[] = [];
  for (const entry of value.files) {
    if (!isRecord(entry) || typeof entry.path !== "string") {
      throw new Error("Bundle manifest contains an invalid file entry");
    }
    const filePath = normalizePortablePath(entry.path);
    if (!isSafePortablePath(filePath) || isExcludedPortablePath(filePath)) {
      throw new Error("Bundle manifest contains an unsafe file path");
    }
    if (seen.has(filePath)) throw new Error("Bundle manifest contains duplicate file paths");
    seen.add(filePath);
    if (
      typeof entry.sizeBytes !== "number" ||
      !Number.isFinite(entry.sizeBytes) ||
      entry.sizeBytes < 0 ||
      typeof entry.sha256 !== "string" ||
      !/^[a-f0-9]{64}$/i.test(entry.sha256)
    ) {
      throw new Error("Bundle manifest contains an invalid file fingerprint");
    }
    files.push({ path: filePath, sizeBytes: entry.sizeBytes, sha256: entry.sha256.toLowerCase() });
  }

  const database = value.database;
  if (
    !isRecord(database) ||
    database.path !== "database/backup.dump" ||
    database.metadataPath !== "database/metadata.json" ||
    typeof database.sizeBytes !== "number" ||
    database.sizeBytes <= 0 ||
    typeof database.sha256 !== "string" ||
    !/^[a-f0-9]{64}$/i.test(database.sha256) ||
    !seen.has("database/backup.dump") ||
    !seen.has("database/metadata.json")
  ) {
    throw new Error("Bundle manifest database section is invalid");
  }

  return {
    schemaVersion: 1,
    backupId: value.backupId,
    createdAt: value.createdAt,
    bundleFilename: value.bundleFilename,
    bundleSha256: null,
    bundleSizeBytes: null,
    includes: value.includes.filter((item): item is string => typeof item === "string"),
    exclusions: Array.isArray(value.exclusions)
      ? value.exclusions.filter((item): item is string => typeof item === "string")
      : [],
    files,
    database: {
      path: "database/backup.dump",
      metadataPath: "database/metadata.json",
      sizeBytes: database.sizeBytes,
      sha256: database.sha256.toLowerCase(),
    },
    notes: Array.isArray(value.notes)
      ? value.notes.filter((item): item is string => typeof item === "string")
      : [],
  };
}

export async function verifyExtractedBundle(
  stagingRoot: string,
  manifest: PortableBackupManifest,
): Promise<void> {
  const actual = await listPortableFiles(stagingRoot);
  const expected = new Set(manifest.files.map((entry) => entry.path));
  expected.add("manifest.json");

  for (const filePath of actual) {
    if (!expected.has(filePath)) {
      throw new Error("Bundle contains a file not listed in the manifest");
    }
  }
  for (const filePath of expected) {
    if (!actual.includes(filePath)) throw new Error(`Bundle is missing ${filePath}`);
  }

  for (const entry of manifest.files) {
    const absolutePath = path.join(stagingRoot, entry.path);
    const stat = await fs.promises.lstat(absolutePath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error(`Bundle file is not a regular file: ${entry.path}`);
    }
    if (stat.size !== entry.sizeBytes) {
      throw new Error(`Bundle file size mismatch: ${entry.path}`);
    }
    const sha256 = await sha256File(absolutePath);
    if (sha256.toLowerCase() !== entry.sha256.toLowerCase()) {
      throw new Error(`Bundle file checksum mismatch: ${entry.path}`);
    }
  }
}

export async function listPortableFiles(root: string): Promise<string[]> {
  const base = path.resolve(root);
  const results: string[] = [];
  await walk(base, base, results);
  return results.sort();
}

async function walk(base: string, directory: string, results: string[]): Promise<void> {
  const entries = await fs.promises.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const absolutePath = path.join(directory, entry.name);
    const relative = normalizePortablePath(path.relative(base, absolutePath));
    if (!isSafePortablePath(relative) || isExcludedPortablePath(relative)) {
      throw new Error("Extracted bundle contains an unsafe path");
    }
    if (entry.isSymbolicLink()) throw new Error("Extracted bundle contains a symbolic link");
    if (entry.isDirectory()) {
      await walk(base, absolutePath, results);
      continue;
    }
    if (entry.isFile()) results.push(relative);
  }
}

export function buildDockerCopyInCommandSpec(
  hostDumpPath: string,
  containerDumpPath: string,
  timeoutMs: number,
): CommandRunSpec {
  return {
    command: "docker",
    args: ["compose", "cp", hostDumpPath, `map-postgres:${containerDumpPath}`],
    env: {},
    timeoutMs,
  };
}

export function buildDockerTableCountCommandSpec(
  timeoutMs: number,
  databaseName?: string,
): CommandRunSpec {
  const databaseArgument = dockerDatabaseArgument(databaseName);
  const shell =
    `psql --no-psqlrc --tuples-only --no-align --set=ON_ERROR_STOP=1 ` +
    `--username="$POSTGRES_USER" --command "${RESTORE_VERIFY_SQL}" ${databaseArgument}`;
  return {
    command: "docker",
    args: ["compose", "exec", "-T", "map-postgres", "sh", "-c", shell],
    env: {},
    timeoutMs,
  };
}

export function buildDockerPgRestoreCommandSpec(
  containerDumpPath: string,
  timeoutMs: number,
  databaseName?: string,
): CommandRunSpec {
  const databaseArgument = dockerDatabaseArgument(databaseName);
  const shell =
    `pg_restore --format=custom --clean --if-exists --no-owner --no-privileges ` +
    `--exit-on-error --username="$POSTGRES_USER" ${databaseArgument} ${containerDumpPath}`;
  return {
    command: "docker",
    args: ["compose", "exec", "-T", "map-postgres", "sh", "-c", shell],
    env: {},
    timeoutMs,
  };
}

function dockerDatabaseArgument(databaseName?: string): string {
  if (!databaseName?.trim()) return '"$POSTGRES_DB"';
  return `--dbname=${safeSegment(databaseName, "restore database name")}`;
}

export function buildDockerRemoveCommandSpec(
  containerDumpPath: string,
  timeoutMs: number,
): CommandRunSpec {
  return {
    command: "docker",
    args: ["compose", "exec", "-T", "map-postgres", "rm", "-f", containerDumpPath],
    env: {},
    timeoutMs,
  };
}

export function buildDockerSeedOsrmCommandSpec(
  volume: string,
  sourceDirectory: string,
  filename: string,
  timeoutMs: number,
): CommandRunSpec {
  const safeVolume = safeSegment(volume, "OSRM volume");
  if (!/^ethiopia-latest\.osm\.pbf$/i.test(filename)) {
    throw new Error("Unexpected OSRM source filename");
  }
  return {
    command: "docker",
    args: [
      "run",
      "--rm",
      "-v",
      `${safeVolume}:/data`,
      "-v",
      `${path.resolve(sourceDirectory)}:/source:ro`,
      "busybox:1.36",
      "cp",
      `/source/${filename}`,
      "/data/ethiopia-latest.osm.pbf",
    ],
    env: {},
    timeoutMs,
  };
}

export function createPortableRestoreReport(input: {
  backupId: string;
  attemptId: string;
  status: PortableRestoreReport["status"];
  execute: boolean;
  databaseMode: PortableRestoreReport["databaseMode"];
  bundlePath: string;
  manifestFileCount?: number | null;
  copiedFileCount?: number | null;
  preRestoreTableCount?: number | null;
  postRestoreTableCount?: number | null;
  osrmSeeded?: boolean;
  reportPath?: string | null;
  issues?: string[];
  notes?: string[];
  generatedAt: string;
}): PortableRestoreReport {
  return {
    schemaVersion: 1,
    backupId: safeSegment(input.backupId, "backupId"),
    attemptId: safeSegment(input.attemptId, "attemptId"),
    status: input.status,
    execute: input.execute,
    databaseMode: input.databaseMode,
    bundlePath: input.bundlePath,
    manifestFileCount: input.manifestFileCount ?? null,
    copiedFileCount: input.copiedFileCount ?? null,
    preRestoreTableCount: input.preRestoreTableCount ?? null,
    postRestoreTableCount: input.postRestoreTableCount ?? null,
    osrmSeeded: input.osrmSeeded ?? false,
    reportPath: input.reportPath ?? null,
    issues: input.issues ?? [],
    notes:
      input.notes ??
      (input.execute
        ? [
            "Restore requires explicit fresh-target confirmation.",
            "Credentials and absolute filesystem paths are excluded from this report.",
            "Post-restore verification is limited to table count and archive checksums.",
          ]
        : [
            "Dry-run mode: no extraction, database restore, file copy, or OSRM seeding was performed.",
            "Execution requires MAP_DATA_RESTORE_EXECUTE=true and MAP_DATA_RESTORE_CONFIRM_FRESH=true.",
            "Credentials and absolute filesystem paths are excluded from this report.",
          ]),
    generatedAt: input.generatedAt,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
