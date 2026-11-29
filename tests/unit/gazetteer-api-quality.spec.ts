import { createServer, type AddressInfo } from "node:http";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import express from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { ApiKey } from "../../src/domain/entities/api-key.entity";
import { FileGazetteerReportReader } from "../../src/infrastructure/geodata/report-reader";
import {
  gazetteerReconciliationReportPath,
  writeGazetteerImportReport,
  writeGazetteerReconciliationReport,
} from "../../src/infrastructure/geodata/report";
import { PlaceDetailsController } from "../../src/presentation/controllers/place-details.controller";
import { GazetteerReportController } from "../../src/presentation/controllers/gazetteer-report.controller";
import { SavedPlacesController } from "../../src/presentation/controllers/saved-places.controller";
import { RouteSessionController } from "../../src/presentation/controllers/route-session.controller";
import { createRouter } from "../../src/presentation/router";

function makeRes(): any {
  return {
    statusCode: 200,
    body: undefined,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: any) {
      this.body = body;
      return this;
    },
  };
}

const failNext = (err?: unknown) => {
  if (err) throw err;
};

const makePlace = () => ({
  id: "place-1",
  name: "Meskel Square",
  displayName: "Meskel Square",
  officialName: undefined,
  shortName: undefined,
  aliases: ["Meskel"],
  latitude: 9.01,
  longitude: 38.76,
  category: "landmark",
  subcategory: undefined,
  locationType: "landmark",
  source: "PACKMAN",
  sourceProvider: "archived-geofabrik",
  verified: true,
  confidence: 0.8,
  locationId: "loc-1",
  address: {
    city: "Addis Ababa",
    region: "Addis Ababa",
    country: "Ethiopia",
    formatted: "Meskel Square, Addis Ababa, Ethiopia",
  },
});

describe("Gazetteer Phase 7 — read-only map lookups", () => {
  const place = makePlace();
  const calls: string[] = [];
  const placeRepo: any = {
    findById: async (id: string) => {
      calls.push(`find:${id}`);
      return id === place.id ? place : null;
    },
    incrementSelectionCount: async () => {
      throw new Error("details must not mutate selection count");
    },
    incrementSearchCount: async () => {
      throw new Error("details must not mutate search count");
    },
  };
  const hierarchyCalls: Array<[number, number, number, { locationId?: string }?]> = [];
  const hierarchyReader: any = {
    findVerifiedAdminLevels: async (...args: [number, number, number, { locationId?: string }?]) => {
      hierarchyCalls.push(args);
      return [
        {
          level: "city",
          name: "Addis Ababa",
          source: "verified_location",
          verified: true as const,
          locationId: "loc-1",
          distanceMeters: 0,
        },
      ];
    },
  };
  const controller = new PlaceDetailsController(placeRepo, hierarchyReader);

  it("returns place details without mutating counters", async () => {
    const res = makeRes();
    await controller.getDetails(
      { params: { id: "place-1" }, tenantId: "tenant-a" } as any,
      res,
      failNext,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.data.place).toMatchObject({
      id: "place-1",
      name: "Meskel Square",
      latitude: 9.01,
      longitude: 38.76,
      locationId: "loc-1",
    });
    expect(res.body.data.place).not.toHaveProperty("sourceKey");
    expect(res.body.meta).toMatchObject({
      evidence: "verified_point_to_record",
      status: "verified",
    });
    expect(res.body.data.adminLevels[0]).toMatchObject({
      level: "city",
      name: "Addis Ababa",
      locationId: "loc-1",
    });
  });

  it("returns verified point-to-record hierarchy evidence at the place coordinates", async () => {
    hierarchyCalls.length = 0;
    const res = makeRes();
    await controller.getHierarchy(
      {
        params: { id: "place-1" },
        query: { radius: "75" },
        tenantId: "tenant-a",
      } as any,
      res,
      failNext,
    );
    expect(res.statusCode).toBe(200);
    expect(hierarchyCalls).toEqual([[9.01, 38.76, 75, { locationId: "loc-1" }]]);
    expect(res.body.meta.evidence).toBe("verified_point_to_record");
    expect(res.body.data.adminLevels[0]).toMatchObject({ level: "city", name: "Addis Ababa" });
  });

  it("reports missing-link hierarchy evidence without calling the reader", async () => {
    let readerCalled = false;
    const unlinkedPlace = { ...makePlace(), locationId: undefined };
    const controller = new PlaceDetailsController(
      { findById: async () => unlinkedPlace } as any,
      {
        findVerifiedAdminLevels: async () => {
          readerCalled = true;
          return [];
        },
      } as any,
    );

    const res = makeRes();
    await controller.getDetails(
      { params: { id: "place-1" }, tenantId: "tenant-a" } as any,
      res,
      failNext,
    );
    expect(readerCalled).toBe(false);
    expect(res.body.data.adminLevels).toEqual([]);
    expect(res.body.meta).toMatchObject({ evidence: "none", status: "missing_link" });
  });

  it("reports unavailable hierarchy evidence instead of failing the whole place lookup", async () => {
    const controller = new PlaceDetailsController(
      { findById: async () => makePlace() } as any,
      {
        findVerifiedAdminLevels: async () => {
          throw new Error("hierarchy down");
        },
      } as any,
    );

    const res = makeRes();
    await controller.getHierarchy(
      { params: { id: "place-1" }, query: { radius: "50" }, tenantId: "tenant-a" } as any,
      res,
      failNext,
    );
    expect(res.statusCode).toBe(200);
    expect(res.body.data.adminLevels).toEqual([]);
    expect(res.body.meta).toMatchObject({ evidence: "none", status: "unavailable" });
  });

  it("rejects missing tenant, invalid ids, and unknown places", async () => {
    const noTenant = makeRes();
    await controller.getDetails({ params: { id: "place-1" } } as any, noTenant, failNext);
    expect(noTenant.statusCode).toBe(401);

    const invalid = makeRes();
    await controller.getDetails(
      { params: { id: "../secret" }, tenantId: "tenant-a" } as any,
      invalid,
      failNext,
    );
    expect(invalid.statusCode).toBe(400);

    const missing = makeRes();
    await controller.getDetails(
      { params: { id: "place-404" }, tenantId: "tenant-a" } as any,
      missing,
      failNext,
    );
    expect(missing.statusCode).toBe(404);
  });

  it("allows search:read keys on both read-only place routes", () => {
    const reader = new ApiKey({
      id: "key-1",
      tenantId: "tenant-a",
      name: "reader",
      keyPrefix: "pk_live_read",
      keyHash: "unit:hash",
      role: "public",
      permissions: ["search:read"],
      rateLimit: 100,
      allowedOrigins: ["*"],
      isActive: true,
      createdAt: new Date().toISOString(),
    });
    const noPermission = new ApiKey({
      ...reader.toJSON(),
      id: "key-2",
      role: "service",
      permissions: ["route:read"],
      keyHash: "unit:hash",
    });
    expect(reader.canAccessPath("/api/v1/map/places/place-1", "GET")).toBe(true);
    expect(reader.canAccessPath("/api/v1/map/places/place-1/hierarchy", "GET")).toBe(true);
    expect(noPermission.canAccessPath("/api/v1/map/places/place-1", "GET")).toBe(false);
  });
});

