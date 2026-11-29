import { afterEach, beforeEach, describe, expect, it } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";

import { ImportGazetteerUseCase } from "../../src/application/use-cases/geo/import-gazetteer.use-case";
import { GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION } from "../../src/domain/entities";
import type { GeoDatasetManifest } from "../../src/domain/entities/geo-dataset.entity";
import type { GeoVerificationResult } from "../../src/domain/entities/geo-dataset.entity";
import type { IGeoArchive } from "../../src/domain/interfaces/geo-archive.interface";
import {
  datasetDirectory,
  gazetteerImportCheckpointPath,
  PbfGazetteerReader,
  writeGazetteerImportCheckpoint,
} from "../../src/infrastructure/geodata";

const DATASET_ID = "geofabrik-ethiopia-osm";
const VERSION = "2026-11-26";
const CHECKSUM = "b".repeat(64);
const GRANULARITY = 100;

function encodeVarint(input: number | bigint): Buffer {
  let value = BigInt(input);
  if (value < 0n) throw new Error("negative varint");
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

function zigzagEncode(value: number): bigint {
  const parsed = BigInt(value);
  return (parsed << 1n) ^ (parsed >> 63n);
}

function units(degrees: number): number {
  return Math.round((degrees * 1_000_000_000) / GRANULARITY);
}

function pbfBlock(type: string, blob: Buffer): Buffer {
  const header = Buffer.concat([
    bytesField(1, Buffer.from(type, "utf8")),
    varintField(3, blob.length),
  ]);
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(header.length, 0);
  return Buffer.concat([prefix, header, blob]);
}

const STRINGS = [
  "",
  "name",
  "Addis Building",
  "building",
  "yes",
  "Bole Road",
  "highway",
  "primary",
  "Stadium Relation",
  "type",
  "multipolygon",
  "label",
  "outer",
  "Bole",
  "place",
  "neighbourhood",
];

function sparseNode(id: number, latitude: number, longitude: number, tags?: Array<[number, number]>): Buffer {
  const parts = [
    varintField(1, zigzagEncode(id)),
    varintField(8, zigzagEncode(units(latitude))),
    varintField(9, zigzagEncode(units(longitude))),
  ];
  if (tags) {
    parts.push(
      packedField(2, tags.map(([key]) => key)),
      packedField(3, tags.map(([, value]) => value)),
    );
  }
  return Buffer.concat(parts);
}

function namedWayPbf(options: { omitNode?: number; omitRelation?: boolean; maxRefs?: number } = {}): Buffer {
  const stringTable = bytesField(
    1,
    Buffer.concat(STRINGS.map((value) => bytesField(1, Buffer.from(value, "utf8")))),
  );

  const nodeDefinitions: Array<[number, number, number, Array<[number, number]>?]> = [
    [1, 9.0, 38.7],
    [2, 9.0, 38.701],
    [3, 9.001, 38.701],
    [4, 9.001, 38.7],
    [5, 9.01, 38.76],
    [6, 9.012, 38.762],
    [7, 9.0005, 38.7005],
    [100, 9.02, 38.77, [[1, 13], [14, 15]]],
  ];
  const nodes = nodeDefinitions
    .filter(([id]) => id !== options.omitNode)
    .map(([id, lat, lon, tags]) => sparseNode(id, lat, lon, tags));

  // Way 500: closed square -> Polygon. Refs are delta coded (1,2,3,4,1).
  const closedRefs = [1, 1, 1, 1, -3];
  // Way 501: open line -> LineString. Refs 5,6.
  const lineRefs = [5, 1];
  const wayA = Buffer.concat([
    varintField(1, 500),
    packedField(2, [1, 3]),
    packedField(3, [2, 4]),
    packedField(8, closedRefs.slice(0, options.maxRefs ?? closedRefs.length).map(zigzagEncode)),
  ]);
  const wayB = Buffer.concat([
    varintField(1, 501),
    packedField(2, [1, 6]),
    packedField(3, [5, 7]),
    packedField(8, lineRefs.map(zigzagEncode)),
  ]);

  // Relation 700: label node 7 + outer way 500 -> GeometryCollection.
  const relation = Buffer.concat([
    varintField(1, 700),
    packedField(2, [1, 9]),
    packedField(3, [8, 10]),
    packedField(8, [11, 12]),
    packedField(9, [zigzagEncode(7), zigzagEncode(493)]),
    packedField(10, [0, 1]),
  ]);

  const primitiveBlock = Buffer.concat([
    stringTable,
    bytesField(2, Buffer.concat(nodes.map((node) => bytesField(1, node)))),
    bytesField(2, Buffer.concat([bytesField(3, wayA), bytesField(3, wayB)])),
    ...(options.omitRelation ? [] : [bytesField(2, bytesField(4, relation))]),
    varintField(17, GRANULARITY),
    varintField(19, 0),
    varintField(20, 0),
  ]);
  const headerBlock = Buffer.concat([
    bytesField(4, Buffer.from("OsmSchema-V0.6", "utf8")),
    bytesField(4, Buffer.from("DenseNodes", "utf8")),
  ]);

  return Buffer.concat([
    pbfBlock("OSMHeader", bytesField(3, zlib.deflateSync(headerBlock))),
    pbfBlock("OSMData", bytesField(3, zlib.deflateSync(primitiveBlock))),
  ]);
}

function makeManifest(sizeBytes: number): GeoDatasetManifest {
  return {
    schemaVersion: 1,
    datasetId: DATASET_ID,
    version: VERSION,
    category: "osm",
    source: "Geofabrik",
    sourceUrl: "https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf",
    originalFilename: "ethiopia-latest.osm.pbf",
    filename: "fixture.osm.pbf",
    format: "osm.pbf",
    downloadedAt: "2026-11-26T00:00:00.000Z",
    coverage: "Ethiopia",
    license: "ODbL-1.0",
    licenseUrl: "https://opendatacommons.org/licenses/odbl/1-0/",
    attribution: "© OpenStreetMap contributors",
    sizeBytes,
    checksumAlgorithm: "sha256",
    checksum: CHECKSUM,
    status: "archived",
    importStatus: "pending",
    secondaryCopyStatus: "copied",
  };
}

function makeArchive(root: string, pbf: Buffer): IGeoArchive {
  const manifest = makeManifest(pbf.length);
  const datasetPath = path.join(
    datasetDirectory(root, manifest.category, manifest.datasetId, manifest.version),
    manifest.filename,
  );
  fs.mkdirSync(path.dirname(datasetPath), { recursive: true });
  fs.writeFileSync(datasetPath, pbf);

  return {
    rootPath: root,
    initialize: async () => undefined,
    ingestUrl: async () => manifest,
    getManifest: async () => manifest,
    verifyDataset: async (): Promise<GeoVerificationResult> => ({
      valid: true,
      issues: [],
      sha256: CHECKSUM,
    }),
    inventory: async () => [],
    storageReport: async () => ({}) as never,
  };
}

const PROVENANCE = {
  datasetId: DATASET_ID,
  version: VERSION,
  source: "Geofabrik",
  sourceUrl: "https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf",
  license: "ODbL-1.0",
  attribution: "© OpenStreetMap contributors",
  checksum: CHECKSUM,
};

describe("PbfGazetteerReader — opt-in named way/relation geometry extraction", () => {
  let root: string;
  let filePath: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "gazetteer-geometry-test-"));
    filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, namedWayPbf());
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  async function read(options: Parameters<PbfGazetteerReader["read"]>[0] = {} as never) {
    const candidates: Array<{
      objectType: string;
      objectId: string;
      provider?: string;
      latitude: number;
      longitude: number;
      geometry?: unknown;
      representativePoint?: unknown;
      sourceKey: string;
    }> = [];
    const result = await new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-geometry",
      provenance: PROVENANCE,
      batchSize: 20,
      maxBatches: 5,
      maxRecords: 50,
      onBatch: (batch) => {
        candidates.push(...batch.candidates);
      },
      ...options,
    });
    return { result, candidates };
  }

  it("keeps node-only behavior when geometry extraction is disabled", async () => {
    const { result, candidates } = await read();

    expect(candidates.map((candidate) => candidate.objectType)).toEqual(["node"]);
    expect(result.progress.waysScanned).toBeUndefined();
    expect(result.progress.candidatesQueued).toBe(1);
  });

  it("extracts a closed way as a Polygon with a derived centroid representative point", async () => {
    const { result, candidates } = await read({
      extractGeometry: true,
      geometryOnly: true,
    });

    const polygon = candidates.find((candidate) => candidate.objectId === "500");
    expect(polygon).toBeDefined();
    expect(polygon?.objectType).toBe("way");
    expect(polygon?.provider).toBe("OPEN_STREET_MAP");
    expect(polygon?.geometry).toMatchObject({ type: "Polygon" });
    expect(polygon?.representativePoint).toMatchObject({ derivation: "polygon_centroid" });
    expect(polygon?.latitude).toBeCloseTo(9.0005, 5);
    expect(polygon?.longitude).toBeCloseTo(38.7005, 5);
    expect(result.progress).toMatchObject({
      waysScanned: 2,
      waysWithNames: 2,
      relationsScanned: 1,
      relationsWithNames: 1,
      geometryCandidatesQueued: 3,
      nodesWithNames: 0,
    });
  });

  it("extracts an open way as a LineString with a midpoint representative point", async () => {
    const { candidates } = await read({ extractGeometry: true, geometryOnly: true });

    const line = candidates.find((candidate) => candidate.objectId === "501");
    expect(line?.geometry).toMatchObject({ type: "LineString" });
    expect(line?.representativePoint).toMatchObject({ derivation: "line_midpoint" });
    expect(line?.latitude).toBeCloseTo(9.011, 4);
    expect(line?.longitude).toBeCloseTo(38.761, 4);
  });

  it("keeps relation members as a GeometryCollection and uses a label node point", async () => {
    const { candidates } = await read({ extractGeometry: true, geometryOnly: true });

    const relation = candidates.find((candidate) => candidate.objectId === "700");
    expect(relation?.objectType).toBe("relation");
    expect(relation?.geometry).toMatchObject({ type: "GeometryCollection" });
    expect(relation?.representativePoint).toMatchObject({ derivation: "label_node" });
    expect(relation?.latitude).toBeCloseTo(9.0005, 5);
    expect(relation?.longitude).toBeCloseTo(38.7005, 5);
  });

  it("skips ways with unresolved nodes instead of inventing a point", async () => {
    fs.writeFileSync(filePath, namedWayPbf({ omitNode: 2 }));
    const { result, candidates } = await read({ extractGeometry: true, geometryOnly: true });

    expect(candidates.some((candidate) => candidate.objectId === "500")).toBe(false);
    expect(candidates.some((candidate) => candidate.objectId === "700")).toBe(false);
    expect(result.progress.objectsWithIncompleteGeometry).toBeGreaterThan(0);
  });

  it("bounds the node coordinate index and reports dropped nodes", async () => {
    const { result, candidates } = await read({
      extractGeometry: true,
      geometryOnly: true,
      maxGeometryNodes: 3,
    });

    expect(candidates).toHaveLength(0);
    expect(result.progress.geometryNodesStored).toBe(3);
    expect(result.progress.geometryNodesDropped).toBeGreaterThan(0);
    expect(result.progress.objectsWithIncompleteGeometry).toBeGreaterThan(0);
  });

  it("produces deterministic source keys for geometry candidates across replays", async () => {
    const first = await read({ extractGeometry: true, geometryOnly: true });
    const second = await read({ extractGeometry: true, geometryOnly: true });

    expect(second.candidates.map((candidate) => candidate.sourceKey)).toEqual(
      first.candidates.map((candidate) => candidate.sourceKey),
    );
  });

  it("replays and skips geometry batches from a validated checkpoint", async () => {
    const options = {
      batchSize: 1,
      maxBatches: 3,
      maxRecords: 3,
      extractGeometry: true,
      geometryOnly: true,
    };
    const first = await read(options);
    const checkpoints = first.result.progress.lastSourceKey
      ? [{ batchNumber: 1, lastSourceKey: first.candidates[0].sourceKey }]
      : [];
    const checkpointPath = gazetteerImportCheckpointPath(root, DATASET_ID, VERSION);
    await writeGazetteerImportCheckpoint(root, {
      schemaVersion: GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION,
      kind: "gazetteer-import-checkpoint",
      datasetId: DATASET_ID,
      version: VERSION,
      datasetChecksum: CHECKSUM,
      importBatchId: "batch-geometry",
      dryRun: true,
      config: {
        batchSize: options.batchSize,
        maxBatches: options.maxBatches,
        maxRecords: options.maxRecords,
        maxConcurrency: 1,
        extractGeometry: true,
        geometryOnly: true,
        maxGeometryNodes: 2_000_000,
      },
      completedBatches: checkpoints,
      candidatesCompleted: checkpoints.length,
      applied: { sinkConfigured: false, inserted: 0, skipped: 0, failed: 0 },
      updatedAt: "2026-11-26T12:00:00.000Z",
    });

    const resumed = await read({
      ...options,
      resume: {
        completedBatches: checkpoints.length,
        batchCheckpoints: checkpoints,
      },
    });

    expect(fs.existsSync(checkpointPath)).toBe(true);
    expect(resumed.candidates).toHaveLength(2);
    expect(resumed.result.progress.resumedBatchesSkipped).toBe(1);
  });
});

