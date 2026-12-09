-- Outbox for administrator order notices.
-- This file is prepared for review. It has not been applied.
--
-- Rollback, reviewed only and not included as an executed statement:
--   DROP TABLE IF EXISTS "OrderEmailNotice";
-- Existing orders are unchanged by this migration. There is no data copy.

CREATE TABLE "OrderEmailNotice" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "recipient" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3),
    "lastAttemptAt" TIMESTAMP(3),
    "claimId" TEXT,
    "claimedAt" TIMESTAMP(3),
    "providerMessageId" TEXT,
    "failureReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "OrderEmailNotice_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "OrderEmailNotice_orderId_kind_key" ON "OrderEmailNotice"("orderId", "kind");

CREATE INDEX "OrderEmailNotice_status_nextAttemptAt_idx" ON "OrderEmailNotice"("status", "nextAttemptAt");

ALTER TABLE "OrderEmailNotice"
  ADD CONSTRAINT "OrderEmailNotice_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;
