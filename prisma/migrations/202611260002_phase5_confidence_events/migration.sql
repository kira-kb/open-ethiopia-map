-- AlterTable
ALTER TABLE "LocationConfidence"
ADD COLUMN     "confidenceReason" TEXT NOT NULL DEFAULT 'INITIAL',
ADD COLUMN     "lastEventAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ProcessedDeliveryEvent" (
    "id" TEXT NOT NULL,
    "tenantId" TEXT NOT NULL DEFAULT 'default',
    "eventId" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "deliveryId" TEXT NOT NULL,
    "coordHash" TEXT NOT NULL,
    "locationId" TEXT,
    "placeId" TEXT,
    "occurredAt" TIMESTAMP(3) NOT NULL,
    "processedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 1,

    CONSTRAINT "ProcessedDeliveryEvent_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProcessedDeliveryEvent_tenantId_eventId_key" ON "ProcessedDeliveryEvent"("tenantId", "eventId");

-- CreateIndex
CREATE INDEX "ProcessedDeliveryEvent_coordHash_idx" ON "ProcessedDeliveryEvent"("coordHash");

-- CreateIndex
CREATE INDEX "ProcessedDeliveryEvent_deliveryId_idx" ON "ProcessedDeliveryEvent"("deliveryId");

-- CreateIndex
CREATE INDEX "ProcessedDeliveryEvent_processedAt_idx" ON "ProcessedDeliveryEvent"("processedAt");
