import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";

import { ImportGazetteerUseCase } from "../../src/application/use-cases/geo/import-gazetteer.use-case";
import {
  GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION,
  gazetteerBoundingBoxKey,
  type GazetteerImportBoundingBox,
  type GazetteerImportCheckpoint,
  type GazetteerImportReport,
} from "../../src/domain/entities";
import type { GeoDatasetManifest } from "../../src/domain/entities/geo-dataset.entity";
import type { IGeoArchive } from "../../src/domain/interfaces/geo-archive.interface";
import type { IGazetteerImportSink } from "../../src/domain/interfaces/gazetteer-import-sink.interface";
import type { IGazetteerRecordReader } from "../../src/domain/interfaces/gazetteer-record-reader.interface";
import {
  datasetDirectory,
  gazetteerImportCheckpointPath,
  gazetteerImportReportPath,
  PbfGazetteerReader,
  writeGazetteerImportCheckpoint,
} from "../../src/infrastructure/geodata";

const DATASET_ID = "geofabrik-ethiopia-osm";
const VERSION = "2026-11-27";
const CHECKSUM = "a".repeat(64);
const NOW = () => new Date("2026-11-27T12:00:00.000Z");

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

function pbfBlock(type: string, blob: Buffer): Buffer {
  const header = Buffer.concat([
    bytesField(1, Buffer.from(type, "utf8")),
    varintField(3, blob.length),
  ]);
  const prefix = Buffer.alloc(4);
  prefix.writeUInt32BE(header.length, 0);
  return Buffer.concat([prefix, header, blob]);
}

