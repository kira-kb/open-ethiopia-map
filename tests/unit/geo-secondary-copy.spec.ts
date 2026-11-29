import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

import type { GeoCoverageReport } from "../../src/domain/entities/geo-coverage.entity";
import type { GeoDatasetDownloadReport } from "../../src/domain/entities/geo-dataset.entity";
import type { GeoDatasetDescriptor } from "../../src/domain/entities/geo-dataset.entity";
import { ReplicateArchiveUseCase } from "../../src/application/use-cases/geo/replicate-archive.use-case";
import { GeoArchive } from "../../src/infrastructure/geodata/geo-archive";
import {
  GEOFABRIK_ETHIOPIA_DATASET_ID,
  LocalSecondaryCopier,
  secondaryCopyReportPath,
  writeCoverageReport,
  writeDownloadReport,
} from "../../src/infrastructure/geodata";
import { sha256File } from "../../src/infrastructure/geodata/checksum";

const VERSION = "2026-11-27";
const NOW = () => new Date("2026-11-27T12:00:00.000Z");

function osmPbfFixture(): Buffer {
  const blockType = Buffer.from("OSMHeader", "ascii");
  const blobHeader = Buffer.concat([Buffer.from([0x0a, blockType.length]), blockType]);
  const lengthPrefix = Buffer.alloc(4);
  lengthPrefix.writeUInt32BE(blobHeader.length, 0);
  return Buffer.concat([lengthPrefix, blobHeader]);
}

const PBF_BYTES = osmPbfFixture();

function fakeFetch(body: Buffer): typeof fetch {
  return (async () =>
    ({
      ok: true,
      status: 200,
      headers: {
        get(name: string) {
          return name.toLowerCase() === "content-length" ? String(body.length) : null;
        },
      },
      body: {
        async *[Symbol.asyncIterator]() {
          yield body;
        },
      },
    }) as unknown as Response) as unknown as typeof fetch;
}

function descriptor(): GeoDatasetDescriptor {
  return {
    datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
    version: VERSION,
    category: "osm",
    source: "Geofabrik",
    sourceUrl: "https://download.example.com/ethiopia-latest.osm.pbf",
    originalFilename: "ethiopia-latest.osm.pbf",
    format: "osm.pbf",
    license: "ODbL-1.0",
    licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
    attribution: "© OpenStreetMap contributors",
    coverage: "Ethiopia",
    expectedSizeBytes: PBF_BYTES.length,
  };
}

function makeArchive(root: string): GeoArchive {
  return new GeoArchive({
    root,
    maxDatasetBytes: 10 * 1024 * 1024,
    maxRootBytes: 100 * 1024 * 1024,
    alertUsagePercent: 80,
    rejectUsagePercent: 90,
    fetchImpl: fakeFetch(PBF_BYTES),
    now: NOW,
  });
}

async function writeProvenanceReports(root: string, checksum: string): Promise<void> {
  const downloadReport: GeoDatasetDownloadReport = {
    adapter: "geofabrik-ethiopia",
    datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
    version: VERSION,
    sourceUrl: "https://download.example.com/ethiopia-latest.osm.pbf",
    status: "archived",
    duplicate: false,
    http: {
      contentLength: PBF_BYTES.length,
      etag: "test-etag",
      lastModified: "Fri, 27 Nov 2026 12:00:00 GMT",
    },
    checksum,
    sizeBytes: PBF_BYTES.length,
    generatedAt: NOW().toISOString(),
    attempts: 1,
    notes: [],
  };

  const coverageReport: GeoCoverageReport = {
    schemaVersion: 1,
    datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
    version: VERSION,
    source: "Geofabrik",
    sourceUrl: "https://download.example.com/ethiopia-latest.osm.pbf",
    checksum,
    archiveVerified: true,
    areaName: "Addis Ababa",
    bbox: { minLat: 8.9, maxLat: 9.1, minLon: 38.6, maxLon: 38.9 },
    valid: true,
    issues: [],
    stats: {
      blocksScanned: 1,
      blocksDecompressed: 0,
      stringTableEntries: 0,
      addisNameHits: 1,
      nodesDecoded: 1,
      nodesInBoundingBox: 1,
    },
    samples: ["Addis Ababa"],
    notes: [],
    generatedAt: NOW().toISOString(),
  };

  await writeDownloadReport(root, downloadReport);
  await writeCoverageReport(root, coverageReport, "addis-ababa");
}

function makeUseCase(root: string, destinationRoot: string, archive: GeoArchive): ReplicateArchiveUseCase {
  return new ReplicateArchiveUseCase({
    archive,
    copier: new LocalSecondaryCopier({ now: NOW }),
    destinationRoot,
    datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
    version: VERSION,
  });
}

function readReport(root: string): {
  status: string;
  issues: string[];
  copiedCount: number;
  verifiedExistingCount: number;
  failedCount: number;
  artifacts: Array<{ relativePath: string; status: string; sha256: string }>;
} {
  return JSON.parse(
    fs.readFileSync(secondaryCopyReportPath(root, GEOFABRIK_ETHIOPIA_DATASET_ID, VERSION), "utf8"),
  );
}

