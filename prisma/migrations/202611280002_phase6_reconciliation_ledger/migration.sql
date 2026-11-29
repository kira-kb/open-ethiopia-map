-- Phase 6 reconciliation apply ledger. This migration only creates two new
-- append-only tables. It never alters, aliases, merges, or deletes a source
-- record. Each row is keyed by the deterministic matchId from the reviewed
-- dry-run and can be reversed by deleting only that row.

CREATE TABLE IF NOT EXISTS "GazetteerReconciliationLink" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  "inputName" TEXT NOT NULL,
  "existingRecordId" TEXT NOT NULL,
  "incomingRecordId" TEXT NOT NULL,
  "decision" TEXT NOT NULL CHECK ("decision" = 'linked'),
  "score" DOUBLE PRECISION NOT NULL,
  "evidence" JSONB NOT NULL,
  "competingRecordIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "reversal" JSONB NOT NULL,
  "appliedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GazetteerReconciliationLink_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GazetteerReconciliationLink_matchId_key" UNIQUE ("matchId")
);

CREATE INDEX IF NOT EXISTS "GazetteerReconciliationLink_batchId_idx"
  ON "GazetteerReconciliationLink"("batchId");

CREATE INDEX IF NOT EXISTS "GazetteerReconciliationLink_record_pair_idx"
  ON "GazetteerReconciliationLink"("existingRecordId", "incomingRecordId");

CREATE TABLE IF NOT EXISTS "GazetteerReconciliationReview" (
  "id" TEXT NOT NULL,
  "batchId" TEXT NOT NULL,
  "matchId" TEXT NOT NULL,
  "inputName" TEXT NOT NULL,
  "existingRecordId" TEXT NOT NULL,
  "incomingRecordId" TEXT NOT NULL,
  "score" DOUBLE PRECISION NOT NULL,
  "evidence" JSONB NOT NULL,
  "competingRecordIds" JSONB NOT NULL DEFAULT '[]'::jsonb,
  "reversal" JSONB NOT NULL,
  "status" TEXT NOT NULL DEFAULT 'pending' CHECK ("status" = 'pending'),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GazetteerReconciliationReview_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "GazetteerReconciliationReview_matchId_key" UNIQUE ("matchId")
);

CREATE INDEX IF NOT EXISTS "GazetteerReconciliationReview_batchId_idx"
  ON "GazetteerReconciliationReview"("batchId");

CREATE INDEX IF NOT EXISTS "GazetteerReconciliationReview_status_idx"
  ON "GazetteerReconciliationReview"("status");