function namedNodePbf(options: { malformedLastNode?: boolean } = {}): Buffer {
  const granularity = 100;
  const toUnits = (degrees: number): number => Math.round((degrees * 1_000_000_000) / granularity);
  const strings = [
    "",
    "name",
    "Addis Ababa",
    "place",
    "city",
    "name:am",
    "አዲስ አበባ",
    "amenity",
    "cafe",
  ];
  const stringTable = bytesField(
    1,
    Buffer.concat(strings.map((value) => bytesField(1, Buffer.from(value, "utf8")))),
  );

  const firstLat = toUnits(9.032);
  const firstLon = toUnits(38.746);
  const secondLatDelta = toUnits(0.0001);
  const secondLonDelta = toUnits(0.0002);
  const denseNodes = Buffer.concat([
    packedField(1, [zigzagEncode(1), zigzagEncode(1), zigzagEncode(1), zigzagEncode(1)]),
    packedField(8, [
      zigzagEncode(firstLat),
      zigzagEncode(secondLatDelta),
      zigzagEncode(0),
      zigzagEncode(0),
    ]),
    packedField(9, [
      zigzagEncode(firstLon),
      zigzagEncode(secondLonDelta),
      zigzagEncode(0),
      zigzagEncode(0),
    ]),
    packedField(
      10,
      options.malformedLastNode
        ? [1, 2, 3, 4, 0, 1, 6, 5, 6, 7, 8, 0, 1, 2, 0, 1]
        : [1, 2, 3, 4, 0, 1, 6, 5, 6, 7, 8, 0, 1, 2, 0, 1, 2, 0],
    ),
  ]);
  const primitiveGroup = bytesField(2, bytesField(2, denseNodes));
  const primitiveBlock = Buffer.concat([
    stringTable,
    primitiveGroup,
    varintField(17, granularity),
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

function operatorAtmNodePbf(): Buffer {
  const granularity = 100;
  const toUnits = (degrees: number): number => Math.round((degrees * 1_000_000_000) / granularity);
  const strings = [
    "",
    "amenity",
    "atm",
    "operator",
    "CBE",
    "operator:am",
    "የኢትዮጵያ ንግድ ባንክ",
  ];
  const stringTable = bytesField(
    1,
    Buffer.concat(strings.map((value) => bytesField(1, Buffer.from(value, "utf8")))),
  );
  const denseNodes = Buffer.concat([
    packedField(1, [zigzagEncode(1)]),
    packedField(8, [zigzagEncode(toUnits(9.0))]),
    packedField(9, [zigzagEncode(toUnits(38.75))]),
    packedField(10, [1, 2, 3, 4, 5, 6, 0]),
  ]);
  const primitiveGroup = bytesField(2, bytesField(2, denseNodes));
  const primitiveBlock = Buffer.concat([
    stringTable,
    primitiveGroup,
    varintField(17, granularity),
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

function taggedNodePbf(tags: Record<string, string>): Buffer {
  const granularity = 100;
  const toUnits = (degrees: number): number => Math.round((degrees * 1_000_000_000) / granularity);
  const strings = [""];
  const stringIndex = new Map<string, number>();
  const indexOf = (value: string): number => {
    let index = stringIndex.get(value);
    if (index === undefined) {
      index = strings.length;
      strings.push(value);
      stringIndex.set(value, index);
    }
    return index;
  };
  const keys: number[] = [];
  const vals: number[] = [];
  for (const [key, value] of Object.entries(tags)) {
    keys.push(indexOf(key));
    vals.push(indexOf(value));
  }
  const stringTable = bytesField(
    1,
    Buffer.concat(strings.map((value) => bytesField(1, Buffer.from(value, "utf8")))),
  );
  const node = Buffer.concat([
    varintField(1, zigzagEncode(1)),
    varintField(8, zigzagEncode(toUnits(9.0))),
    varintField(9, zigzagEncode(toUnits(38.75))),
    packedField(2, keys),
    packedField(3, vals),
  ]);
  const primitiveGroup = bytesField(1, node);
  const primitiveBlock = Buffer.concat([
    stringTable,
    bytesField(2, primitiveGroup),
    varintField(17, granularity),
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
    downloadedAt: "2026-11-27T00:00:00.000Z",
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
    verifyDataset: async () => ({ valid: true, issues: [], sha256: CHECKSUM }),
    inventory: async () => [],
    storageReport: async () => ({}) as never,
  };
}

describe("PbfGazetteerReader — bounded archived PBF extraction", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "gazetteer-import-test-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("extracts named OSM nodes with provenance, stable keys and duplicate suppression", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, namedNodePbf());
    const batches: string[][] = [];

    const result = await new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-1",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://download.geofabrik.de/africa/ethiopia-latest.osm.pbf",
        license: "ODbL-1.0",
        attribution: "© OpenStreetMap contributors",
        checksum: CHECKSUM,
      },
      batchSize: 5,
      maxBatches: 2,
      maxRecords: 10,
      onBatch: (batch) => {
        batches.push(batch.candidates.map((candidate) => candidate.sourceKey));
      },
    });

    expect(result.failures).toEqual([]);
    expect(result.progress).toMatchObject({
      blocksScanned: 2,
      blocksDecompressed: 2,
      nodesScanned: 4,
      nodesWithNames: 4,
      candidatesQueued: 3,
      duplicatesSuppressed: 1,
      failureCount: 0,
    });
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(3);
    expect(new Set(batches[0]).size).toBe(3);
    expect(result.duplicates).toHaveLength(1);
  });

  it("uses source operator tags as ATM icon names without inventing translations", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, operatorAtmNodePbf());
    const candidates: Array<{
      name: string;
      names: Array<{ value: string; language?: string; nameType: string }>;
      category?: string;
      tags: Record<string, string>;
    }> = [];

    const result = await new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-atm",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
        license: "ODbL-1.0",
        attribution: "© OpenStreetMap contributors",
        checksum: CHECKSUM,
      },
      batchSize: 5,
      maxBatches: 1,
      maxRecords: 5,
      onBatch: (batch) => {
        candidates.push(...batch.candidates);
      },
    });

    expect(result.progress.nodesWithNames).toBe(1);
    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.name).toBe("CBE");
    expect(candidates[0]?.category).toBe("atm");
    expect(candidates[0]?.names).toEqual([
      { value: "CBE", normalizedValue: "cbe", nameType: "primary" },
      {
        value: "የኢትዮጵያ ንግድ ባንክ",
        normalizedValue: "የኢትዮጵያ ንግድ ባንክ",
        language: "am",
        nameType: "alternate",
      },
    ]);
    expect(candidates[0]?.tags).toMatchObject({
      amenity: "atm",
      operator: "CBE",
      "operator:am": "የኢትዮጵያ ንግድ ባንክ",
    });
  });

  it("uses source-provided brand and alternate name tags when no name tag exists", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, taggedNodePbf({
      shop: "car",
      brand: "Toyota",
      official_name: "Toyota Ethiopia",
      alt_name: "Toyota Motors",
    }));
    const candidates: Array<{ name: string; names: Array<{ value: string; nameType: string }>; tags: Record<string, string> }> = [];

    await new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-brand",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
        license: "ODbL-1.0",
        attribution: "© OpenStreetMap contributors",
        checksum: CHECKSUM,
      },
      batchSize: 5,
      maxBatches: 1,
      maxRecords: 5,
      onBatch: (batch) => { candidates.push(...batch.candidates); },
    });

    expect(candidates).toHaveLength(1);
    expect(candidates[0]?.name).toBe("Toyota Ethiopia");
    expect(candidates[0]?.names.map((entry) => entry.value)).toEqual([
      "Toyota Ethiopia",
      "Toyota Motors",
      "Toyota",
    ]);
    expect(candidates[0]?.tags).toMatchObject({
      brand: "Toyota",
      official_name: "Toyota Ethiopia",
      alt_name: "Toyota Motors",
    });
  });

  it("uses the operator tag for POIs but not utility objects", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    const readTags = async (tags: Record<string, string>) => {
      fs.writeFileSync(filePath, taggedNodePbf(tags));
      const candidates: Array<{ name: string; tags: Record<string, string> }> = [];
      await new PbfGazetteerReader().read({
        filePath,
        importBatchId: "batch-operator",
        provenance: {
          datasetId: DATASET_ID,
          version: VERSION,
          source: "Geofabrik",
          sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
          license: "ODbL-1.0",
          attribution: "© OpenStreetMap contributors",
          checksum: CHECKSUM,
        },
        batchSize: 5,
        maxBatches: 1,
        maxRecords: 5,
        onBatch: (batch) => { candidates.push(...batch.candidates); },
      });
      return candidates;
    };

    const fuel = await readTags({ amenity: "fuel", operator: "YBP" });
    expect(fuel).toHaveLength(1);
    expect(fuel[0]?.name).toBe("YBP");
    expect(fuel[0]?.tags).toMatchObject({ amenity: "fuel", operator: "YBP" });

    const power = await readTags({ power: "line", operator: "Ethiopian Electric Power" });
    expect(power).toEqual([]);
  });

  it("filters named nodes outside an inclusive bbox before queuing them", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, namedNodePbf());
    const batches: string[][] = [];

    const result = await new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-1",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
        license: "ODbL-1.0",
        checksum: CHECKSUM,
      },
      batchSize: 5,
      maxBatches: 2,
      maxRecords: 10,
      bbox: {
        minLatitude: 9.0319,
        minLongitude: 38.7459,
        maxLatitude: 9.03205,
        maxLongitude: 38.747,
      },
      onBatch: (batch) => {
        batches.push(batch.candidates.map((candidate) => candidate.sourceKey));
      },
    });

    expect(result.failures).toEqual([]);
    expect(result.progress).toMatchObject({
      nodesScanned: 4,
      nodesWithNames: 1,
      namedNodesOutsideBbox: 3,
      candidatesQueued: 1,
      duplicatesSuppressed: 0,
    });
    expect(batches).toHaveLength(1);
    expect(batches[0]).toHaveLength(1);
  });

  it("stops at the configured batch and record limits", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, namedNodePbf());
    const reader = new PbfGazetteerReader();
    const onBatch = vi.fn();

    const result = await reader.read({
      filePath,
      importBatchId: "batch-1",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
        license: "ODbL-1.0",
        checksum: CHECKSUM,
      },
      batchSize: 1,
      maxBatches: 1,
      maxRecords: 1,
      onBatch,
    });

    expect(onBatch).toHaveBeenCalledTimes(1);
    expect(result.progress.candidatesQueued).toBe(1);
    expect(result.progress.stoppedByLimit).toBe(true);
  });

  it("reports malformed dense tag records without inventing candidates", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, namedNodePbf({ malformedLastNode: true }));

    const result = await new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-1",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
        license: "ODbL-1.0",
        checksum: CHECKSUM,
      },
      batchSize: 5,
      maxBatches: 2,
      maxRecords: 10,
      onBatch: () => undefined,
    });

    expect(result.progress.failureCount).toBe(1);
    expect(result.failures[0].reason).toMatch(/unpaired key/);
    expect(result.progress.candidatesQueued).toBe(3);
  });

  it("reports a truncated archived PBF as an explicit read failure", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    const pbf = namedNodePbf();
    fs.writeFileSync(filePath, pbf.subarray(0, pbf.length - 5));

    await expect(new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-1",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
        license: "ODbL-1.0",
        checksum: CHECKSUM,
      },
      batchSize: 5,
      maxBatches: 2,
      maxRecords: 10,
      onBatch: () => undefined,
    })).rejects.toThrow(/Truncated OSM PBF/);
  });

  it("propagates an interrupted onBatch callback without queuing more batches", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, namedNodePbf());
    const onBatch = vi.fn(async () => {
      throw new Error("sink interrupted");
    });

    await expect(new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-1",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
        license: "ODbL-1.0",
        checksum: CHECKSUM,
      },
      batchSize: 1,
      maxBatches: 2,
      maxRecords: 3,
      onBatch,
    })).rejects.toThrow(/sink interrupted/);

    expect(onBatch).toHaveBeenCalledTimes(1);
  });

  it("resumes after checkpointed batches without re-emitting them", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, namedNodePbf());
    const provenance = {
      datasetId: DATASET_ID,
      version: VERSION,
      source: "Geofabrik",
      sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
      license: "ODbL-1.0",
      checksum: CHECKSUM,
    };
    let firstSourceKey = "";

    await new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-1",
      provenance,
      batchSize: 1,
      maxBatches: 1,
      maxRecords: 1,
      onBatch: (batch) => {
        firstSourceKey = batch.candidates[0].sourceKey;
      },
    });
    expect(firstSourceKey).not.toBe("");

    const resumedBatchNumbers: number[] = [];
    const result = await new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-1",
      provenance,
      batchSize: 1,
      maxBatches: 3,
      maxRecords: 3,
      resume: {
        completedBatches: 1,
        batchCheckpoints: [{ batchNumber: 1, lastSourceKey: firstSourceKey }],
      },
      onBatch: (batch) => {
        resumedBatchNumbers.push(batch.batchNumber);
      },
    });

    expect(resumedBatchNumbers).toEqual([2, 3]);
    expect(result.progress).toMatchObject({
      candidatesQueued: 2,
      resumedBatchesSkipped: 1,
      resumedCandidatesSkipped: 1,
      stoppedByLimit: true,
    });
    expect(result.failures).toEqual([]);
  });

  it("fails closed when a resume checkpoint does not match dataset playback", async () => {
    const filePath = path.join(root, "fixture.osm.pbf");
    fs.writeFileSync(filePath, namedNodePbf());

    await expect(new PbfGazetteerReader().read({
      filePath,
      importBatchId: "batch-1",
      provenance: {
        datasetId: DATASET_ID,
        version: VERSION,
        source: "Geofabrik",
        sourceUrl: "https://example.invalid/ethiopia.osm.pbf",
        license: "ODbL-1.0",
        checksum: CHECKSUM,
      },
      batchSize: 1,
      maxBatches: 3,
      maxRecords: 3,
      resume: {
        completedBatches: 1,
        batchCheckpoints: [{ batchNumber: 1, lastSourceKey: "not-a-real-source-key" }],
      },
      onBatch: () => undefined,
    })).rejects.toThrow(/does not match archived dataset playback/);
  });
});

