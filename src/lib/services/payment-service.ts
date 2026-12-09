/**
 * Payment service.
 *
 * This module owns the customer-facing payment lifecycle:
 *
 *   UNPAID → AWAITING_TRANSFER → RECEIPT_UPLOADED → UNDER_VERIFICATION
 *          → PAYMENT_VERIFIED → AWAITING_ADMIN_APPROVAL → ADMIN_APPROVED
 *
 * and the failure paths PAYMENT_MISMATCH, PAYMENT_NOT_FOUND,
 * MANUAL_REVIEW_REQUIRED and REJECTED.
 *
 * Two rules are enforced throughout:
 *   - A receipt image is supporting evidence only. It never verifies a
 *     payment on its own.
 *   - An order is never marked paid automatically. Verification requires a
 *     real bank or gateway reference.
 */

import { moneyString } from "@/lib/money";
import { accessCodesMatch, inspectReceipt } from "@/lib/receipts/inspect";
import { isStoredReceiptPointer, storeReceiptObject } from "@/lib/receipts/store";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  assertPaymentTransition,
  assertPaymentVerifiable,
  canTransitionPayment,
  RECEIVED_PAYMENT_STATUSES,
  type PaymentProvider,
  type PaymentStatus,
} from "@/lib/workflow/payment-verification";
import {
  detectMismatch,
  type ReconciliationCandidate,
  type ReconciliationTransaction,
} from "@/lib/workflow/reconciliation";
import { notifyAdministrator } from "@/lib/services/notification-service";
import { OrderLockError, withOrderWriteLock } from "@/lib/services/order-write-lock";
import { transitionOrder } from "./order-service";

export class PaymentServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentServiceError";
  }
}

/** The accepted receipt types. The bytes, not this list alone, decide acceptance. */
export const RECEIPT_MIME_TYPES = ["image/png", "image/jpeg", "image/webp", "application/pdf"] as const;

/** The largest receipt we accept, in bytes. */
export const MAX_RECEIPT_BYTES = 5 * 1024 * 1024;

export interface SubmitTransferInput {
  orderId: string;
  provider: PaymentProvider;
  amount: number;
  transferReference: string;
  transferDate?: Date | null;
  actorId?: string | null;
}

/**
 * Record a customer report of a bank transfer.
 *
 * This does NOT verify the payment. It moves the order to TRANSFER_REPORTED
 * and raises an administrator notification.
 */
