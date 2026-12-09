/**
 * Bank statement import.
 *
 * Imports a statement file the operator already has. It never asks for bank
 * credentials and never stores them.
 *
 * A file that has already been imported is rejected by content hash, so the
 * same statement can never be counted twice.
 */

import { moneyString } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import {
  lockBankTransactionRow,
  OrderLockError,
  withBankTransactionLock,
  withOrderWriteLock,
} from "@/lib/services/order-write-lock";
import { canTransitionPayment } from "@/lib/workflow/payment-verification";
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
  // Rows that cannot be parsed are reported and are not inserted. The rows
  // that can be parsed, the batch counts and the audit commit together.
  // This is one transaction per file, not a partial commit of later rows.
  // Two different files imported at the same time are not serialised against
  // each other. The same file is rejected by the unique file hash.
  const parsed = parseStatement(content);

  const result = await prisma.$transaction(
    async (tx) => {
      const existingBatch = await tx.importBatch.findUnique({ where: { fileHash } });
      if (existingBatch) {
        throw new ImportError(
          `This exact file has already been imported on ${existingBatch.createdAt.toISOString().slice(0, 10)}. ` +
            `A statement may only be imported once.`,
        );
      }

      const batch = await tx.importBatch.create({
        data: {
          filename,
          fileHash,
          rowCount: parsed.totalRows,
          status: "completed",
          importedById: actorId ?? null,
        },
      });

      const existingTransactions = await tx.bankTransaction.findMany({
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
        const amount = moneyString(row.amount);
        const duplicate = isDuplicateTransaction(
          {
            id: "",
            transactionReference: row.transactionReference,
            accountIdentifier: row.accountIdentifier,
            amount,
            currency: row.currency,
            direction: row.direction,
            valueDate: row.valueDate,
            counterparty: row.counterparty,
            transferReference: row.transferReference,
            status: "UNMATCHED",
          },
          existingTransactions,
        );

        await tx.bankTransaction.create({
          data: {
            importBatchId: batch.id,
            transactionReference: row.transactionReference,
            accountIdentifier: row.accountIdentifier,
            amount,
            currency: row.currency,
            direction: row.direction,
            valueDate: row.valueDate,
            counterparty: row.counterparty,
            transferReference: row.transferReference,
            status: duplicate ? "DUPLICATE" : "UNMATCHED",
            anomalyReason: duplicate ? "This transaction was already imported." : null,
          },
        });

        if (duplicate) duplicates += 1;
        else imported += 1;
      }

      await tx.importBatch.update({
        where: { id: batch.id },
        data: { importedCount: imported, duplicateCount: duplicates },
      });

      await writeAuditLog(
        {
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
        },
        tx,
      );

      return {
        batchId: batch.id,
        imported,
        duplicates,
        errors: parsed.errors.map((error) => ({ row: error.row, reason: error.reason })),
        detectedColumns: parsed.detectedColumns,
        totalRows: parsed.totalRows,
      };
    },
    { maxWait: 8_000, timeout: 20_000 },
  );

  logger.info("Bank statement imported", {
    batchId: result.batchId,
    imported: result.imported,
    duplicates: result.duplicates,
    errors: result.errors.length,
  });

  return result;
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
    const outcome = await applyOneProposal(proposal, actorId);
    if (outcome === "matched") matched += 1;
    if (outcome === "review") needsReview += 1;
  }

  return { matched, needsReview };
}

async function applyOneProposal(
  proposal: {
    transactionId: string;
    status: string;
    matchedPaymentId?: string | null;
    matchedOrderId?: string | null;
    reason: string;
    anomalyReason?: string | null;
  },
  actorId?: string | null,
): Promise<"matched" | "review" | "duplicate"> {
  if (proposal.status === "MATCHED" && proposal.matchedPaymentId) {
    const paymentId = proposal.matchedPaymentId;
    const payment = await prisma.payment.findUnique({
      where: { id: paymentId },
      select: { orderId: true },
    });
    const orderId = proposal.matchedOrderId ?? payment?.orderId ?? null;
    if (!orderId) {
      throw new ImportError("A matched payment must belong to an order.");
    }

    try {
      return await withOrderWriteLock(orderId, async (tx) => {
        await lockBankTransactionRow(tx, proposal.transactionId);
        const bank = await tx.bankTransaction.findUnique({ where: { id: proposal.transactionId } });
        if (!bank) throw new ImportError("That bank transaction does not exist.");

        if (bank.status === "MATCHED" && bank.matchedPaymentId === paymentId) {
          return "duplicate";
        }
        if (bank.status === "MATCHED") {
          throw new ImportError("That bank transaction is already matched to a different payment.");
        }

        const currentPayment = await tx.payment.findUnique({ where: { id: paymentId } });
        if (!currentPayment || currentPayment.orderId !== orderId) {
          throw new ImportError("That payment does not belong to the matched order.");
        }

        await tx.bankTransaction.update({
          where: { id: proposal.transactionId },
          data: {
            status: "MATCHED",
            matchedPaymentId: paymentId,
            matchedOrderId: orderId,
            anomalyReason: proposal.anomalyReason ?? null,
          },
        });

        if (currentPayment.status !== "UNDER_VERIFICATION") {
          if (!canTransitionPayment(currentPayment.status, "UNDER_VERIFICATION")) {
            throw new ImportError(
              `The payment is "${currentPayment.status}" and cannot move into verification.`,
            );
          }
          await tx.payment.update({
            where: { id: currentPayment.id },
            data: { status: "UNDER_VERIFICATION" },
          });
        }

        await writeAuditLog(
          {
            entityType: "BankTransaction",
            entityId: proposal.transactionId,
            orderId,
            action: "transaction.matched",
            actorId: actorId ?? null,
            detail: {
              paymentId,
              orderId,
              reason: proposal.reason,
            },
          },
          tx,
        );
        return "matched";
      });
    } catch (error) {
      if (error instanceof OrderLockError) {
        throw new ImportError("That bank transaction does not exist.");
      }
      throw error;
    }
  }

  try {
    await withBankTransactionLock(proposal.transactionId, async (tx) => {
      const bank = await tx.bankTransaction.findUnique({ where: { id: proposal.transactionId } });
      if (!bank) throw new ImportError("That bank transaction does not exist.");
      const next = proposal.status === "NEEDS_REVIEW" ? "NEEDS_REVIEW" : "UNMATCHED";
      if (bank.status === next) return;

      await tx.bankTransaction.update({
        where: { id: proposal.transactionId },
        data: {
          status: next,
          anomalyReason: proposal.anomalyReason ?? null,
        },
      });
      await writeAuditLog(
        {
          entityType: "BankTransaction",
          entityId: proposal.transactionId,
          action: "transaction.review_required",
          actorId: actorId ?? null,
          detail: { reason: proposal.reason },
        },
        tx,
      );
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new ImportError("That bank transaction does not exist.");
    }
    throw error;
  }

  return "review";
}
