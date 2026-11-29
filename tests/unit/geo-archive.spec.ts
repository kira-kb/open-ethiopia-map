import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

import type { GeoDatasetDescriptor } from "../../src/domain/entities/geo-dataset.entity";
import {
  GeoArchive,
  type GeoArchiveOptions,
} from "../../src/infrastructure/geodata/geo-archive";

const VALID_BODY = JSON.stringify({
  type: "FeatureCollection",
  features: [{ type: "Feature", properties: { name: "Addis Ababa" } }],
});

function fakeFetch(
  body: string,
  headers: Record<string, string> = {},
  status = 200,
): typeof fetch {
  const bytes = Buffer.from(body, "utf8");
  return (async () =>
    ({
      ok: status >= 200 && status < 300,
      status,
      headers: {
        get(name: string) {
          return headers[name.toLowerCase()] ?? null;
        },
      },
      body: {
        async *[Symbol.asyncIterator]() {
          yield bytes;
        },
      },
    }) as unknown as Response) as unknown as typeof fetch;
}

function descriptor(overrides: Partial<GeoDatasetDescriptor> = {}): GeoDatasetDescriptor {
  return {
    datasetId: "osm-ethiopia",
    version: "2026-11-27",
    category: "osm",
    source: "Geofabrik",
    sourceUrl: "https://download.example.com/ethiopia.json",
    originalFilename: "ethiopia.json",
    format: "json",
    license: "ODbL-1.0",
    licenseUrl: "https://download.example.com/license",
    attribution: "© OpenStreetMap contributors",
    coverage: "Ethiopia",
    ...overrides,
  };
}

function makeArchive(root: string, overrides: Partial<GeoArchiveOptions> = {}): GeoArchive {
  return new GeoArchive({
    root,
    maxDatasetBytes: 10 * 1024 * 1024,
    maxRootBytes: 100 * 1024 * 1024,
    alertUsagePercent: 80,
    rejectUsagePercent: 90,
    fetchImpl: fakeFetch(VALID_BODY, { "content-length": String(Buffer.byteLength(VALID_BODY)) }),
    now: () => new Date("2026-11-27T00:00:00.000Z"),
    ...overrides,
  });
}

describe("GeoArchive — atomic permanent file archive", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "geo-archive-test-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("promotes a validated download into an immutable versioned archive", async () => {
    const archive = makeArchive(root);
    const manifest = await archive.ingestUrl(descriptor());

    expect(manifest.status).toBe("archived");
    expect(manifest.importStatus).toBe("pending");
    expect(manifest.checksumAlgorithm).toBe("sha256");
    expect(manifest.checksum).toMatch(/^[a-f0-9]{64}$/);
    expect(manifest.sizeBytes).toBe(Buffer.byteLength(VALID_BODY));
    expect(manifest.downloadedAt).toBe("2026-11-27T00:00:00.000Z");

    const datasetDir = path.join(root, "archive", "osm", "osm-ethiopia", "2026-11-27");
    expect(fs.readFileSync(path.join(datasetDir, "ethiopia.json"), "utf8")).toBe(VALID_BODY);
    expect(fs.readFileSync(path.join(datasetDir, "checksum.sha256"), "utf8")).toContain(manifest.checksum);
    expect(fs.existsSync(path.join(root, "manifests", "osm-ethiopia", "2026-11-27.json"))).toBe(true);
    expect(fs.readdirSync(path.join(root, "tmp"))).toEqual([]);

    const verification = await archive.verifyDataset("osm-ethiopia", "2026-11-27");
    expect(verification.valid).toBe(true);
    expect(verification.issues).toEqual([]);
    expect(verification.sha256).toBe(manifest.checksum);
  });

  it("is idempotent for an identical duplicate download", async () => {
    const archive = makeArchive(root);
    const first = await archive.ingestUrl(descriptor());
    const second = await archive.ingestUrl(descriptor());

    expect(second).toEqual(first);
    expect(fs.readdirSync(path.join(root, "tmp"))).toEqual([]);
    expect((await archive.inventory()).filter((item) => item.valid)).toHaveLength(1);
  });

  it("quarantines invalid downloads without replacing a valid archived version", async () => {
    const good = makeArchive(root);
    const first = await good.ingestUrl(descriptor());

    const bad = makeArchive(root, { fetchImpl: fakeFetch("not-json") });
    await expect(bad.ingestUrl(descriptor())).rejects.toThrow(/validation failed/i);

    const quarantined = fs.readdirSync(
      path.join(root, "quarantine", "osm-ethiopia", "2026-11-27"),
    );
    expect(quarantined.some((name) => name.endsWith(".reason"))).toBe(true);
    expect(await good.getManifest("osm-ethiopia", "2026-11-27")).toEqual(first);
    expect((await good.verifyDataset("osm-ethiopia", "2026-11-27")).valid).toBe(true);
  });

  it("detects checksum corruption through verification and inventory", async () => {
    const archive = makeArchive(root);
    await archive.ingestUrl(descriptor());

    const datasetFile = path.join(
      root,
      "archive",
      "osm",
      "osm-ethiopia",
      "2026-11-27",
      "ethiopia.json",
    );
    fs.writeFileSync(datasetFile, `${VALID_BODY} `);

    const verification = await archive.verifyDataset("osm-ethiopia", "2026-11-27");
    expect(verification.valid).toBe(false);
    expect(verification.issues.join(" ")).toMatch(/SHA-256 mismatch/);
    expect((await archive.inventory())[0].valid).toBe(false);
  });

  it("rejects downloads when storage thresholds would be exceeded", async () => {
    const archive = makeArchive(root, {
      getAvailableBytes: async () => 1,
    });

    await expect(
      archive.ingestUrl(descriptor({ expectedSizeBytes: Buffer.byteLength(VALID_BODY) })),
    ).rejects.toThrow(/insufficient free disk space/i);
    expect(fs.readdirSync(path.join(root, "archive"))).toEqual([]);
  });

  it("rejects path traversal identifiers before any download", async () => {
    const archive = makeArchive(root);
    await expect(
      archive.ingestUrl(descriptor({ datasetId: "../escape" })),
    ).rejects.toThrow(/Invalid datasetId/);
  });

  it("keeps archived files readable through a newly constructed archive instance", async () => {
    const first = makeArchive(root);
    await first.ingestUrl(descriptor());

    // Simulates a replacement process/container pointed at the same host archive root.
    const restarted = makeArchive(root, { fetchImpl: fakeFetch("unused") });
    expect(await restarted.getManifest("osm-ethiopia", "2026-11-27")).not.toBeNull();
    expect((await restarted.verifyDataset("osm-ethiopia", "2026-11-27")).valid).toBe(true);

    const report = await restarted.storageReport();
    expect(report.archiveBytes).toBeGreaterThan(0);
    expect(report.manifestCount).toBe(1);
    expect(report.rejectDownloads).toBe(false);
  });
});