export async function submitTransferReport(
  input: SubmitTransferInput,
): Promise<{ paymentId: string }> {
  if (!input.transferReference || input.transferReference.trim().length === 0) {
    throw new PaymentServiceError(
      "A transfer reference is required so we can find your payment in the bank statement.",
    );
  }

  const transferReference = input.transferReference.trim();
  const amount = moneyString(input.amount);
  let reported: { paymentId: string; reference: string; currency: string; expected: string } | null = null;

  try {
    reported = await withOrderWriteLock(input.orderId, async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: input.orderId },
        include: { payments: true },
      });
      if (!order) throw new PaymentServiceError("That order does not exist.");

      const existing = order.payments[0];
      if (!existing) {
        throw new PaymentServiceError("This order has no payment record to update.");
      }
      if (existing.status === "ADMIN_APPROVED") {
        throw new PaymentServiceError("This payment has already been approved.");
      }
      if (existing.status === "RECEIPT_UPLOADED" && existing.transferReference === transferReference) {
        return null;
      }

      let status = existing.status;
      let orderStatus = order.status;
      if (status === "REJECTED") {
        const reopened = assertPaymentTransition(status, "AWAITING_TRANSFER");
        await tx.payment.update({ where: { id: existing.id }, data: { status: reopened, failureReason: null } });
        status = reopened;
      }
      if (orderStatus === "PAYMENT_FAILED" || orderStatus === "PAYMENT_MISMATCH") {
        orderStatus = await transitionOrder(order.id, "AWAITING_CUSTOMER_PAYMENT", {
          actorId: input.actorId ?? null,
          tx,
        });
      }
      if (status === "UNPAID") {
        const opened = assertPaymentTransition(status, "AWAITING_TRANSFER");
        await tx.payment.update({ where: { id: existing.id }, data: { status: opened } });
        await writeAuditLog(
          {
            entityType: "Payment",
            entityId: existing.id,
            orderId: order.id,
            action: "payment.awaiting_transfer",
            actorId: input.actorId ?? null,
            detail: { from: status, to: opened },
          },
          tx,
        );
        status = opened;
      }

      if (!canTransitionPayment(status, "RECEIPT_UPLOADED")) {
        throw new PaymentServiceError(
          `A payment in state "${status}" cannot accept a transfer report.`,
        );
      }

      const expected = moneyString(order.expectedAmount ?? order.totalAmount);
      const mismatch = detectMismatch(amount, expected);
      const payment = await tx.payment.update({
        where: { id: existing.id },
        data: {
          status: "RECEIPT_UPLOADED",
          amount,
          transferReference,
          transferDate: input.transferDate ?? null,
          reportedAt: new Date(),
        },
      });

      await writeAuditLog(
        {
          entityType: "Payment",
          entityId: payment.id,
          orderId: order.id,
          action: "payment.transfer_reported",
          actorId: input.actorId ?? null,
          detail: {
            provider: input.provider,
            amount,
            expectedAmount: expected,
            transferReference,
            hasMismatch: mismatch.mismatch,
          },
        },
        tx,
      );

      if (orderStatus === "AWAITING_CUSTOMER_PAYMENT" || orderStatus === "TRANSFER_REPORTED") {
        await transitionOrder(order.id, "TRANSFER_REPORTED", {
          actorId: input.actorId ?? null,
          detail: { amount },
          tx,
        });
      }

      return {
        paymentId: payment.id,
        reference: order.reference,
        currency: order.currency,
        expected,
      };
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new PaymentServiceError("That order does not exist.");
    }
    throw error;
  }

  if (!reported) {
    const existing = await prisma.payment.findFirst({
      where: { orderId: input.orderId, transferReference },
      select: { id: true },
    });
    if (!existing) throw new PaymentServiceError("This order has no payment record to update.");
    return { paymentId: existing.id };
  }

  try {
    await notifyAdministrator({
      event: "payment_reported",
      orderId: input.orderId,
      entityId: reported.paymentId,
      summary: `Order ${reported.reference}: a customer reported a ${amount} ${reported.currency} transfer via ${input.provider}.`,
      detail: {
        reference: reported.reference,
        amount,
        expectedAmount: reported.expected,
        transferReference,
      },
    });
  } catch (error) {
    logger.error("Payment report notification failed", {
      orderId: input.orderId,
      paymentId: reported.paymentId,
      reason: error instanceof Error ? error.message : "notification failed",
    });
  }

  return { paymentId: reported.paymentId };
}

/**
 * Attach a receipt image to a payment.
 *
 * The image is evidence, not proof. It is stored, checksummed, and linked to
 * the payment, but it never changes the payment status on its own.
 */
/**
 * Confirm the caller holds this order's tracking code.
 *
 * Knowing the order id is not enough to attach a receipt.
 */
export async function assertCustomerOwnsOrder(orderId: string, accessCode: string): Promise<void> {
  const tracking = await prisma.orderTracking.findUnique({
    where: { orderId },
    select: { accessCode: true },
  });
  if (!tracking || !accessCodesMatch(tracking.accessCode, accessCode)) {
    throw new PaymentServiceError("That order could not be confirmed.");
  }
}

