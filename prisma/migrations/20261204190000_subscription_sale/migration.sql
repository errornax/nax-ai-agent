-- Transfer accounts and manual subscription handoff.
-- Additive only. Existing orders, payments and products are unchanged.
-- This migration is for a local or isolated database. Do not apply it to
-- production until that database change is approved separately.

CREATE TABLE "TransferAccount" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accountHolder" TEXT NOT NULL,
    "bankName" TEXT NOT NULL,
    "iban" TEXT NOT NULL,
    "instructions" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "TransferAccount_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "TransferAccount_active_sortOrder_idx" ON "TransferAccount"("active", "sortOrder");

ALTER TABLE "Payment" ADD COLUMN "transferAccountId" TEXT;

CREATE INDEX "Payment_transferAccountId_idx" ON "Payment"("transferAccountId");

ALTER TABLE "Payment"
  ADD CONSTRAINT "Payment_transferAccountId_fkey"
  FOREIGN KEY ("transferAccountId") REFERENCES "TransferAccount"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "SubscriptionHandoff" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "planId" TEXT NOT NULL,
    "activationCode" TEXT NOT NULL,
    "activationMethod" TEXT NOT NULL,
    "instructions" TEXT NOT NULL,
    "startsAt" TIMESTAMP(3),
    "endsAt" TIMESTAMP(3),
    "notes" TEXT,
    "status" TEXT NOT NULL DEFAULT 'draft',
    "preparedById" TEXT,
    "deliveredById" TEXT,
    "deliveredAt" TIMESTAMP(3),
    "emailStatus" TEXT,
    "emailFailure" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SubscriptionHandoff_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SubscriptionHandoff_orderId_key" ON "SubscriptionHandoff"("orderId");
CREATE INDEX "SubscriptionHandoff_status_idx" ON "SubscriptionHandoff"("status");

ALTER TABLE "SubscriptionHandoff"
  ADD CONSTRAINT "SubscriptionHandoff_orderId_fkey"
  FOREIGN KEY ("orderId") REFERENCES "Order"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SubscriptionHandoff"
  ADD CONSTRAINT "SubscriptionHandoff_preparedById_fkey"
  FOREIGN KEY ("preparedById") REFERENCES "Employee"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE "SubscriptionHandoff"
  ADD CONSTRAINT "SubscriptionHandoff_deliveredById_fkey"
  FOREIGN KEY ("deliveredById") REFERENCES "Employee"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
