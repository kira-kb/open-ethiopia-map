import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import fs from "fs";
import os from "os";
import path from "path";

import { ReconcileGazetteerUseCase } from "../../src/application/use-cases/geo/reconcile-gazetteer.use-case";
import type { GazetteerReconciliationRecord } from "../../src/domain/entities";
import { GazetteerReconciliationService } from "../../src/domain/services/reconciliation/gazetteer-reconciliation.service";
import {
  gazetteerReconciliationReportPath,
  loadGazetteerReconciliationInput,
} from "../../src/infrastructure/geodata";

const NOW = () => new Date("2026-11-27T18:00:00.000Z");

const DEFAULTS = {
  maxRecords: 100,
  maxComparisons: 1000,
  maxResults: 100,
  linkedThreshold: 0.82,
  reviewThreshold: 0.55,
  maxLinkDistanceMeters: 25,
  maxReviewDistanceMeters: 250,
  maxConflictingScoreGap: 0.05,
};

function record(overrides: Partial<GazetteerReconciliationRecord> & {
  recordId: string;
  name: string;
  latitude: number;
  longitude: number;
}): GazetteerReconciliationRecord {
  return {
    source: "legacy",
    normalizedName: overrides.name.normalize("NFKC").toLowerCase().trim(),
    aliases: [],
    ...overrides,
  };
}

function reconcile(
  existing: GazetteerReconciliationRecord[],
  incoming: GazetteerReconciliationRecord[],
  config: Partial<typeof DEFAULTS> = {},
) {
  return new GazetteerReconciliationService({ ...DEFAULTS, ...config }).reconcile(existing, incoming);
}