export async function attachReceipt(
  paymentId: string,
  file: { buffer: Buffer; filename: string; contentType: string },
  actorId?: string | null,
): Promise<{ receiptId: string }> {
  const inspection = inspectReceipt(file.buffer, file.contentType);
  if (!inspection.ok) {
    throw new PaymentServiceError(inspection.reason);
  }

  const located = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { orderId: true },
  });
  if (!located) throw new PaymentServiceError("That payment does not exist.");

  const filename = sanitizeFilename(file.filename);

  try {
    const receiptId = await withOrderWriteLock(located.orderId, async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment || payment.orderId !== located.orderId) {
        throw new PaymentServiceError("That payment does not exist.");
      }

      const duplicate = await tx.paymentReceipt.findFirst({
        where: { paymentId, checksum: inspection.checksum },
      });
      if (duplicate) {
        if (!isStoredReceiptPointer(duplicate.storagePath)) {
          const storagePath = await storeReceiptObject(tx, file.buffer);
          await tx.paymentReceipt.update({
            where: { id: duplicate.id },
            data: {
              storagePath,
              contentType: inspection.contentType,
              sizeBytes: inspection.sizeBytes,
            },
          });
        }
        return duplicate.id;
      }

      let storagePath: string;
      try {
        storagePath = await storeReceiptObject(tx, file.buffer);
      } catch (error) {
        throw new PaymentServiceError(
          error instanceof Error ? error.message : "The receipt could not be stored.",
        );
      }

      const receipt = await tx.paymentReceipt.create({
        data: {
          paymentId,
          orderId: payment.orderId,
          storagePath,
          filename,
          contentType: inspection.contentType,
          sizeBytes: inspection.sizeBytes,
          checksum: inspection.checksum,
        },
      });

      await writeAuditLog(
        {
          entityType: "PaymentReceipt",
          entityId: receipt.id,
          orderId: payment.orderId,
          action: "payment.receipt_uploaded",
          actorId: actorId ?? null,
          detail: {
            filename: receipt.filename,
            contentType: receipt.contentType,
            sizeBytes: receipt.sizeBytes,
            checksum: inspection.checksum,
          },
        },
        tx,
      );

      return receipt.id;
    });

    logger.info("Payment receipt stored", { paymentId, sizeBytes: file.buffer.length });
    return { receiptId };
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new PaymentServiceError("That payment does not exist.");
    }
    throw error;
  }
}

/**
 * Move a payment into verification.
 */
export async function beginVerification(
  paymentId: string,
  actorId?: string | null,
): Promise<PaymentStatus> {
  await setPaymentStatus(paymentId, "UNDER_VERIFICATION", actorId);
  return "UNDER_VERIFICATION";
}

/**
 * Verify a payment against a real bank or gateway reference.
 *
 * The receipt image is never consulted here. Verification requires a
 * reference returned by the provider or read from the receiving account.
 */
