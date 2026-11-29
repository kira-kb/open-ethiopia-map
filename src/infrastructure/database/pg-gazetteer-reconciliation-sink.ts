import { randomUUID } from "crypto";
import type { Pool, PoolClient } from "pg";

import type {
  GazetteerReconciliationSinkInput,
  GazetteerReconciliationSinkResult,
  IGazetteerReconciliationSink,
} from "../../domain/interfaces/gazetteer-reconciliation-sink.interface";
import type { GazetteerMatchResult } from "../../domain/entities/gazetteer-reconciliation.entity";

/**
 * Append-only reconciliation ledger. Linked outcomes and review entries are
 * inserted by deterministic matchId; separate outcomes and source records are
 * never written or changed. Replay is skip-safe by conflict on matchId.
 */
export class PgGazetteerReconciliationSink implements IGazetteerReconciliationSink {
  constructor(private readonly pool: Pool) {}

  async apply(input: GazetteerReconciliationSinkInput): Promise<GazetteerReconciliationSinkResult> {
    const client = await this.pool.connect();
    const result: GazetteerReconciliationSinkResult = {
      linksInserted: 0,
      linksSkipped: 0,
      reviewsInserted: 0,
      reviewsSkipped: 0,
      failed: 0,
    };

    try {
      await client.query("BEGIN");
      for (const match of input.results) {
        if (match.decision === "linked") {
          const written = await this.insertLink(client, input, match);
          if (written) result.linksInserted += 1;
          else result.linksSkipped += 1;
        } else if (match.decision === "review") {
          const written = await this.insertReview(client, input, match);
          if (written) result.reviewsInserted += 1;
          else result.reviewsSkipped += 1;
        }
      }
      await client.query("COMMIT");
      return result;
    } catch (err) {
      await client.query("ROLLBACK").catch(() => undefined);
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`Applied reconciliation failed; all ledger writes were rolled back: ${message}`);
    } finally {
      client.release();
    }
  }

  private async insertLink(
    client: PoolClient,
    input: GazetteerReconciliationSinkInput,
    match: GazetteerMatchResult,
  ): Promise<boolean> {
    const written = await client.query(
      `INSERT INTO "GazetteerReconciliationLink" (
         id, "batchId", "matchId", "inputName", "existingRecordId", "incomingRecordId",
         "decision", "score", "evidence", "competingRecordIds", "reversal"
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb, $11::jsonb)
       ON CONFLICT ("matchId") DO NOTHING`,
      [
        randomUUID(),
        input.batchId,
        match.matchId,
        input.inputName,
        match.existingRecordId,
        match.incomingRecordId,
        match.decision,
        match.evidence.score,
        JSON.stringify(match.evidence),
        JSON.stringify(match.competingRecordIds),
        JSON.stringify(match.reversal),
      ],
    );
    return (written.rowCount ?? 0) > 0;
  }

  private async insertReview(
    client: PoolClient,
    input: GazetteerReconciliationSinkInput,
    match: GazetteerMatchResult,
  ): Promise<boolean> {
    const written = await client.query(
      `INSERT INTO "GazetteerReconciliationReview" (
         id, "batchId", "matchId", "inputName", "existingRecordId", "incomingRecordId",
         "score", "evidence", "competingRecordIds", "reversal"
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8::jsonb, $9::jsonb, $10::jsonb)
       ON CONFLICT ("matchId") DO NOTHING`,
      [
        randomUUID(),
        input.batchId,
        match.matchId,
        input.inputName,
        match.existingRecordId,
        match.incomingRecordId,
        match.evidence.score,
        JSON.stringify(match.evidence),
        JSON.stringify(match.competingRecordIds),
        JSON.stringify(match.reversal),
      ],
    );
    return (written.rowCount ?? 0) > 0;
  }
}
