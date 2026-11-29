import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

import type { GeoDatasetDownloadReport } from "../../src/domain/entities/geo-dataset.entity";
import {
  GeofabrikEthiopiaAdapter,
  GEOFABRIK_ETHIOPIA_DATASET_ID,
} from "../../src/infrastructure/geodata/adapters/geofabrik-ethiopia.adapter";
import { GeoArchive, type GeoArchiveOptions } from "../../src/infrastructure/geodata/geo-archive";
import { downloadReportPath } from "../../src/infrastructure/geodata/report";

const SOURCE_URL = "https://download.example.com/africa/ethiopia-latest.osm.pbf";
const LAST_MODIFIED = "Wed, 25 Nov 2026 12:34:56 GMT";
const PUBLISHED_AT = "2026-11-25T12:34:56.000Z";
const VERSION = "2026-11-25";
const ETAG = '"test-etag"';
const NORMALIZED_ETAG = "test-etag";
function osmPbfFixture(): Buffer {
  const blockType = Buffer.from("OSMHeader", "ascii");
  const blobHeader = Buffer.concat([Buffer.from([0x0a, blockType.length]), blockType]);
  const lengthPrefix = Buffer.alloc(4);
  lengthPrefix.writeUInt32BE(blobHeader.length, 0);
  return Buffer.concat([lengthPrefix, blobHeader]);
}

const PBF_BYTES = osmPbfFixture();
const NOW = () => new Date("2026-11-27T00:00:00.000Z");

interface FetchCounts {
  head: number;
  get: number;
}

interface FetchOverrides {
  contentLength?: number;
  etag?: string | null;
  lastModified?: string | null;
  headStatus?: number;
  getImpl?: (attempt: number) => Response;
}

function response(
  body: Buffer | null,
  headers: Record<string, string>,
  status = 200,
): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: {
      get(name: string) {
        return headers[name.toLowerCase()] ?? null;
      },
    },
    body:
      body === null
        ? null
        : {
            async *[Symbol.asyncIterator]() {
              yield body;
            },
          },
  } as unknown as Response;
}

function createFetch(overrides: FetchOverrides = {}): { fetchImpl: typeof fetch; counts: FetchCounts } {
  const counts: FetchCounts = { head: 0, get: 0 };
  const headHeaders: Record<string, string> = {};
  const length = overrides.contentLength ?? PBF_BYTES.length;
  headHeaders["content-length"] = String(length);
  if (overrides.etag !== null) headHeaders.etag = overrides.etag ?? ETAG;
  if (overrides.lastModified !== null) {
    headHeaders["last-modified"] = overrides.lastModified ?? LAST_MODIFIED;
  }

  const fetchImpl = (async (_input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (init?.method === "HEAD") {
      counts.head += 1;
      return response(null, headHeaders, overrides.headStatus ?? 200);
    }

    counts.get += 1;
    if (overrides.getImpl) return overrides.getImpl(counts.get);
    return response(PBF_BYTES, {
      "content-length": String(PBF_BYTES.length),
      etag: overrides.etag ?? ETAG,
    });
  }) as typeof fetch;

  return { fetchImpl, counts };
}

function makeArchive(
  root: string,
  fetchImpl: typeof fetch,
  overrides: Partial<GeoArchiveOptions> = {},
): GeoArchive {
  return new GeoArchive({
    root,
    maxDatasetBytes: 1024 * 1024,
    maxRootBytes: 100 * 1024 * 1024,
    alertUsagePercent: 80,
    rejectUsagePercent: 90,
    downloadTimeoutMs: 1000,
    maxDownloadAttempts: 3,
    retryDelayMs: 0,
    sleepImpl: async () => undefined,
    fetchImpl,
    now: NOW,
    ...overrides,
  });
}

