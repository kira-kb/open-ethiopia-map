import fs from "fs";
import path from "path";

import type { GeoDatasetManifest } from "../../domain/entities/geo-dataset.entity";
import { safeSegment } from "./path-utils";

export function datasetDirectory(
  root: string,
  category: string,
  datasetId: string,
  version: string,
): string {
  return path.join(
    path.resolve(root),
    "archive",
    safeSegment(category, "category"),
    safeSegment(datasetId, "datasetId"),
    safeSegment(version, "version"),
  );
}

export function manifestPath(root: string, datasetId: string, version: string): string {
  return path.join(
    path.resolve(root),
    "manifests",
    safeSegment(datasetId, "datasetId"),
    `${safeSegment(version, "version")}.json`,
  );
}

async function writeAtomicText(filePath: string, content: string): Promise<void> {
  await fs.promises.mkdir(path.dirname(filePath), { recursive: true });
  const tempPath = `${filePath}.${process.pid}.tmp`;
  await fs.promises.writeFile(tempPath, content, "utf8");
  try {
    await fs.promises.rename(tempPath, filePath);
  } catch (err) {
    await fs.promises.rm(tempPath, { force: true }).catch(() => undefined);
    throw err;
  }
}

export async function writeJsonAtomic(filePath: string, value: unknown): Promise<void> {
  await writeAtomicText(filePath, `${JSON.stringify(value, null, 2)}\n`);
}

export async function writeManifest(root: string, manifest: GeoDatasetManifest): Promise<void> {
  await writeJsonAtomic(manifestPath(root, manifest.datasetId, manifest.version), manifest);
}

export async function readManifest(
  root: string,
  datasetId: string,
  version: string,
): Promise<GeoDatasetManifest | null> {
  try {
    const raw = await fs.promises.readFile(manifestPath(root, datasetId, version), "utf8");
    return JSON.parse(raw) as GeoDatasetManifest;
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

export async function readAllManifests(root: string): Promise<GeoDatasetManifest[]> {
  const manifestsRoot = path.join(path.resolve(root), "manifests");
  const result: GeoDatasetManifest[] = [];
  for (const manifestFile of await walkJson(manifestsRoot)) {
    try {
      result.push(JSON.parse(await fs.promises.readFile(manifestFile, "utf8")) as GeoDatasetManifest);
    } catch {
      // A malformed manifest is not a valid archived dataset; inventory skips it.
    }
  }
  return result.sort(
    (a, b) => a.datasetId.localeCompare(b.datasetId) || a.version.localeCompare(b.version),
  );
}

export async function writeChecksumFile(
  destinationDirectory: string,
  filename: string,
  checksum: string,
): Promise<void> {
  await writeAtomicText(
    path.join(destinationDirectory, "checksum.sha256"),
    `${checksum}  ${filename}\n`,
  );
}

export async function readChecksumFile(
  destinationDirectory: string,
): Promise<{ filename: string; checksum: string } | null> {
  try {
    const raw = await fs.promises.readFile(path.join(destinationDirectory, "checksum.sha256"), "utf8");
    const match = /^([a-f0-9]{64})\s{2}(.+)$/i.exec(raw.trim());
    return match ? { checksum: match[1], filename: match[2] } : null;
  } catch (err) {
    if (isMissing(err)) return null;
    throw err;
  }
}

async function walkJson(directory: string): Promise<string[]> {
  let entries: fs.Dirent[];
  try {
    entries = await fs.promises.readdir(directory, { withFileTypes: true });
  } catch (err) {
    if (isMissing(err)) return [];
    throw err;
  }

  const files: string[] = [];
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...(await walkJson(entryPath)));
    else if (entry.isFile() && entry.name.endsWith(".json")) files.push(entryPath);
  }
  return files;
}

function isMissing(err: unknown): boolean {
  return typeof err === "object" && err !== null && "code" in err && (err as { code?: string }).code === "ENOENT";
}
