import { describe, expect, it, vi } from "vitest";

import type { GazetteerImportCandidate } from "../../src/domain/entities";
import { PgGazetteerImportSink } from "../../src/infrastructure/database/pg-gazetteer-import-sink";

interface QueryCall {
  sql: string;
  params: unknown[] | undefined;
}

function makePool(existingProviderIds: string[] = []) {
  const calls: QueryCall[] = [];
  const client = {
    query: vi.fn(async (sql: string, params?: unknown[]) => {
      calls.push({ sql, params });
      if (sql.includes('SELECT id FROM "LocationProviderRecord"')) {
        const providerPlaceId = String(params?.[1]);
        const existingIds = existingProviderIds.includes(providerPlaceId)
          ? [providerPlaceId]
          : [];
        return {
          rowCount: existingIds.length,
          rows: existingIds.map((id) => ({ id })),
        };
      }
      return { rowCount: 0, rows: [] };
    }),
    release: vi.fn(),
  };
  const pool = { connect: vi.fn(async () => client) };
  return { pool: pool as never, calls, client };
}

function candidate(overrides: Partial<GazetteerImportCandidate> = {}): GazetteerImportCandidate {
  return {
    schemaVersion: 1,
    importBatchId: "batch-1",
    sourceKey: "source-1",
    duplicateKey: "duplicate-1",
    provider: "OPEN_STREET_MAP",
    objectType: "node",
    objectId: "123",
    name: "Bole",
    normalizedName: "bole",
    names: [{ value: "Bole", normalizedValue: "bole", nameType: "primary" }],
    latitude: 9.0108,
    longitude: 38.7615,
    tags: { amenity: "cafe" },
    provenance: {
      datasetId: "test-dataset",
      version: "2026-11-28",
      source: "Test Source",
      sourceUrl: "https://example.test/source",
      license: "ODbL-1.0",
      attribution: "Test attribution",
      checksum: "a".repeat(64),
    },
    ...overrides,
  };
}

function findCall(calls: QueryCall[], fragment: string): QueryCall | undefined {
  return calls.find((call) => call.sql.includes(fragment));
}