function makeAdapter(archive: GeoArchive, fetchImpl: typeof fetch): GeofabrikEthiopiaAdapter {
  return new GeofabrikEthiopiaAdapter({
    archive,
    sourceUrl: SOURCE_URL,
    fetchImpl,
    timeoutMs: 1000,
    now: NOW,
  });
}

function readReport(root: string, version = VERSION): GeoDatasetDownloadReport {
  return JSON.parse(
    fs.readFileSync(downloadReportPath(root, GEOFABRIK_ETHIOPIA_DATASET_ID, version), "utf8"),
  ) as GeoDatasetDownloadReport;
}

describe("Geofabrik Ethiopia adapter — first source integration", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "geofabrik-adapter-test-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("discovers HEAD metadata, archives the PBF, and writes a real download report", async () => {
    const { fetchImpl, counts } = createFetch();
    const archive = makeArchive(root, fetchImpl);
    const adapter = makeAdapter(archive, fetchImpl);

    const result = await adapter.download();

    expect(counts).toEqual({ head: 1, get: 1 });
    expect(result.duplicate).toBe(false);
    expect(result.report.status).toBe("archived");
    expect(result.report.version).toBe(VERSION);
    expect(result.report.attempts).toBe(1);
    expect(result.report.http).toEqual({
      contentLength: PBF_BYTES.length,
      etag: NORMALIZED_ETAG,
      lastModified: LAST_MODIFIED,
    });
    expect(result.manifest).toMatchObject({
      datasetId: GEOFABRIK_ETHIOPIA_DATASET_ID,
      version: VERSION,
      category: "osm",
      source: "Geofabrik",
      format: "osm.pbf",
      license: "ODbL-1.0",
      licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
      attribution: "© OpenStreetMap contributors",
      sourcePublishedAt: PUBLISHED_AT,
      coverage: "Ethiopia",
      status: "archived",
      importStatus: "pending",
    });
    expect(result.manifest?.sizeBytes).toBe(PBF_BYTES.length);
    expect(result.report.checksum).toBe(result.manifest?.checksum);
    expect(readReport(root)).toEqual(result.report);
    expect((await archive.verifyDataset(GEOFABRIK_ETHIOPIA_DATASET_ID, VERSION)).valid).toBe(true);
    expect(fs.readdirSync(path.join(root, "tmp"))).toEqual([]);
  });

  it("skips a redundant GET when an identical archived version is already verified", async () => {
    const { fetchImpl, counts } = createFetch();
    const archive = makeArchive(root, fetchImpl);
    const adapter = makeAdapter(archive, fetchImpl);

    const first = await adapter.download();
    const second = await adapter.download();

    expect(first.report.status).toBe("archived");
    expect(second.report.status).toBe("duplicate");
    expect(second.duplicate).toBe(true);
    expect(second.manifest?.checksum).toBe(first.manifest?.checksum);
    expect(counts.head).toBe(2);
    expect(counts.get).toBe(1);
    expect(readReport(root).status).toBe("duplicate");
    expect((await archive.inventory()).filter((item) => item.valid)).toHaveLength(1);
  });

  it("retries an interrupted stream and records both attempts in the report", async () => {
    const { fetchImpl, counts } = createFetch({
      getImpl: (attempt) => {
        if (attempt === 1) {
          return {
            ok: true,
            status: 200,
            headers: {
              get: (name: string) =>
                name.toLowerCase() === "content-length" ? String(PBF_BYTES.length) : null,
            },
            body: {
              async *[Symbol.asyncIterator]() {
                yield PBF_BYTES.subarray(0, 2);
                throw new Error("simulated interrupted download");
              },
            },
          } as unknown as Response;
        }
        return response(PBF_BYTES, { "content-length": String(PBF_BYTES.length) });
      },
    });
    const archive = makeArchive(root, fetchImpl);

    const result = await makeAdapter(archive, fetchImpl).download();

    expect(counts).toEqual({ head: 1, get: 2 });
    expect(result.report.status).toBe("archived");
    expect(result.report.attempts).toBe(2);
    expect((await archive.verifyDataset(GEOFABRIK_ETHIOPIA_DATASET_ID, VERSION)).valid).toBe(true);
    expect(fs.readdirSync(path.join(root, "tmp"))).toEqual([]);
    expect(fs.readdirSync(path.join(root, "quarantine"))).toEqual([]);
  });

  it("fails closed with a failed report when HEAD metadata discovery fails", async () => {
    const { fetchImpl, counts } = createFetch({ headStatus: 500 });
    const archive = makeArchive(root, fetchImpl);

    await expect(makeAdapter(archive, fetchImpl).download()).rejects.toThrow(
      /metadata request failed with HTTP 500/,
    );

    expect(counts.get).toBe(0);
    expect(readReport(root, "unknown")).toMatchObject({
      adapter: "geofabrik-ethiopia",
      status: "failed",
      duplicate: false,
      version: "unknown",
    });
    expect(readReport(root, "unknown").notes.join(" ")).toMatch(/HTTP 500/);
    expect(await archive.getManifest(GEOFABRIK_ETHIOPIA_DATASET_ID, VERSION)).toBeNull();
  });

  it("fails closed when remote metadata no longer matches an archived version", async () => {
    const firstFetch = createFetch();
    const archive = makeArchive(root, firstFetch.fetchImpl);
    await makeAdapter(archive, firstFetch.fetchImpl).download();

    const changedFetch = createFetch({ contentLength: PBF_BYTES.length + 1 });
    await expect(makeAdapter(archive, changedFetch.fetchImpl).download()).rejects.toThrow(
      /Remote metadata no longer matches/,
    );

    expect(changedFetch.counts.get).toBe(0);
    expect(readReport(root).status).toBe("failed");
    const verification = await archive.verifyDataset(GEOFABRIK_ETHIOPIA_DATASET_ID, VERSION);
    expect(verification.valid).toBe(true);
  });
});