describe("GazetteerReconciliationService — source-first reversible matching", () => {
  it("links a same-source record ID when coordinates agree", () => {
    const existing = record({
      recordId: "place-1",
      source: "osm",
      sourceRecordId: "node-27565076",
      name: "Addis Ababa",
      normalizedName: "addis ababa",
      aliases: ["አዲስ አበባ"],
      latitude: 9.032,
      longitude: 38.746,
      locationType: "city",
      adminParentId: "ethiopia",
      verified: true,
      confidence: 0.9,
    });
    const incoming = record({
      recordId: "import-1",
      source: "osm",
      sourceRecordId: "node-27565076",
      name: "አዲስ አበባ",
      normalizedName: "አዲስ አበባ",
      aliases: ["Addis Ababa"],
      latitude: 9.03201,
      longitude: 38.74601,
      locationType: "city",
      adminParentId: "ethiopia",
    });
    const before = JSON.stringify([existing, incoming]);
    const result = reconcile([existing], [incoming]);

    expect(result.results).toHaveLength(1);
    expect(result.results[0].decision).toBe("linked");
    expect(result.results[0].evidence.sourceIdMatch).toBe(true);
    expect(result.results[0].evidence.score).toBe(1);
    expect(result.progress.linked).toBe(1);
    expect(result.results[0].reversal).toMatchObject({ reversible: true, action: "unlink" });
    expect(JSON.stringify([existing, incoming])).toBe(before);
  });

  it("places alias-supported nearby matches in the review queue and keeps neutral evidence neutral", () => {
    const existing = record({
      recordId: "place-2",
      source: "legacy",
      sourceRecordId: "p2",
      name: "Bole Medical Center",
      normalizedName: "bole medical center",
      aliases: ["Bole Clinic"],
      latitude: 9.005,
      longitude: 38.76,
      locationType: "hospital",
      adminParentId: "addis-ababa",
    });
    const incoming = record({
      recordId: "import-2",
      source: "osm",
      sourceRecordId: "n2",
      name: "Bole Clinic",
      normalizedName: "bole clinic",
      aliases: ["Bole Medical Center"],
      latitude: 9.0052,
      longitude: 38.7602,
      locationType: "clinic",
      adminParentId: "addis-ababa",
    });
    const result = reconcile([existing], [incoming]);

    expect(result.results[0].decision).toBe("review");
    expect(result.results[0].evidence.reasons).toContain("alias_exact");
    expect(result.results[0].evidence.reasons).toContain("admin_parent_match");
    expect(result.results[0].evidence.typeMatch).toBe(false);
    expect(result.progress.review).toBe(1);
  });

  it("separates distant conflicting records without inventing a link", () => {
    const existing = record({
      recordId: "place-3",
      name: "Bahir Dar University",
      normalizedName: "bahir dar university",
      latitude: 11.6,
      longitude: 37.4,
      locationType: "university",
      adminParentId: "amhara",
    });
    const incoming = record({
      recordId: "import-3",
      name: "Bole Clinic",
      normalizedName: "bole clinic",
      latitude: 9.005,
      longitude: 38.76,
      locationType: "clinic",
      adminParentId: "addis-ababa",
    });
    const result = reconcile([existing], [incoming]);

    expect(result.results[0].decision).toBe("separate");
    expect(result.results[0].evidence.reasons).toContain("distance_over_review_limit");
    expect(result.progress.separate).toBe(1);
  });

  it("downgrades equally strong competing matches to review", () => {
    const incoming = record({
      recordId: "import-4",
      name: "Addis Ababa",
      normalizedName: "addis ababa",
      latitude: 9.032,
      longitude: 38.746,
      locationType: "city",
      adminParentId: "ethiopia",
    });
    const existing = [
      record({
        recordId: "place-4a",
        source: "legacy",
        sourceRecordId: "a",
        name: "Addis Ababa",
        normalizedName: "addis ababa",
        latitude: 9.03201,
        longitude: 38.74601,
        locationType: "city",
        adminParentId: "ethiopia",
      }),
      record({
        recordId: "place-4b",
        source: "osm",
        sourceRecordId: "b",
        name: "Addis Ababa",
        normalizedName: "addis ababa",
        latitude: 9.03202,
        longitude: 38.74602,
        locationType: "city",
        adminParentId: "ethiopia",
      }),
    ];
    const result = reconcile(existing, [incoming]);

    expect(result.results[0].decision).toBe("review");
    expect(result.results[0].evidence.reasons).toContain("competing_match");
    expect(result.results[0].competingRecordIds).toContain("place-4b");
    expect(result.progress.conflicted).toBe(1);
  });

  it("honours comparison and result limits with explicit truncation", () => {
    const incoming = [1, 2].map((id) => record({
      recordId: `import-${id}`,
      name: "Addis Ababa",
      normalizedName: "addis ababa",
      latitude: 9.032,
      longitude: 38.746,
    }));
    const existing = [1, 2].map((id) => record({
      recordId: `place-${id}`,
      name: "Addis Ababa",
      normalizedName: "addis ababa",
      latitude: 9.03201,
      longitude: 38.74601,
    }));

    const bounded = reconcile(existing, incoming, { maxComparisons: 1 });
    expect(bounded.progress.comparisonsEvaluated).toBe(1);
    expect(bounded.progress.stoppedByLimit).toBe(true);

    const capped = reconcile(existing, incoming, { maxRecords: 2, maxResults: 1 });
    expect(capped.results).toHaveLength(1);
    expect(capped.resultsTruncated).toBe(true);
  });
});