describe("LocalSecondaryCopier — checksum-verified local archive replication", () => {
  let root: string;
  let secondaryRoot: string;
  let archive: GeoArchive;

  beforeEach(async () => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "geo-primary-test-"));
    secondaryRoot = fs.mkdtempSync(path.join(os.tmpdir(), "geo-secondary-test-"));
    archive = makeArchive(root);
    const manifest = await archive.ingestUrl(descriptor());
    await writeProvenanceReports(root, manifest.checksum);
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
    fs.rmSync(secondaryRoot, { recursive: true, force: true });
  });

  it("copies each verified artifact and is idempotent on a second run", async () => {
    const useCase = makeUseCase(root, secondaryRoot, archive);
    const canonicalManifestPath = path.join(root, "manifests", GEOFABRIK_ETHIOPIA_DATASET_ID, `${VERSION}.json`);
    const originalManifest = fs.readFileSync(canonicalManifestPath, "utf8");

    const first = await useCase.execute();
    const firstReport = readReport(root);

    expect(first.report.status).toBe("completed");
    expect(firstReport.status).toBe("completed");
    expect(firstReport.issues).toEqual([]);
    expect(firstReport.copiedCount).toBe(6);
    expect(firstReport.verifiedExistingCount).toBe(0);
    expect(firstReport.failedCount).toBe(0);
    expect(firstReport.artifacts.map((entry) => entry.relativePath)).toEqual([
      "archive/osm/geofabrik-ethiopia-osm/2026-11-27/ethiopia-latest.osm.pbf",
      "archive/osm/geofabrik-ethiopia-osm/2026-11-27/manifest.json",
      "archive/osm/geofabrik-ethiopia-osm/2026-11-27/checksum.sha256",
      "manifests/geofabrik-ethiopia-osm/2026-11-27.json",
      "import-logs/geofabrik-ethiopia-osm-2026-11-27-addis-ababa-coverage-report.json",
      "import-logs/geofabrik-ethiopia-osm-2026-11-27-download-report.json",
    ]);

    for (const artifact of firstReport.artifacts) {
      const destinationFile = path.join(secondaryRoot, artifact.relativePath);
      expect(fs.existsSync(destinationFile)).toBe(true);
      expect(await sha256File(destinationFile)).toBe(artifact.sha256);
    }
    expect(fs.readFileSync(canonicalManifestPath, "utf8")).toBe(originalManifest);

    const second = await useCase.execute();
    expect(second.report.status).toBe("completed");
    expect(second.report.copiedCount).toBe(0);
    expect(second.report.verifiedExistingCount).toBe(6);
    expect(second.report.failedCount).toBe(0);
    expect(JSON.stringify(second.report)).not.toContain(root);
    expect(JSON.stringify(second.report)).not.toContain(secondaryRoot);
  });

  it("fails closed instead of overwriting a tampered destination artifact", async () => {
    const useCase = makeUseCase(root, secondaryRoot, archive);
    await useCase.execute();

    const tamperedPath = path.join(
      secondaryRoot,
      "manifests",
      GEOFABRIK_ETHIOPIA_DATASET_ID,
      `${VERSION}.json`,
    );
    fs.writeFileSync(tamperedPath, "tampered\n", "utf8");
    const tamperedHash = await sha256File(tamperedPath);

    await expect(useCase.execute()).rejects.toThrow(/Secondary copy did not complete/i);

    const report = readReport(root);
    expect(report.status).toBe("failed");
    expect(report.failedCount).toBe(1);
    expect(report.issues.join(" ")).toMatch(/manifests\/geofabrik-ethiopia-osm\/2026-11-27\.json/);
    expect(await sha256File(tamperedPath)).toBe(tamperedHash);
    expect(JSON.stringify(report)).not.toContain(root);
    expect(JSON.stringify(report)).not.toContain(secondaryRoot);
  });

  it("rejects a secondary root that is the same as the primary root", async () => {
    const useCase = makeUseCase(root, root, archive);
    await expect(useCase.execute()).rejects.toThrow(/must differ/i);
    expect(fs.readdirSync(secondaryRoot)).toEqual([]);
  });
});

describe("Local replication configuration and command wiring", () => {
  const ENV_KEY = "MAP_GEO_SECONDARY_ROOT";
  let backup: string | undefined;

  beforeEach(() => {
    backup = process.env[ENV_KEY];
    vi.resetModules();
  });

  afterEach(() => {
    if (backup === undefined) delete process.env[ENV_KEY];
    else process.env[ENV_KEY] = backup;
    vi.resetModules();
  });

  it("keeps local replication disabled by default and registers the command", async () => {
    delete process.env[ENV_KEY];
    vi.resetModules();
    const { config: freshConfig } = await import("../../src/infrastructure/config");
    expect(freshConfig.geoSecondary.enabled).toBe(false);
    expect(freshConfig.geoSecondary.root).toBe("");

    const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts["geo:replicate:local"]).toContain("scripts/geo-replicate.ts");
    expect(fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8")).toContain(
      "MAP_GEO_SECONDARY_ROOT=",
    );
  });
});
