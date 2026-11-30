import { describe, expect, it } from "vitest";

import {
  DEFAULT_GAZETTEER_REFINE_RULES,
  GAZETTEER_SYNC_COLUMNS,
  GAZETTEER_SYNC_FILES,
  GAZETTEER_SYNC_TABLES,
  isSanitizedPlaceName,
  type GazetteerSnapshotManifest,
} from "../../src/domain/entities/gazetteer-sync.entity";
import {
  buildRefinedPlaceSelectSql,
  buildSyncSql,
  containsCopyTerminator,
} from "../../src/infrastructure/database/gazetteer-sync/gazetteer-sync-sql";

function testManifest(): GazetteerSnapshotManifest {
  return {
    schemaVersion: 1,
    backupId: "test-snapshot",
    createdAt: "2026-11-30T00:00:00.000Z",
    sourceLabel: "local-compose",
    sourceCounts: Object.fromEntries(GAZETTEER_SYNC_TABLES.map((table) => [table, 1])) as GazetteerSnapshotManifest["sourceCounts"],
    tables: GAZETTEER_SYNC_TABLES.map((table) => ({
      table,
      file: GAZETTEER_SYNC_FILES[table],
      columns: GAZETTEER_SYNC_COLUMNS[table],
      rows: 1,
      bytes: 1,
      sha256: "a".repeat(64),
      query: `SELECT * FROM "${table}"`,
    })),
    refineRules: DEFAULT_GAZETTEER_REFINE_RULES,
    exclusions: ["ApiKey", "SavedPlace", "RouteSession"],
    notes: [],
    noCredentials: true,
  };
}

describe("gazetteer snapshot refinement", () => {
  it("keeps source-provided names and rejects generated-looking labels without rewriting them", () => {
    for (const name of [
      "2nd home",
      "alemayehu house alpha blen school",
      "Meskel Square",
      "መስቀል አደባባይ",
      "(የመንግስት)",
    ]) {
      expect(isSanitizedPlaceName(name)).toBe(true);
    }
    for (const name of [
      "6gwwmf28+2m6q",
      "6gwwmf29+cxmq 6gwwmf29+w938",
      "123",
      "abcdef0123456789",
      "9.0327,38.7421",
      "ab",
    ]) {
      expect(isSanitizedPlaceName(name)).toBe(false);
    }
  });

  it("builds a read-only deduplicating Place query with the fixed refinement rules", () => {
    const sql = buildRefinedPlaceSelectSql(
      DEFAULT_GAZETTEER_REFINE_RULES,
      GAZETTEER_SYNC_COLUMNS.Place,
    );
    expect(sql).toContain('FROM "Place" p');
    expect(sql).toContain('"country" = \'Ethiopia\'');
    expect(sql).toContain('"latitude" BETWEEN 3 AND 15');
    expect(sql).toContain('"longitude" BETWEEN 32 AND 45');
    expect(sql).toContain("row_number() OVER");
    expect(sql).toContain("sync_row_number = 1");
    expect(sql).toContain('"searchCount" DESC, "selectionCount" DESC, "id"');
    expect(sql).not.toMatch(/\b(UPDATE|INSERT|DELETE|DROP|TRUNCATE)\b/i);
  });
});

describe("gazetteer sync SQL", () => {
  it("uses staging tables and upserts without destructive live-table statements", () => {
    const sql = buildSyncSql(testManifest(), 600000);
    const combined = [
      sql.setupSql,
      ...GAZETTEER_SYNC_TABLES.map((table) => sql.copyCommand(table)),
      ...GAZETTEER_SYNC_TABLES.map((table) => sql.afterCopySql(table)),
      sql.finalSql,
    ].join("\n");

    expect(combined).toContain("BEGIN;");
    expect(combined).toContain("COMMIT;");
    expect(combined).toContain('CREATE TEMP TABLE "gz_sync_Location"');
    expect(combined).toContain("ON CONFLICT");
    expect(combined).toContain('"name" = EXCLUDED."name"');
    expect(combined).not.toContain('"id" = EXCLUDED."id"');
    expect(combined).not.toMatch(/\b(DROP TABLE|DROP DATABASE|DROP SCHEMA|DELETE FROM|TRUNCATE TABLE)\b/i);
    expect(combined).not.toContain("pg_restore");
  });

  it("preserves existing confidence and recommendation rows on conflicts", () => {
    const sql = buildSyncSql(testManifest(), 600000);
    const confidence = sql.afterCopySql("LocationConfidence");
    const recommendation = sql.afterCopySql("LocationRecommendation");
    expect(confidence).toContain("ON CONFLICT (\"tenantId\", \"coordHash\") DO NOTHING");
    expect(recommendation).toContain("ON CONFLICT (\"tenantId\", \"coordHash\") DO NOTHING");
  });

  it("detects a COPY terminator line before streaming CSV into psql", () => {
    expect(containsCopyTerminator("name\nfoo\n")).toBe(false);
    expect(containsCopyTerminator("name\n\\.\n")).toBe(true);
    expect(containsCopyTerminator("name\r\n\\.\r\n")).toBe(true);
  });
});
