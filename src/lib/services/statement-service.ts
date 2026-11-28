/**
 * Bank statement import.
 *
 * Imports a statement file the operator already has. It never asks for bank
 * credentials and never stores them.
 *
 * A file that has already been imported is rejected by content hash, so the
 * same statement can never be counted twice.
 */

import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { hashStatement, parseStatement } from "@/lib/workflow/statement-parser";
import { isDuplicateTransaction } from "@/lib/workflow/reconciliation";

export class ImportError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportError";
  }
}

export interface ImportResult {
  batchId: string;
  imported: number;
  duplicates: number;
  errors: Array<{ row: number; reason: string }>;
  detectedColumns: string[];
  totalRows: number;
}

/**
 * Import a statement file.
 *
 * @param content The raw file contents.
 * @param filename The original filename, recorded for the audit trail.
 * @param actorId The staff member performing the import.
 */
export async function importStatement(
  content: string,
  filename: string,
  actorId?: string | null,
): Promise<ImportResult> {
  const fileHash = hashStatement(content);

  const existingBatch = await prisma.importBatch.findUnique({ where: { fileHash } });
  if (existingBatch) {
    throw new ImportError(
      `This exact file has already been imported on ${existingBatch.createdAt.toISOString().slice(0, 10)}. ` +
        `A statement may only be imported once.`,
    );
  }

  const parsed = parseStatement(content);

  const batch = await prisma.importBatch.create({
    data: {
      filename,
      fileHash,
      rowCount: parsed.totalRows,
      status: "completed",
      importedById: actorId ?? null,
    },
  });

  // Every transaction already in the database, used to detect duplicates
  // that arrive in a different file.
  const existingTransactions = await prisma.bankTransaction.findMany({
    select: {
      id: true,
      transactionReference: true,
      amount: true,
      currency: true,
      direction: true,
      valueDate: true,
      counterparty: true,
      status: true,
      matchedOrderId: true,
      matchedPaymentId: true,
      accountIdentifier: true,
      transferReference: true,
    },
  });

  let imported = 0;
  let duplicates = 0;

  for (const row of parsed.rows) {
    const duplicate = isDuplicateTransaction(
      {
        id: "",
        transactionReference: row.transactionReference,
        accountIdentifier: row.accountIdentifier,
        amount: row.amount,
        currency: row.currency,
        direction: row.direction,
        valueDate: row.valueDate,
        counterparty: row.counterparty,
        transferReference: row.transferReference,
        status: "UNMATCHED",
      },
      existingTransactions,
    );

    if (duplicate) {
      duplicates += 1;
      await prisma.bankTransaction.create({
        data: {
          importBatchId: batch.id,
          transactionReference: row.transactionReference,
          accountIdentifier: row.accountIdentifier,
          amount: row.amount,
          currency: row.currency,
          direction: row.direction,
          valueDate: row.valueDate,
          counterparty: row.counterparty,
          transferReference: row.transferReference,
          status: "DUPLICATE",
          anomalyReason: "This transaction was already imported.",
        },
      });
      continue;
    }

    await prisma.bankTransaction.create({
      data: {
        importBatchId: batch.id,
        transactionReference: row.transactionReference,
        accountIdentifier: row.accountIdentifier,
        amount: row.amount,
        currency: row.currency,
        direction: row.direction,
        valueDate: row.valueDate,
        counterparty: row.counterparty,
        transferReference: row.transferReference,
        status: "UNMATCHED",
      },
    });

    imported += 1;
  }

  await prisma.importBatch.update({
    where: { id: batch.id },
    data: { importedCount: imported, duplicateCount: duplicates },
  });

  await writeAuditLog({
    entityType: "ImportBatch",
    entityId: batch.id,
    action: "statement.imported",
    actorId: actorId ?? null,
    detail: {
      filename,
      fileHash,
      totalRows: parsed.totalRows,
      imported,
      duplicates,
      parseErrors: parsed.errors.length,
    },
  });

  logger.info("Bank statement imported", {
    batchId: batch.id,
    imported,
    duplicates,
    errors: parsed.errors.length,
  });

  return {
    batchId: batch.id,
    imported,
    duplicates,
    errors: parsed.errors.map((error) => ({ row: error.row, reason: error.reason })),
    detectedColumns: parsed.detectedColumns,
    totalRows: parsed.totalRows,
  };
}

/**
 * Apply reconciliation proposals to the database.
 */
export async function applyMatchProposals(
  proposals: Array<{
    transactionId: string;
    status: string;
    matchedPaymentId?: string | null;
    matchedOrderId?: string | null;
    reason: string;
    anomalyReason?: string | null;
  }>,
  actorId?: string | null,
): Promise<{ matched: number; needsReview: number }> {
  let matched = 0;
  let needsReview = 0;

  for (const proposal of proposals) {
    if (proposal.status === "MATCHED" && proposal.matchedPaymentId) {
      await prisma.bankTransaction.update({
        where: { id: proposal.transactionId },
        data: {
          status: "MATCHED",
          matchedPaymentId: proposal.matchedPaymentId,
          matchedOrderId: proposal.matchedOrderId ?? null,
          anomalyReason: proposal.anomalyReason ?? null,
        },
      });

      await prisma.payment.update({
        where: { id: proposal.matchedPaymentId },
        data: { status: "UNDER_VERIFICATION" },
      });

      await writeAuditLog({
        entityType: "BankTransaction",
        entityId: proposal.transactionId,
        action: "transaction.matched",
        actorId: actorId ?? null,
        detail: {
          paymentId: proposal.matchedPaymentId,
          orderId: proposal.matchedOrderId,
          reason: proposal.reason,
        },
      });

      matched += 1;
      continue;
    }

    await prisma.bankTransaction.update({
      where: { id: proposal.transactionId },
      data: {
        status: proposal.status === "NEEDS_REVIEW" ? "NEEDS_REVIEW" : "UNMATCHED",
        anomalyReason: proposal.anomalyReason ?? null,
      },
    });

    await writeAuditLog({
      entityType: "BankTransaction",
      entityId: proposal.transactionId,
      action: "transaction.review_required",
      actorId: actorId ?? null,
      detail: { reason: proposal.reason },
    });

    needsReview += 1;
  }

  return { matched, needsReview };
}