describe("ReconcileGazetteerUseCase — dry-run report and operator input", () => {
  let root: string;

  beforeEach(() => {
    root = fs.mkdtempSync(path.join(os.tmpdir(), "gazetteer-reconcile-test-"));
  });

  afterEach(() => {
    fs.rmSync(root, { recursive: true, force: true });
  });

  it("writes a dry-run report with a review queue and reversible actions", async () => {
    const input = {
      schemaVersion: 1,
      existingRecords: [record({
        recordId: "place-5",
        source: "legacy",
        name: "Bole Medical Center",
        normalizedName: "bole medical center",
        aliases: ["Bole Clinic"],
        latitude: 9.005,
        longitude: 38.76,
        adminParentId: "addis-ababa",
      })],
      incomingRecords: [record({
        recordId: "import-5",
        source: "osm",
        name: "Bole Clinic",
        normalizedName: "bole clinic",
        aliases: ["Bole Medical Center"],
        latitude: 9.0052,
        longitude: 38.7602,
        adminParentId: "addis-ababa",
      })],
    };
    const first = await new ReconcileGazetteerUseCase({
      root,
      inputName: "records.json",
      existingRecords: input.existingRecords,
      incomingRecords: input.incomingRecords,
      now: NOW,
    }).execute();
    const second = await new ReconcileGazetteerUseCase({
      root,
      inputName: "records.json",
      existingRecords: input.existingRecords,
      incomingRecords: input.incomingRecords,
      now: NOW,
    }).execute();
    const onDisk = JSON.parse(fs.readFileSync(first.reportPath, "utf8"));

    expect(first.report).toEqual(onDisk);
    expect(first.report.status).toBe("dry_run");
    expect(first.report.generatedAt).toBe("2026-11-27T18:00:00.000Z");
    expect(first.report.reviewQueue).toHaveLength(1);
    expect(first.report.reviewQueue[0].reversal.action).toBe("unlink");
    expect(second.report.results[0].matchId).toBe(first.report.results[0].matchId);
    expect(first.relativeReportPath).toMatch(/^import-logs\//);
    expect(JSON.stringify(first.report)).not.toContain(root);
    expect(first.report.notes.join(" ")).toMatch(/no live database call|not a live database/i);
  });

  it("loads bounded operator JSON with per-record failures and no absolute paths", async () => {
    const inputPath = path.join(root, "records.json");
    fs.writeFileSync(inputPath, JSON.stringify({
      schemaVersion: 1,
      existingRecords: [
        record({ recordId: "valid", name: "Addis Ababa", latitude: 9.032, longitude: 38.746 }),
        { recordId: "invalid", name: "Missing coordinates" },
      ],
      incomingRecords: [],
    }));
    const loaded = await loadGazetteerReconciliationInput(inputPath, 1);

    expect(loaded.inputName).toBe("records.json");
    expect(loaded.file.existingRecords).toHaveLength(1);
    expect(loaded.failures.some((failure) => failure.reason.includes("truncated"))).toBe(true);
    expect(JSON.stringify(loaded.file)).not.toContain(root);
  });

  it("applies only reviewed linked and review outcomes through an injected sink", async () => {
    const existing = [
      record({
        recordId: "place-a",
        source: "osm",
        sourceRecordId: "node-a",
        name: "Addis Ababa",
        latitude: 9.032,
        longitude: 38.746,
        locationType: "city",
        adminParentId: "ethiopia",
      }),
      record({
        recordId: "place-b",
        source: "legacy",
        sourceRecordId: "legacy-b",
        name: "Bole Medical Center",
        aliases: ["Bole Clinic"],
        latitude: 9.005,
        longitude: 38.76,
        adminParentId: "addis-ababa",
      }),
    ];
    const incoming = [
      record({
        recordId: "import-a",
        source: "osm",
        sourceRecordId: "node-a",
        name: "Addis Ababa",
        latitude: 9.03201,
        longitude: 38.74601,
        locationType: "city",
        adminParentId: "ethiopia",
      }),
      record({
        recordId: "import-b",
        name: "Bole Clinic",
        latitude: 11.6,
        longitude: 37.4,
        adminParentId: "amhara",
      }),
      record({
        recordId: "import-c",
        source: "osm",
        name: "Bole Clinic",
        aliases: ["Bole Medical Center"],
        latitude: 9.0052,
        longitude: 38.7602,
        adminParentId: "addis-ababa",
      }),
    ];
    const common = {
      root,
      inputName: "records.json",
      existingRecords: existing,
      incomingRecords: incoming,
      now: NOW,
    };
    const dryRun = await new ReconcileGazetteerUseCase(common).execute();
    const sink = {
      apply: vi.fn(async (input: { results: Array<{ decision: string }> }) => ({
        linksInserted: input.results.filter((item) => item.decision === "linked").length,
        linksSkipped: 0,
        reviewsInserted: input.results.filter((item) => item.decision === "review").length,
        reviewsSkipped: 0,
        failed: 0,
      })),
    };

    const applied = await new ReconcileGazetteerUseCase({
      ...common,
      apply: true,
      sink,
      baseline: dryRun.report,
    }).execute();

    expect(applied.report.status).toBe("applied");
    expect(applied.report.applied).toMatchObject({
      linksInserted: 1,
      linksSkipped: 0,
      reviewsInserted: 1,
      reviewsSkipped: 0,
      failed: 0,
      reversed: false,
    });
    expect(sink.apply).toHaveBeenCalledTimes(1);
    expect(sink.apply.mock.calls[0][0].results.map((item) => item.decision)).toEqual([
      "linked",
      "separate",
      "review",
    ]);
    expect(applied.relativeReportPath).toMatch(/-applied\.json$/);
    expect(applied.reportPath).not.toBe(dryRun.reportPath);
    expect(fs.existsSync(dryRun.reportPath)).toBe(true);
    expect(applied.report.notes.join(" ")).toMatch(/not aliased, merged, deleted/i);
  });

  it("fails closed when apply has no sink, baseline, or matching config", async () => {
    const existing = [record({ recordId: "place-a", name: "Addis Ababa", latitude: 9.032, longitude: 38.746 })];
    const incoming = [record({ recordId: "import-a", name: "Addis Ababa", latitude: 9.03201, longitude: 38.74601 })];
    const common = { root, inputName: "records.json", existingRecords: existing, incomingRecords: incoming, now: NOW };
    const dryRun = await new ReconcileGazetteerUseCase(common).execute();

    await expect(
      new ReconcileGazetteerUseCase({ ...common, apply: true, baseline: dryRun.report }).execute(),
    ).rejects.toThrow(/injected sink/);

    const emptySink = { apply: vi.fn(async () => ({
      linksInserted: 0,
      linksSkipped: 0,
      reviewsInserted: 0,
      reviewsSkipped: 0,
      failed: 0,
    })) };
    await expect(
      new ReconcileGazetteerUseCase({ ...common, apply: true, sink: emptySink }).execute(),
    ).rejects.toThrow(/baseline report/);

    const sink = { apply: vi.fn(async () => ({
      linksInserted: 0,
      linksSkipped: 0,
      reviewsInserted: 0,
      reviewsSkipped: 0,
      failed: 0,
    })) };
    await expect(
      new ReconcileGazetteerUseCase({
        ...common,
        apply: true,
        sink,
        baseline: dryRun.report,
        linkedThreshold: 0.9,
      }).execute(),
    ).rejects.toThrow(/baseline config/);
    expect(sink.apply).not.toHaveBeenCalled();
  });

  it("registers a dry-run CLI and documents its bounds", () => {
    const packageJson = JSON.parse(fs.readFileSync(path.join(process.cwd(), "package.json"), "utf8")) as {
      scripts: Record<string, string>;
    };
    expect(packageJson.scripts["geo:reconcile:gazetteer:dry-run"]).toContain(
      "scripts/geo-reconcile-gazetteer.ts",
    );
    const envExample = fs.readFileSync(path.join(process.cwd(), ".env.example"), "utf8");
    expect(envExample).toContain("MAP_GAZETTEER_RECONCILE_INPUT=");
    expect(envExample).toContain("MAP_GAZETTEER_RECONCILE_MAX_RECORDS=");
    expect(envExample).toContain("MAP_GAZETTEER_RECONCILE_MAX_COMPARISONS=");
    expect(envExample).toContain("MAP_GAZETTEER_RECONCILE_MAX_RESULTS=");
    expect(gazetteerReconciliationReportPath(root, "records.json")).toMatch(/import-logs\//);
  });
});