describe("Gazetteer Phase 7 — bounded pagination", () => {
  it("returns saved-place pagination metadata from count plus page reads", async () => {
    const calls: any[] = [];
    const repo: any = {
      findSavedPlaces: async (tenantId: string, userId: string, pagination?: any) => {
        calls.push({ method: "find", tenantId, userId, pagination });
        return [{ id: "sp-1", label: "Home" }];
      },
      countSavedPlaces: async (tenantId: string, userId: string) => {
        calls.push({ method: "count", tenantId, userId });
        return 12;
      },
    };
    const controller = new SavedPlacesController(repo);
    const res = makeRes();
    await controller.list(
      {
        tenantId: "tenant-a",
        userId: "user-1",
        query: { limit: "5", offset: "10" },
      } as any,
      res,
      failNext,
    );
    expect(res.body.meta).toEqual({ total: 12, limit: 5, offset: 10 });
    expect(calls).toMatchObject([
      {
        method: "find",
        pagination: { limit: 5, offset: 10 },
      },
      { method: "count" },
    ]);
  });

  it("returns route-history pagination metadata through the use case", async () => {
    const calls: any[] = [];
    const historyUseCase: any = {
      executePage: async (sessionId: string, tenantId: string, pagination: any) => {
        calls.push({ sessionId, tenantId, pagination });
        return {
          revisions: [
            {
              id: "rev-3",
              version: 3,
              previousRevisionId: "rev-2",
              provider: "osrm",
              profile: "driving",
              geometry: { type: "LineString", coordinates: [] },
              distanceMeters: 100,
              durationSeconds: 60,
              instructions: [],
              reason: "SYSTEM",
              cacheHit: false,
              createdAt: new Date("2026-11-27T00:00:00.000Z"),
            },
          ],
          total: 9,
        };
      },
    };
    const controller = new RouteSessionController(
      {} as any,
      {} as any,
      {} as any,
      historyUseCase,
      {} as any,
      {} as any,
    );
    const res = makeRes();
    await controller.getHistory(
      {
        params: { id: "sess-1" },
        tenantId: "tenant-a",
        query: { limit: "1", offset: "2" },
      } as any,
      res,
      failNext,
    );
    expect(calls[0]).toEqual({
      sessionId: "sess-1",
      tenantId: "tenant-a",
      pagination: { limit: 1, offset: 2 },
    });
    expect(res.body.meta).toEqual({ total: 9, limit: 1, offset: 2 });
    expect(res.body.data.revisions[0].previousRevisionId).toBe("rev-2");
  });

  it("rejects out-of-range pagination", async () => {
    const controller = new SavedPlacesController({} as any);
    const res = makeRes();
    await controller.list(
      { tenantId: "tenant-a", userId: "user-1", query: { limit: "101" } } as any,
      res,
      failNext,
    );
    expect(res.statusCode).toBe(400);
    expect(res.body.error.code).toBe("VALIDATION_ERROR");
  });
});

