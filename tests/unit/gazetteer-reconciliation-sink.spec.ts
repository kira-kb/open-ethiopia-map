import { describe, expect, it, vi } from "vitest";
import type { Pool } from "pg";

import type { GazetteerMatchResult } from "../../src/domain/entities";
import { PgGazetteerReconciliationSink } from "../../src/infrastructure/database/pg-gazetteer-reconciliation-sink";

function match(matchId: string, decision: GazetteerMatchResult["decision"]): GazetteerMatchResult {
  return {
    schemaVersion: 1,
    matchId,
    decision,
    existingRecordId: `existing-${matchId}`,
    incomingRecordId: `incoming-${matchId}`,
    evidence: {
      sourceIdMatch: false,
      distanceMeters: 1,
      distanceScore: 1,
      nameScore: 1,
      aliasScore: 0,
      typeMatch: true,
      adminParentMatch: true,
      score: 0.9,
      reasons: [],
    },
    competingRecordIds: [],
    reversal: {
      reversible: true,
      action: "unlink",
      matchId,
      note: "Remove only this match link; leave both source records intact.",
    },
  };
}

describe("PgGazetteerReconciliationSink", () => {
  it("inserts only linked and review outcomes and never mutates source records", async () => {
    const queries: string[] = [];
    const release = vi.fn();
    const client = {
      query: async (sql: string) => {
        queries.push(sql);
        return { rowCount: sql.startsWith("INSERT") ? 1 : 0 };
      },
      release,
    };
    const pool = { connect: async () => client } as unknown as Pool;

    const result = await new PgGazetteerReconciliationSink(pool).apply({
      batchId: "batch-1",
      inputName: "records.json",
      results: [match("a", "linked"), match("b", "separate"), match("c", "review")],
    });

    expect(result).toEqual({
      linksInserted: 1,
      linksSkipped: 0,
      reviewsInserted: 1,
      reviewsSkipped: 0,
      failed: 0,
    });
    expect(queries[0]).toBe("BEGIN");
    expect(queries[queries.length - 1]).toBe("COMMIT");
    expect(queries.filter((sql) => sql.startsWith("INSERT"))).toHaveLength(2);
    expect(queries.join(" ").toUpperCase()).not.toContain("UPDATE ");
    expect(queries.join(" ").toUpperCase()).not.toContain("DELETE ");
    expect(release).toHaveBeenCalledTimes(1);
  });

  it("rolls back on insert failure", async () => {
    const queries: string[] = [];
    const release = vi.fn();
    const client = {
      query: async (sql: string) => {
        queries.push(sql);
        if (sql.startsWith("INSERT")) throw new Error("constraint failure");
        return { rowCount: 0 };
      },
      release,
    };
    const pool = { connect: async () => client } as unknown as Pool;

    await expect(
      new PgGazetteerReconciliationSink(pool).apply({
        batchId: "batch-1",
        inputName: "records.json",
        results: [match("a", "linked")],
      }),
    ).rejects.toThrow(/all ledger writes were rolled back/);

    expect(queries).toContain("ROLLBACK");
    expect(queries).not.toContain("COMMIT");
    expect(release).toHaveBeenCalledTimes(1);
  });
});