describe("Geofabrik adapter configuration and command wiring", () => {
  const ENV_KEYS = [
    "MAP_GEO_ARCHIVE_DOWNLOAD_MAX_ATTEMPTS",
    "MAP_GEO_ARCHIVE_DOWNLOAD_RETRY_DELAY_MS",
    "MAP_GEO_SOURCE_GEOFABRIK_ETHIOPIA_URL",
  ];
  let backup: Record<string, string | undefined>;

  beforeEach(() => {
    backup = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    vi.resetModules();
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = backup[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    vi.resetModules();
  });

  it("wires the source URL, retry settings, compose environment, and download command", async () => {
    process.env.MAP_GEO_SOURCE_GEOFABRIK_ETHIOPIA_URL = SOURCE_URL;
    process.env.MAP_GEO_ARCHIVE_DOWNLOAD_MAX_ATTEMPTS = "5";
    process.env.MAP_GEO_ARCHIVE_DOWNLOAD_RETRY_DELAY_MS = "1250";
    vi.resetModules();

    const { config } = await import("../../src/infrastructure/config");
    expect(config.geoSources.geofabrikEthiopia.url).toBe(SOURCE_URL);
    expect(config.geoArchive.maxDownloadAttempts).toBe(5);
    expect(config.geoArchive.retryDelayMs).toBe(1250);

    const compose = fs.readFileSync(path.join(process.cwd(), "docker-compose.yml"), "utf8");
    expect(compose).toContain("MAP_GEO_ARCHIVE_DOWNLOAD_MAX_ATTEMPTS:");
    expect(compose).toContain("MAP_GEO_ARCHIVE_DOWNLOAD_RETRY_DELAY_MS:");
    expect(compose).toContain("MAP_GEO_SOURCE_GEOFABRIK_ETHIOPIA_URL:");

    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).toContain("MAP_GEO_SOURCE_GEOFABRIK_ETHIOPIA_URL=");

    const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts["geo:download:ethiopia"]).toContain("scripts/geo-download.ts");
  });
});