export async function verifyPayment(
  paymentId: string,
  input: {
    gatewayReference: string;
    verificationMethod: string;
    actorId?: string | null;
    /** Writes the staff confirmation audit in the same transaction as the verification. */
    staffConfirmation?: boolean;
  },
): Promise<void> {
  const located = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { orderId: true },
  });
  if (!located) throw new PaymentServiceError("That payment does not exist.");

  let mismatchNotice: {
    orderId: string;
    reference: string;
    currency: string;
    received: string;
    expected: string;
    delta: string;
  } | null = null;
  let verifiedNotice: {
    orderId: string;
    reference: string;
    amount: string;
    currency: string;
    gatewayReference: string;
    verificationMethod: string;
  } | null = null;

  try {
    await withOrderWriteLock(located.orderId, async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { order: true },
      });
      if (!payment) throw new PaymentServiceError("That payment does not exist.");

      const expected = payment.order.expectedAmount ?? payment.order.totalAmount;
      const sameReference = payment.gatewayReference === input.gatewayReference;
      if (
        sameReference &&
        (RECEIVED_PAYMENT_STATUSES as readonly string[]).includes(payment.status)
      ) {
        return;
      }

      const mismatch = detectMismatch(payment.amount, expected);
      if (mismatch.mismatch) {
        if (payment.status !== "PAYMENT_MISMATCH") {
          const next = assertPaymentTransition(payment.status, "PAYMENT_MISMATCH");
          await tx.payment.update({ where: { id: payment.id }, data: { status: next } });
          await writeAuditLog(
            {
              entityType: "Payment",
              entityId: payment.id,
              orderId: payment.orderId,
              action: "payment.payment_mismatch",
              actorId: input.actorId ?? null,
              detail: {
                from: payment.status,
                to: next,
                received: moneyString(payment.amount),
                expected: moneyString(expected),
                delta: mismatch.delta,
              },
            },
            tx,
          );
        }
        mismatchNotice = {
          orderId: payment.orderId,
          reference: payment.order.reference,
          currency: payment.currency,
          received: moneyString(payment.amount),
          expected: moneyString(expected),
          delta: mismatch.delta,
        };
        return;
      }

      const method = assertPaymentVerifiable({
        status: "verified",
        provider: payment.provider,
        amount: payment.amount,
        currency: payment.currency,
        gatewayReference: input.gatewayReference,
        verificationMethod: input.verificationMethod,
        expectedAmount: expected,
      });

      await tx.payment.update({
        where: { id: paymentId },
        data: {
          status: "PAYMENT_VERIFIED",
          gatewayReference: input.gatewayReference,
          verificationMethod: method,
          verifiedAt: new Date(),
        },
      });

      await writeAuditLog(
        {
          entityType: "Payment",
          entityId: paymentId,
          orderId: payment.orderId,
          action: "payment.verified",
          actorId: input.actorId ?? null,
          detail: { gatewayReference: input.gatewayReference, verificationMethod: method },
        },
        tx,
      );

      if (input.staffConfirmation) {
        await writeAuditLog(
          {
            entityType: "Payment",
            entityId: paymentId,
            orderId: payment.orderId,
            action: "payment.verified_by_staff",
            actorId: input.actorId ?? null,
            detail: { gatewayReference: input.gatewayReference, verificationMethod: method },
          },
          tx,
        );
      }

      if (
        payment.order.status === "PAYMENT_UNDER_VERIFICATION" ||
        payment.order.status === "TRANSFER_REPORTED"
      ) {
        await transitionOrder(payment.orderId, "PAYMENT_UNDER_VERIFICATION", {
          actorId: input.actorId ?? null,
          tx,
        });
        await transitionOrder(payment.orderId, "PAYMENT_VERIFIED", {
          actorId: input.actorId ?? null,
          tx,
        });
        await transitionOrder(payment.orderId, "AWAITING_ADMIN_APPROVAL", {
          actorId: input.actorId ?? null,
          tx,
        });
      }

      verifiedNotice = {
        orderId: payment.orderId,
        reference: payment.order.reference,
        amount: moneyString(payment.amount),
        currency: payment.currency,
        gatewayReference: input.gatewayReference,
        verificationMethod: method,
      };
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new PaymentServiceError("That payment does not exist.");
    }
    throw error;
  }

  if (mismatchNotice) {
    const notice = mismatchNotice as {
      orderId: string;
      reference: string;
      currency: string;
      received: string;
      expected: string;
      delta: string;
    };
    await notifyAdministrator({
      event: "payment_mismatch",
      orderId: notice.orderId,
      entityId: paymentId,
      summary:
        `Order ${notice.reference}: received ${notice.received} ${notice.currency} ` +
        `but ${notice.expected} ${notice.currency} was expected.`,
      detail: {
        received: notice.received,
        expected: notice.expected,
        delta: notice.delta,
      },
    });
    throw new PaymentServiceError(
      `The received amount (${notice.received}) does not match the expected amount (${notice.expected}).`,
    );
  }

  if (verifiedNotice) {
    const notice = verifiedNotice as {
      orderId: string;
      reference: string;
      amount: string;
      currency: string;
      gatewayReference: string;
      verificationMethod: string;
    };
    await notifyAdministrator({
      event: "transaction_matched",
      orderId: notice.orderId,
      entityId: paymentId,
      summary: `Order ${notice.reference}: a ${notice.amount} ${notice.currency} payment was verified.`,
      detail: {
        gatewayReference: notice.gatewayReference,
        verificationMethod: notice.verificationMethod,
      },
    });
  }
}

