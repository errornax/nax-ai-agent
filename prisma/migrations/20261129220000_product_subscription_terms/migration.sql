-- AlterTable
-- Additive. Columns are NOT NULL to match the Prisma schema, but carry a
-- DEFAULT of 1 (the minimum valid subscription: one day, one concurrent
-- session) so that an existing Product row does not cause the migration to
-- fail. The application backfills real values from the storefront offering
-- definition (durationDays: 1 for the first plan, 30 for all others;
-- maxConcurrentSessions from the plan's concurrentSessions field).
ALTER TABLE "Product" ADD COLUMN "durationDays" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN "maxConcurrentSessions" INTEGER NOT NULL DEFAULT 1;