describe("GeoArchive configuration and persistence wiring", () => {
  const ENV_KEYS = [
    "MAP_GEO_ARCHIVE_ROOT",
    "MAP_GEO_ARCHIVE_MAX_DATASET_BYTES",
    "MAP_GEO_ARCHIVE_MAX_ROOT_BYTES",
    "MAP_GEO_ARCHIVE_ALERT_USAGE_PERCENT",
    "MAP_GEO_ARCHIVE_REJECT_USAGE_PERCENT",
    "MAP_GEO_ARCHIVE_DOWNLOAD_TIMEOUT_MS",
  ];
  let backup: Record<string, string | undefined>;
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "geo-config-test-"));
    backup = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    vi.resetModules();
    process.env.MAP_GEO_ARCHIVE_ROOT = root;
    process.env.MAP_GEO_ARCHIVE_ALERT_USAGE_PERCENT = "70";
    process.env.MAP_GEO_ARCHIVE_REJECT_USAGE_PERCENT = "80";
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = backup[key];
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    fs.rmSync(root, { recursive: true, force: true });
    vi.resetModules();
  });

  it("exposes the configured archive root and keeps the reject threshold above the alert", async () => {
    const { config } = await import("../../src/infrastructure/config");
    expect(config.geoArchive.root).toBe(root);
    expect(config.geoArchive.alertUsagePercent).toBe(70);
    expect(config.geoArchive.rejectUsagePercent).toBe(80);
    expect(config.geoArchive.maxDatasetBytes).toBeGreaterThan(0);
    expect(config.geoArchive.downloadTimeoutMs).toBeGreaterThan(0);
  });

  it("clamps the reject threshold above the alert threshold", async () => {
    process.env.MAP_GEO_ARCHIVE_ALERT_USAGE_PERCENT = "95";
    process.env.MAP_GEO_ARCHIVE_REJECT_USAGE_PERCENT = "60";
    vi.resetModules();
    const { config } = await import("../../src/infrastructure/config");
    expect(config.geoArchive.rejectUsagePercent).toBe(96);
  });

  it("declares a host bind mount for the archive root in docker compose", () => {
    const compose = fs.readFileSync(
      path.join(process.cwd(), "docker-compose.yml"),
      "utf8",
    );
    expect(compose).toContain("MAP_GEO_ARCHIVE_ROOT:");
    expect(compose).toContain("${MAP_GEO_ARCHIVE_HOST_ROOT:-./data/geo-archive}:/data/geo-archive");
  });
});