describe("Gazetteer Phase 7 — admin-only dry-run report reads", () => {
  let root: string;
  let reader: FileGazetteerReportReader;
  let controller: GazetteerReportController;

  beforeAll(async () => {
    root = await fs.mkdtemp(path.join(os.tmpdir(), "gaz-report-"));
    await writeGazetteerImportReport(root, {
      schemaVersion: 1,
      status: "dry_run",
      datasetId: "geofabrik-ethiopia",
      version: "2026-11-27",
      importBatchId: "batch-1",
      datasetChecksum: "checksum-1",
      source: "Geofabrik",
      sourceUrl: "https://source.invalid/private/path",
      license: "ODbL-1.0",
      attribution: "© OpenStreetMap contributors",
      archiveVerified: true,
      config: { batchSize: 10, maxBatches: 2, maxRecords: 100, maxConcurrency: 2 },
      progress: {
        blocksScanned: 2,
        blocksDecompressed: 2,
        primitiveGroupsScanned: 3,
        nodesScanned: 40,
        nodesWithNames: 8,
        candidatesQueued: 4,
        duplicatesSuppressed: 1,
        failureCount: 0,
        lastBlockNumber: 2,
        lastSourceKey: "internal-source-key",
        stoppedByLimit: false,
      },
      batches: [
        {
          batchNumber: 1,
          importBatchId: "batch-1",
          createdAt: "2026-11-27T00:00:00.000Z",
          candidates: [],
        },
      ],
      failures: [],
      duplicates: [
        {
          blockNumber: 2,
          candidateSourceKey: "secret-candidate",
          existingSourceKey: "secret-existing",
          duplicateKey: "secret-duplicate",
        },
      ],
      failuresTruncated: false,
      applied: { sinkConfigured: false, inserted: 0, skipped: 0, failed: 0 },
      notes: ["not a database import"],
      generatedAt: "2026-11-27T00:00:00.000Z",
    } as any);

    const reviewMatch = {
      schemaVersion: 1,
      matchId: "match-review",
      decision: "review",
      existingRecordId: "existing-1",
      incomingRecordId: "incoming-1",
      evidence: {
        sourceIdMatch: false,
        distanceMeters: 18,
        distanceScore: 0.9,
        nameScore: 0.7,
        aliasScore: 0.4,
        typeMatch: true,
        adminParentMatch: true,
        score: 0.62,
        reasons: ["close distance"],
      },
      competingRecordIds: ["existing-2"],
      reversal: {
        reversible: true as const,
        action: "unlink" as const,
        matchId: "match-review",
        note: "dry-run only",
      },
    };
    await writeGazetteerReconciliationReport(root, {
      schemaVersion: 1,
      status: "dry_run",
      inputName: "operator-fixture.json",
      config: {
        maxRecords: 500,
        maxComparisons: 100000,
        linkedThreshold: 0.82,
        reviewThreshold: 0.55,
        maxLinkDistanceMeters: 25,
        maxReviewDistanceMeters: 250,
        maxConflictingScoreGap: 0.05,
      },
      progress: {
        existingRecordsLoaded: 3,
        incomingRecordsLoaded: 3,
        recordsEvaluated: 3,
        comparisonsEvaluated: 9,
        linked: 1,
        review: 1,
        separate: 1,
        conflicted: 0,
        stoppedByLimit: false,
      },
      failures: [],
      results: [reviewMatch],
      resultsTruncated: false,
      reviewQueue: [reviewMatch],
      notes: ["no link, alias, merge, or deletion applied"],
      generatedAt: "2026-11-27T00:00:00.000Z",
    } as any);

    reader = new FileGazetteerReportReader(root);
    controller = new GazetteerReportController(reader);
  });

  afterAll(async () => {
    if (root) await fs.rm(root, { recursive: true, force: true });
  });

  it("projects bounded import summaries without paths or apply metadata", async () => {
    const summary = await reader.readImportSummary({
      datasetId: "geofabrik-ethiopia",
      version: "2026-11-27",
    });
    const serialized = JSON.stringify(summary);
    expect(summary).toMatchObject({
      status: "dry_run",
      datasetId: "geofabrik-ethiopia",
      archiveVerified: true,
      batchCount: 1,
      duplicateCount: 1,
      failureCount: 0,
    });
    expect(summary.progress).not.toHaveProperty("lastSourceKey");
    expect(serialized).not.toContain(root);
    expect(serialized).not.toContain("sourceUrl");
    expect(serialized).not.toContain("secret-");
    expect(serialized).not.toContain("applied");
    expect(serialized).not.toContain("reportPath");
  });

  it("projects dry-run review items without reversal or path metadata", async () => {
    const review = await reader.readReconciliationReview({
      inputName: "operator-fixture.json",
      decision: "review",
      limit: 20,
      offset: 0,
    });
    expect(review.status).toBe("dry_run");
    expect(review.pagination).toEqual({ total: 1, limit: 20, offset: 0 });
    expect(review.items).toHaveLength(1);
    expect(review.items[0]).toMatchObject({ decision: "review", matchId: "match-review" });
    expect(review.items[0]).not.toHaveProperty("reversal");
    expect(JSON.stringify(review)).not.toContain(root);
    expect(JSON.stringify(review)).not.toContain("reportPath");
    expect(review.note).toContain("no link, alias, merge, or deletion was applied");
  });

  it("rejects traversal-like identifiers before reading any file", async () => {
    const importRes = makeRes();
    await controller.getImportSummary(
      { params: { datasetId: "../secret", version: "1" } } as any,
      importRes,
      failNext,
    );
    expect(importRes.statusCode).toBe(400);

    const reviewRes = makeRes();
    await controller.getReconciliationReview(
      { query: { inputName: "../../etc/passwd" } } as any,
      reviewRes,
      failNext,
    );
    expect(reviewRes.statusCode).toBe(400);

    await expect(
      reader.readReconciliationReview({
        inputName: "../operator-fixture.json",
        decision: "review",
        limit: 20,
        offset: 0,
      }),
    ).rejects.toThrow();
  });

  it("returns 404 for a missing artifact and refuses non-dry-run reports", async () => {
    const missingRes = makeRes();
    await controller.getImportSummary(
      { params: { datasetId: "missing-dataset", version: "1" } } as any,
      missingRes,
      failNext,
    );
    expect(missingRes.statusCode).toBe(404);

    // An applied report must be refused even if it is placed at the dry-run path.
    await fs.writeFile(
      gazetteerReconciliationReportPath(root, "applied-fixture.json", "dry_run"),
      JSON.stringify({
        schemaVersion: 1,
        status: "applied",
        inputName: "applied-fixture.json",
        config: {},
        progress: {},
        failures: [],
        results: [],
        resultsTruncated: false,
        reviewQueue: [],
        notes: [],
        generatedAt: "2026-11-27T00:00:00.000Z",
      }),
    );
    await expect(
      reader.readReconciliationReview({
        inputName: "applied-fixture.json",
        decision: "review",
        limit: 20,
        offset: 0,
      }),
    ).rejects.toThrow("Invalid gazetteer report");
  });
});

