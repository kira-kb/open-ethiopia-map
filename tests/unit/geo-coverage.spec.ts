import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";

import type { GeoDatasetDescriptor } from "../../src/domain/entities/geo-dataset.entity";
import {
  ADDIS_AREA_ID,
  ValidateAddisCoverageUseCase,
} from "../../src/application/use-cases/geo/validate-addis-coverage.use-case";
import { GeoArchive } from "../../src/infrastructure/geodata/geo-archive";
import {
  ADDIS_ABABA_BBOX,
  coverageReportPath,
  PbfCoverageScanner,
} from "../../src/infrastructure/geodata";

const VERSION = "2026-11-27";
const NOW = () => new Date("2026-11-27T12:00:00.000Z");

function encodeVarint(input: number | bigint): Buffer {
  let value = BigInt(input);
  if (value < 0n) throw new Error("varint encoder received a negative value");
  const bytes: number[] = [];
  while (value >= 0x80n) {
    bytes.push(Number(value & 0x7fn) | 0x80);
    value >>= 7n;
  }
  bytes.push(Number(value));
  return Buffer.from(bytes);
}

function tag(field: number, wire: 0 | 2): Buffer {
  return encodeVarint((BigInt(field) << 3n) | BigInt(wire));
}

function bytesField(field: number, bytes: Buffer): Buffer {
  return Buffer.concat([tag(field, 2), encodeVarint(bytes.length), bytes]);
}

function varintField(field: number, value: number | bigint): Buffer {
  return Buffer.concat([tag(field, 0), encodeVarint(value)]);
}

function packedField(field: number, values: Array<number | bigint>): Buffer {
  return bytesField(field, Buffer.concat(values.map(encodeVarint)));
}

function zigzagEncode(value: number | bigint): bigint {
  const parsed = BigInt(value);
  return (parsed << 1n) ^ (parsed >> 63n);
}

function pbfBlock(type: string, blob: Buffer): Buffer {
  const header = Buffer.concat([bytesField(1, Buffer.from(type, "utf8")), varintField(3, blob.length)]);
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(header.length, 0);
  return Buffer.concat([prefix, header, blob]);
}

function syntheticPbfFixture(options: {
  name?: string;
  insideBbox?: boolean;
  compressed?: boolean;
} = {}): Buffer {
  const name = options.name ?? "Addis Ababa";
  const inside = options.insideBbox ?? true;
  const granularity = 100;
  const toUnits = (degrees: number): number => Math.round((degrees * 1_000_000_000) / granularity);
  const firstLat = toUnits(inside ? 9 : 10.2);
  const firstLon = toUnits(inside ? 38.7 : 39.5);
  const secondLat = toUnits(inside ? 10.2 : 10.5);
  const secondLon = toUnits(inside ? 39.5 : 39.8);

  const stringTable = bytesField(1, Buffer.from(name, "utf8"));
  const denseNodes = Buffer.concat([
    packedField(8, [zigzagEncode(firstLat), zigzagEncode(secondLat - firstLat)]),
    packedField(9, [zigzagEncode(firstLon), zigzagEncode(secondLon - firstLon)]),
  ]);
  const primitiveGroup = bytesField(2, bytesField(2, denseNodes));
  const primitiveBlock = Buffer.concat([
    bytesField(1, stringTable),
    primitiveGroup,
    varintField(3, granularity),
    varintField(4, 0),
    varintField(5, 0),
  ]);
  const osmDataBlob = options.compressed === false
    ? bytesField(1, primitiveBlock)
    : bytesField(3, zlib.deflateSync(primitiveBlock));
  const osmHeaderBlob = bytesField(1, Buffer.alloc(0));

  return Buffer.concat([pbfBlock("OSMHeader", osmHeaderBlob), pbfBlock("OSMData", osmDataBlob)]);
}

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

function descriptor(pbf: Buffer): GeoDatasetDescriptor {
  return {
    datasetId: "geofabrik-ethiopia-osm",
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
    expectedSizeBytes: pbf.length,
  };
}

