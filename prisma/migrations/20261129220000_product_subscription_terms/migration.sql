-- AlterTable
-- Additive. Product is empty on the initialized Neon database, so the new
-- required columns do not need a default. An existing product row would
-- make this statement fail rather than invent a duration or session limit.
ALTER TABLE "Product" ADD COLUMN "durationDays" INTEGER NOT NULL,
ADD COLUMN "maxConcurrentSessions" INTEGER NOT NULL;