describe("ImportGazetteerUseCase — geometry mode identity and reporting", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "gazetteer-geometry-use-case-"));
    fs.writeFileSync(path.join(root, "fixture.osm.pbf"), namedWayPbf());
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function makeUseCase(extractGeometry: boolean, geometryOnly: boolean) {
    return new ImportGazetteerUseCase({
      archive: makeArchive(root, namedWayPbf()),
      reader: new PbfGazetteerReader(),
      datasetId: DATASET_ID,
      version: VERSION,
      dryRun: true,
      batchSize: 20,
      maxBatches: 5,
      maxRecords: 50,
      extractGeometry,
      geometryOnly,
      now: () => new Date("2026-11-26T12:00:00.000Z"),
    });
  }

  it("gives geometry runs a distinct batch identity and records their config", async () => {
    const nodes = await makeUseCase(false, false).execute();
    const geometry = await makeUseCase(true, true).execute();

    expect(geometry.report.importBatchId).not.toBe(nodes.report.importBatchId);
    expect(geometry.report.config).toMatchObject({
      extractGeometry: true,
      geometryOnly: true,
      maxGeometryNodes: 2_000_000,
    });
    expect(geometry.report.progress.geometryCandidatesQueued).toBe(3);
    expect(geometry.report.notes.join(" ")).toMatch(/representative points/i);
  });
});