function makeArchive(root: string, pbf: Buffer): GeoArchive {
  return new GeoArchive({
    root,
    maxDatasetBytes: 10 * 1024 * 1024,
    maxRootBytes: 100 * 1024 * 1024,
    alertUsagePercent: 80,
    rejectUsagePercent: 90,
    fetchImpl: fakeFetch(pbf),
    now: NOW,
  });
}

function makeUseCase(
  archive: GeoArchive,
  overrides: Partial<ConstructorParameters<typeof ValidateAddisCoverageUseCase>[0]> = {},
): ValidateAddisCoverageUseCase {
  return new ValidateAddisCoverageUseCase({
    archive,
    scanner: new PbfCoverageScanner(),
    datasetId: "geofabrik-ethiopia-osm",
    version: VERSION,
    bbox: ADDIS_ABABA_BBOX,
    now: NOW,
    ...overrides,
  });
}

describe("PbfCoverageScanner — dependency-free Addis Ababa evidence", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "geo-coverage-test-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("decodes zlib-compressed OSM PBF nodes and Addis name string entries", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, syntheticPbfFixture());

    const result = await new PbfCoverageScanner().scan(filePath, ADDIS_ABABA_BBOX);

    expect(result.issues).toEqual([]);
    expect(result.stats).toEqual({
      blocksScanned: 2,
      blocksDecompressed: 1,
      stringTableEntries: 1,
      addisNameHits: 1,
      nodesDecoded: 2,
      nodesInBoundingBox: 1,
    });
    expect(result.samples).toContain("Addis Ababa");
  });

  it("rejects an invalid bounding box before reading the file", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, syntheticPbfFixture());

    await expect(
      new PbfCoverageScanner().scan(filePath, {
        minLat: 9.1,
        maxLat: 8.9,
        minLon: 38.6,
        maxLon: 38.9,
      }),
    ).rejects.toThrow(/Invalid geographic bounding box/);
  });
});

describe("ValidateAddisCoverageUseCase — verified archive before area validation", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "geo-coverage-use-case-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("writes a valid area-specific report and does not expose absolute paths", async () => {
    const pbf = syntheticPbfFixture();
    const archive = makeArchive(root, pbf);
    await archive.ingestUrl(descriptor(pbf));

    const result = await makeUseCase(archive).execute();
    const reportPath = coverageReportPath(root, "geofabrik-ethiopia-osm", VERSION, ADDIS_AREA_ID);
    const reportOnDisk = JSON.parse(fs.readFileSync(reportPath, "utf8"));

    expect(result.valid).toBe(true);
    expect(result.report).toEqual(reportOnDisk);
    expect(result.report.archiveVerified).toBe(true);
    expect(result.report.issues).toEqual([]);
    expect(result.report.stats.nodesInBoundingBox).toBe(1);
    expect(result.report.stats.addisNameHits).toBe(1);
    expect(result.report.generatedAt).toBe("2026-11-27T12:00:00.000Z");
    expect(result.report.notes.join(" ")).toMatch(/not a nationwide coverage claim/i);
    expect(result.relativeDatasetPath).toMatch(/^archive\//);
    expect(result.relativeReportPath).toMatch(/^import-logs\//);
    expect(JSON.stringify(result.report)).not.toContain(root);
  });

  it("fails closed and keeps a failed report when Addis evidence is absent", async () => {
    const pbf = syntheticPbfFixture({ name: "Other Place", insideBbox: false });
    const archive = makeArchive(root, pbf);
    await archive.ingestUrl(descriptor(pbf));

    await expect(makeUseCase(archive).execute()).rejects.toThrow(/coverage validation failed/i);

    const reportPath = coverageReportPath(root, "geofabrik-ethiopia-osm", VERSION, ADDIS_AREA_ID);
    const report = JSON.parse(fs.readFileSync(reportPath, "utf8"));
    expect(report.valid).toBe(false);
    expect(report.issues.join(" ")).toMatch(/bounding box/);
    expect(report.issues.join(" ")).toMatch(/name marker/);
    expect(report.stats.nodesInBoundingBox).toBe(0);
    expect(report.stats.addisNameHits).toBe(0);
    expect(JSON.stringify(report)).not.toContain(root);
  });

  it("declares the Addis validation command in package.json", () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts["geo:validate:addis"]).toContain("scripts/geo-validate.ts");
  });
});
