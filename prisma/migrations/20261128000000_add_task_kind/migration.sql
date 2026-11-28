-- AlterTable
ALTER TABLE "Task" ADD COLUMN "kind" TEXT;

-- CreateIndex
CREATE INDEX "Task_kind_idx" ON "Task"("kind");