describe("PgGazetteerImportSink", () => {
  it("uses the candidate provider identity instead of a hardcoded OSM source", async () => {
    const { pool, calls } = makePool();
    const sink = new PgGazetteerImportSink(pool);

    const result = await sink.applyBatch({
      batch: {
        batchNumber: 1,
        importBatchId: "batch-1",
        createdAt: "2026-11-28T00:00:00.000Z",
        candidates: [
          candidate({
            provider: "OVERTURE",
            objectType: "way",
            objectId: "overture-way-1",
            geometry: {
              type: "LineString",
              coordinates: [[38.76, 9.01], [38.77, 9.02]],
            },
            representativePoint: {
              latitude: 9.015,
              longitude: 38.765,
              derivation: "line_midpoint",
            },
          }),
        ],
      },
      provenance: candidate().provenance,
    });

    expect(result).toEqual({ inserted: 1, skipped: 0, failed: 0 });

    const lookup = findCall(calls, 'SELECT id FROM "LocationProviderRecord"');
    expect(lookup?.params?.[0]).toBe("OVERTURE");
    expect(lookup?.params?.[1]).toBe("way:overture-way-1");

    const providerInsert = findCall(calls, 'INSERT INTO "LocationProviderRecord"');
    expect(providerInsert?.params?.[2]).toBe("OVERTURE");
    expect(providerInsert?.params?.[3]).toBe("way:overture-way-1");
    const metadata = JSON.parse(String(providerInsert?.params?.[11]));
    expect(metadata.provider).toBe("OVERTURE");
    expect(metadata.geometryType).toBe("LineString");
    expect(metadata.representativePoint.derivation).toBe("line_midpoint");

    const locationInsert = findCall(calls, 'INSERT INTO "Location"');
    expect(locationInsert?.params?.[3]).toBe(9.015);
    expect(locationInsert?.params?.[4]).toBe(38.765);

    const geometryInsert = findCall(calls, 'INSERT INTO "LocationGeometry"');
    expect(geometryInsert?.params?.[2]).toBe("LineString");
    expect(JSON.parse(String(geometryInsert?.params?.[3]))).toEqual({
      type: "LineString",
      coordinates: [[38.76, 9.01], [38.77, 9.02]],
    });
  });

  it("skips replayed provider object IDs without inserting new canonical rows", async () => {
    const { pool, calls } = makePool(["123"]);
    const sink = new PgGazetteerImportSink(pool);

    const result = await sink.applyBatch({
      batch: {
        batchNumber: 1,
        importBatchId: "batch-1",
        createdAt: "2026-11-28T00:00:00.000Z",
        candidates: [candidate()],
      },
      provenance: candidate().provenance,
    });

    expect(result).toEqual({ inserted: 0, skipped: 1, failed: 0 });
    expect(findCall(calls, 'INSERT INTO "Location"')).toBeUndefined();
    expect(findCall(calls, 'INSERT INTO "LocationProviderRecord"')).toBeUndefined();
  });

  it("defaults legacy candidates without a provider to OSM", async () => {
    const { pool, calls } = makePool();
    const sink = new PgGazetteerImportSink(pool);
    const legacy = candidate();
    delete legacy.provider;

    await sink.applyBatch({
      batch: {
        batchNumber: 1,
        importBatchId: "batch-1",
        createdAt: "2026-11-28T00:00:00.000Z",
        candidates: [legacy],
      },
      provenance: legacy.provenance,
    });

    const lookup = findCall(calls, 'SELECT id FROM "LocationProviderRecord"');
    expect(lookup?.params?.[0]).toBe("OPEN_STREET_MAP");
    const geometryInsert = findCall(calls, 'INSERT INTO "LocationGeometry"');
    expect(geometryInsert?.params?.[2]).toBe("Point");
    expect(JSON.parse(String(geometryInsert?.params?.[3]))).toEqual({
      type: "Point",
      coordinates: [38.7615, 9.0108],
    });
  });

  it("does not let an OSM node ID hide a same-numbered way or relation", async () => {
    const { pool, calls } = makePool(["123"]);
    const sink = new PgGazetteerImportSink(pool);

    const result = await sink.applyBatch({
      batch: {
        batchNumber: 1,
        importBatchId: "batch-1",
        createdAt: "2026-11-28T00:00:00.000Z",
        candidates: [
          candidate({
            objectType: "way",
            objectId: "123",
            geometry: {
              type: "LineString",
              coordinates: [[38.76, 9.01], [38.77, 9.02]],
            },
            representativePoint: {
              latitude: 9.015,
              longitude: 38.765,
              derivation: "line_midpoint",
            },
          }),
          candidate({
            objectType: "relation",
            objectId: "123",
            geometry: {
              type: "GeometryCollection",
              geometries: [{ type: "Point", coordinates: [38.76, 9.01] }],
            },
            representativePoint: {
              latitude: 9.01,
              longitude: 38.76,
              derivation: "label_node",
            },
          }),
        ],
      },
      provenance: candidate().provenance,
    });

    expect(result).toEqual({ inserted: 2, skipped: 0, failed: 0 });
    const lookups = calls.filter((call) =>
      call.sql.includes('SELECT id FROM "LocationProviderRecord"'),
    );
    expect(lookups.map((call) => call.params?.[1])).toEqual(["way:123", "relation:123"]);
  });

  it("fails closed for unsupported provider identities", async () => {
    const { pool, calls } = makePool();
    const sink = new PgGazetteerImportSink(pool);

    await expect(
      sink.applyBatch({
        batch: {
          batchNumber: 1,
          importBatchId: "batch-1",
          createdAt: "2026-11-28T00:00:00.000Z",
          candidates: [candidate({ provider: "GOOGLE_PLACES" as never })],
        },
        provenance: candidate().provenance,
      }),
    ).rejects.toThrow("Unsupported gazetteer provider source: GOOGLE_PLACES");

    expect(findCall(calls, 'INSERT INTO "Location"')).toBeUndefined();
    expect(findCall(calls, 'INSERT INTO "LocationProviderRecord"')).toBeUndefined();
  });
});