describe("Gazetteer Phase 7 — admin guard wiring", () => {
  let baseUrl: string;
  let server: ReturnType<typeof createServer>;

  beforeAll(async () => {
    const ok = (_req: any, res: any) => res.status(200).json({ ok: true });
    const stub: any = new Proxy({}, { get: () => ok });
    const app = express();
    app.use(express.json());

    const adminAuth: express.RequestHandler = (req, res, next) => {
      if (req.headers["x-admin-token"] !== "signed-admin-token") {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      next();
    };

    const router = createRouter(
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      stub,
      undefined,
      adminAuth,
      undefined,
      undefined,
      stub,
      stub,
    );
    app.use(router);

    server = createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("requires an admin session for report reads and exposes no mutation route", async () => {
    const paths = [
      "/api/v1/admin/gazetteer/imports/geofabrik-ethiopia/2026-11-27",
      "/api/v1/admin/gazetteer/reconciliation/review?inputName=operator-fixture.json",
    ];
    for (const path of paths) {
      const anonymous = await fetch(`${baseUrl}${path}`);
      expect(anonymous.status).toBe(401);

      const authed = await fetch(`${baseUrl}${path}`, {
        headers: { "x-admin-token": "signed-admin-token" },
      });
      expect(authed.status).toBe(200);
    }

    const post = await fetch(
      `${baseUrl}/api/v1/admin/gazetteer/reconciliation/review`,
      { method: "POST", headers: { "x-admin-token": "signed-admin-token" } },
    );
    expect(post.status).toBe(404);
  });
});