/**
 * Set a payment status, enforcing the transition table.
 */
export async function setPaymentStatus(
  paymentId: string,
  status: PaymentStatus,
  actorId?: string | null,
  detail?: Record<string, unknown>,
): Promise<void> {
  const located = await prisma.payment.findUnique({
    where: { id: paymentId },
    select: { orderId: true },
  });
  if (!located) throw new PaymentServiceError("That payment does not exist.");

  let notify = false;
  try {
    await withOrderWriteLock(located.orderId, async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new PaymentServiceError("That payment does not exist.");
      if (payment.status === status) return;

      const next = assertPaymentTransition(payment.status, status);
      await tx.payment.update({ where: { id: paymentId }, data: { status: next } });
      await writeAuditLog(
        {
          entityType: "Payment",
          entityId: paymentId,
          orderId: payment.orderId,
          action: `payment.${next.toLowerCase()}`,
          actorId: actorId ?? null,
          detail: { from: payment.status, to: next, ...(detail ?? {}) },
        },
        tx,
      );
      notify = next === "MANUAL_REVIEW_REQUIRED";
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new PaymentServiceError("That payment does not exist.");
    }
    throw error;
  }

  if (notify) {
    await notifyAdministrator({
      event: "manual_review_required",
      orderId: located.orderId,
      entityId: paymentId,
      summary: `Order ${located.orderId}: a payment needs manual review.`,
      detail,
    });
  }
}

/**
 * Collect the open payment candidates that a bank transaction could match.
 */
export async function collectReconciliationCandidates(): Promise<ReconciliationCandidate[]> {
  const payments = await prisma.payment.findMany({
    where: {
      status: {
        in: [
          "AWAITING_TRANSFER",
          "RECEIPT_UPLOADED",
          "UNDER_VERIFICATION",
          "PAYMENT_MISMATCH",
          "PAYMENT_NOT_FOUND",
          "MANUAL_REVIEW_REQUIRED",
        ],
      },
    },
    include: { order: { include: { customer: true } } },
    orderBy: { createdAt: "asc" },
  });

  return payments.map((payment) => ({
    paymentId: payment.id,
    orderId: payment.orderId,
    orderReference: payment.order.reference,
    expectedAmount: payment.order.expectedAmount ?? payment.order.totalAmount,
    currency: payment.currency,
    transferReference: payment.transferReference,
    customerEmail: payment.order.customer.email,
    customerName: payment.order.customer.name,
    transferDate: payment.transferDate,
    paymentStatus: payment.status,
  }));
}

/**
 * Collect the bank transactions that are waiting to be matched.
 */
export async function collectUnmatchedTransactions(): Promise<ReconciliationTransaction[]> {
  const rows = await prisma.bankTransaction.findMany({
    where: { status: { in: ["UNMATCHED", "NEEDS_REVIEW"] } },
    orderBy: { createdAt: "asc" },
  });

  return rows.map((row) => ({
    id: row.id,
    transactionReference: row.transactionReference,
    accountIdentifier: row.accountIdentifier,
    amount: row.amount,
    currency: row.currency,
    direction: row.direction,
    valueDate: row.valueDate,
    counterparty: row.counterparty,
    transferReference: row.transferReference,
    status: row.status,
    matchedOrderId: row.matchedOrderId,
    matchedPaymentId: row.matchedPaymentId,
  }));
}

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
}
