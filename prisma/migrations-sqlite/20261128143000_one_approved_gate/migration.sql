-- One approved decision per order gate.
--
-- Pending and rejected rows may repeat, because a request for evidence is
-- not a grant. A second approved row for the same order and stage is refused
-- even if a caller bypasses the order write lock.
--
-- This index is expressed in SQL because the Prisma schema language cannot
-- record the WHERE clause. Do not drop it when generating a later migration.

CREATE UNIQUE INDEX "Approval_one_approved_per_gate"
ON "Approval"("orderId", "stage")
WHERE "status" = 'approved';