describe("ImportGazetteerUseCase — dry-run first and replay-safe planning", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "gazetteer-use-case-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  function makeUseCase(overrides: {
    dryRun?: boolean;
    sink?: IGazetteerImportSink;
    batchSize?: number;
    maxBatches?: number;
    maxRecords?: number;
    maxConcurrency?: number;
    resume?: boolean;
    bbox?: GazetteerImportBoundingBox;
    archive?: IGeoArchive;
    reader?: IGazetteerRecordReader;
  } = {}): ImportGazetteerUseCase {
    return new ImportGazetteerUseCase({
      archive: makeArchive(root, namedNodePbf()),
      reader: new PbfGazetteerReader(),
      datasetId: DATASET_ID,
      version: VERSION,
      dryRun: true,
      batchSize: 5,
      maxBatches: 2,
      maxRecords: 10,
      now: NOW,
      ...overrides,
    });
  }

  async function seedCheckpoint(
    report: GazetteerImportReport,
    overrides: Partial<GazetteerImportCheckpoint> = {},
  ): Promise<GazetteerImportCheckpoint> {
    const completedBatches = overrides.completedBatches ?? report.batches.slice(0, 1).map((batch) => ({
      batchNumber: batch.batchNumber,
      candidateCount: batch.candidateCount,
      firstSourceKey: batch.firstSourceKey,
      lastSourceKey: batch.lastSourceKey,
    }));
    const checkpoint: GazetteerImportCheckpoint = {
      schemaVersion: GAZETTEER_IMPORT_CHECKPOINT_SCHEMA_VERSION,
      kind: "gazetteer-import-checkpoint",
      datasetId: report.datasetId,
      version: report.version,
      datasetChecksum: report.datasetChecksum,
      importBatchId: report.importBatchId,
      dryRun: true,
      config: {
        batchSize: report.config.batchSize,
        maxBatches: report.config.maxBatches,
        maxRecords: report.config.maxRecords,
        maxConcurrency: report.config.maxConcurrency ?? 1,
      },
      completedBatches,
      candidatesCompleted: completedBatches.reduce(
        (total, batch) => total + batch.candidateCount,
        0,
      ),
      applied: { ...report.applied },
      updatedAt: report.generatedAt,
      ...overrides,
    };
    await writeGazetteerImportCheckpoint(root, checkpoint);
    return checkpoint;
  }

  it("writes a dry-run report without calling a sink and keeps paths private", async () => {
    const applyBatch = vi.fn(async () => ({ inserted: 1, skipped: 0, failed: 0 }));
    const result = await makeUseCase({ sink: { applyBatch } }).execute();
    const reportPath = gazetteerImportReportPath(root, DATASET_ID, VERSION);
    const onDisk = JSON.parse(fs.readFileSync(reportPath, "utf8"));

    expect(applyBatch).not.toHaveBeenCalled();
    expect(result.report).toEqual(onDisk);
    expect(result.report.status).toBe("dry_run");
    expect(result.report.applied.inserted).toBe(0);
    expect(result.report.progress.candidatesQueued).toBe(3);
    expect(result.report.progress.duplicatesSuppressed).toBe(1);
    expect(result.report.archiveVerified).toBe(true);
    expect(result.report.generatedAt).toBe("2026-11-27T12:00:00.000Z");
    expect(result.report.notes.join(" ")).toMatch(/not a nationwide coverage claim/i);
    expect(result.relativeDatasetPath).toMatch(/^archive\//);
    expect(result.relativeReportPath).toMatch(/^import-logs\//);
    expect(JSON.stringify(result.report)).not.toContain(root);
  });

  it("uses a deterministic import batch id and source keys across replays", async () => {
    const first = await makeUseCase().execute();
    const second = await makeUseCase().execute();

    expect(second.report.importBatchId).toBe(first.report.importBatchId);
    expect(second.report.batches[0].firstSourceKey).toBe(first.report.batches[0].firstSourceKey);
  });

  it("records the bbox in report config and includes it in the import batch identity", async () => {
    const bbox: GazetteerImportBoundingBox = {
      minLatitude: 9,
      minLongitude: 38.7,
      maxLatitude: 9.1,
      maxLongitude: 38.8,
    };
    const unbounded = await makeUseCase().execute();
    const bounded = await makeUseCase({ bbox }).execute();

    expect(bounded.report.config.bbox).toEqual(bbox);
    expect(bounded.report.notes.join(" ")).toContain(gazetteerBoundingBoxKey(bbox));
    expect(bounded.report.importBatchId).not.toBe(unbounded.report.importBatchId);
  });

  it("fails closed when a resume checkpoint has a different bbox", async () => {
    const bbox: GazetteerImportBoundingBox = {
      minLatitude: 9,
      minLongitude: 38.7,
      maxLatitude: 9.1,
      maxLongitude: 38.8,
    };
    const seed = await makeUseCase({ bbox, batchSize: 1, maxBatches: 3, maxRecords: 3 }).execute();
    await seedCheckpoint(seed.report, {
      config: {
        ...seed.report.config,
        maxConcurrency: 1,
        bbox: { ...bbox, maxLatitude: 9.2 },
      },
    });
    const reader = { read: vi.fn() } as unknown as IGazetteerRecordReader;

    await expect(makeUseCase({ resume: true, bbox, reader }).execute()).rejects.toThrow(
      /checkpoint does not match dataset\/config/,
    );
    expect(reader.read).not.toHaveBeenCalled();
  });

  it("refuses an apply request when no sink is configured", async () => {
    await expect(makeUseCase({ dryRun: false }).execute()).rejects.toThrow(
      /explicitly configured import sink/,
    );
  });

  it("applies only through an injected sink and records bounded counts", async () => {
    const applyBatch = vi.fn(async () => ({ inserted: 2, skipped: 0, failed: 0 }));
    const result = await makeUseCase({ dryRun: false, sink: { applyBatch } }).execute();

    expect(applyBatch).toHaveBeenCalledTimes(1);
    expect(result.report.status).toBe("applied");
    expect(result.report.applied).toEqual({
      sinkConfigured: true,
      inserted: 2,
      skipped: 0,
      failed: 0,
    });
  });

  it("bounds apply-mode sink concurrency without reordering batch summaries", async () => {
    let active = 0;
    let maxActive = 0;
    const applyBatch = vi.fn(async () => {
      active++;
      maxActive = Math.max(maxActive, active);
      await new Promise((resolve) => setTimeout(resolve, 10));
      active--;
      return { inserted: 1, skipped: 0, failed: 0 };
    });

    const result = await makeUseCase({
      dryRun: false,
      sink: { applyBatch },
      batchSize: 1,
      maxBatches: 3,
      maxRecords: 3,
      maxConcurrency: 2,
    }).execute();

    expect(applyBatch).toHaveBeenCalledTimes(3);
    expect(maxActive).toBeGreaterThan(1);
    expect(maxActive).toBeLessThanOrEqual(2);
    expect(result.report.batches.map((batch) => batch.batchNumber)).toEqual([1, 2, 3]);
    expect(result.report.config.maxConcurrency).toBe(2);
  });

  it("reports sink failures after all bounded workers settle", async () => {
    const applyBatch = vi.fn(async () => { throw new Error("sink unavailable"); });
    await expect(
      makeUseCase({ dryRun: false, sink: { applyBatch }, maxConcurrency: 2 }).execute(),
    ).rejects.toThrow(/sink unavailable/);
  });

  it("refuses an unverified dataset before reading or applying anything", async () => {
    const archive: IGeoArchive = {
      ...makeArchive(root, namedNodePbf()),
      verifyDataset: vi.fn(async () => ({
        valid: false,
        issues: ["checksum mismatch"],
        sha256: CHECKSUM,
      })),
    };
    const reader = { read: vi.fn() } as unknown as IGazetteerRecordReader;
    const applyBatch = vi.fn(async () => ({ inserted: 1, skipped: 0, failed: 0 }));

    await expect(
      makeUseCase({ archive, reader, dryRun: false, sink: { applyBatch } }).execute(),
    ).rejects.toThrow(/verification failed/);

    expect(archive.verifyDataset).toHaveBeenCalledTimes(1);
    expect(reader.read).not.toHaveBeenCalled();
    expect(applyBatch).not.toHaveBeenCalled();
  });

  it("writes a truthful dry-run failure report for an interrupted source read", async () => {
    const applyBatch = vi.fn(async () => ({ inserted: 1, skipped: 0, failed: 0 }));
    const reader = {
      read: vi.fn(async () => { throw new Error("reader interrupted"); }),
    } as unknown as IGazetteerRecordReader;

    await expect(makeUseCase({ reader, sink: { applyBatch } }).execute()).rejects.toThrow(
      /reader interrupted/,
    );

    const onDisk = JSON.parse(
      fs.readFileSync(gazetteerImportReportPath(root, DATASET_ID, VERSION), "utf8"),
    ) as {
      status: string;
      applied: { inserted: number };
      progress: { candidatesQueued: number };
      failures: Array<{ reason: string }>;
    };
    expect(onDisk.status).toBe("dry_run");
    expect(onDisk.applied.inserted).toBe(0);
    expect(onDisk.progress.candidatesQueued).toBe(0);
    expect(onDisk.failures.map((failure) => failure.reason).join(" ")).toContain(
      "reader interrupted",
    );
    expect(applyBatch).not.toHaveBeenCalled();
  });

  it("resumes from a validated checkpoint without re-emitting completed batches", async () => {
    const seed = await makeUseCase({ batchSize: 1, maxBatches: 3, maxRecords: 3 }).execute();
    await seedCheckpoint(seed.report);

    const resumed = await makeUseCase({
      resume: true,
      batchSize: 1,
      maxBatches: 3,
      maxRecords: 3,
    }).execute();

    expect(resumed.report.batches.map((batch) => batch.batchNumber)).toEqual([1, 2, 3]);
    expect(resumed.report.progress.candidatesQueued).toBe(2);
    expect(resumed.report.resume).toMatchObject({
      resumed: true,
      checkpointValidated: true,
      completedBatchesBeforeResume: 1,
      candidatesCompletedBeforeResume: 1,
      skippedBatches: 1,
      skippedCandidates: 1,
      noNewCandidates: false,
    });

    const onDisk = JSON.parse(
      fs.readFileSync(gazetteerImportCheckpointPath(root, DATASET_ID, VERSION), "utf8"),
    ) as GazetteerImportCheckpoint;
    expect(onDisk.completedBatches).toHaveLength(3);
    expect(onDisk.candidatesCompleted).toBe(3);
  });

  it("completes a resumed run without new candidates when prior batches hit the limits", async () => {
    const seed = await makeUseCase({ batchSize: 1, maxBatches: 3, maxRecords: 3 }).execute();
    await seedCheckpoint(seed.report, {
      completedBatches: seed.report.batches.map((batch) => ({
        batchNumber: batch.batchNumber,
        candidateCount: batch.candidateCount,
        firstSourceKey: batch.firstSourceKey,
        lastSourceKey: batch.lastSourceKey,
      })),
    });

    const resumed = await makeUseCase({
      resume: true,
      batchSize: 1,
      maxBatches: 3,
      maxRecords: 3,
    }).execute();

    expect(resumed.report.progress.candidatesQueued).toBe(0);
    expect(resumed.report.resume).toMatchObject({
      resumed: true,
      skippedBatches: 3,
      skippedCandidates: 3,
      noNewCandidates: true,
    });
    expect(resumed.report.batches).toHaveLength(3);
  });

  it("fails closed when a checkpoint does not match the archived dataset", async () => {
    const seed = await makeUseCase().execute();
    await seedCheckpoint(seed.report, { datasetChecksum: "b".repeat(64) });
    const reader = { read: vi.fn() } as unknown as IGazetteerRecordReader;

    await expect(makeUseCase({ resume: true, reader }).execute()).rejects.toThrow(
      /checkpoint does not match dataset\/config/,
    );
    expect(reader.read).not.toHaveBeenCalled();
  });

  it("does not allow a dry-run checkpoint to resume apply mode", async () => {
    const seed = await makeUseCase().execute();
    await seedCheckpoint(seed.report);
    const applyBatch = vi.fn(async () => ({ inserted: 1, skipped: 0, failed: 0 }));

    await expect(
      makeUseCase({ resume: true, dryRun: false, sink: { applyBatch } }).execute(),
    ).rejects.toThrow(/checkpoint does not match dataset\/config/);
    expect(applyBatch).not.toHaveBeenCalled();
  });

  it("declares the dry-run command in package.json", () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts["geo:import:gazetteer:dry-run"]).toContain(
      "scripts/geo-import-gazetteer.ts",
    );

    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).toContain("MAP_GAZETTEER_IMPORT_BATCH_SIZE=");
    expect(envExample).toContain("MAP_GAZETTEER_IMPORT_MAX_BATCHES=");
    expect(envExample).toContain("MAP_GAZETTEER_IMPORT_MAX_RECORDS=");
    expect(envExample).toContain("MAP_GAZETTEER_IMPORT_BBOX=");
    expect(envExample).toContain("MAP_GAZETTEER_IMPORT_RESUME=");
  });
});
