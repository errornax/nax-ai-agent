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

import { createHash } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import {
  assertPaymentTransition,
  assertPaymentVerifiable,
  canTransitionPayment,
  type PaymentProvider,
  type PaymentStatus,
} from "@/lib/workflow/payment-verification";
import {
  detectMismatch,
  type ReconciliationCandidate,
  type ReconciliationTransaction,
} from "@/lib/workflow/reconciliation";
import { notifyAdministrator } from "@/lib/services/notification-service";
import { transitionOrder } from "./order-service";

export class PaymentServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentServiceError";
  }
}

/** The accepted receipt image types. */
export const RECEIPT_MIME_TYPES = ["image/png", "image/jpeg", "image/webp"] as const;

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
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: { payments: true },
  });

  if (!order) throw new PaymentServiceError("That order does not exist.");

  const existing = order.payments[0];
  if (!existing) {
    throw new PaymentServiceError("This order has no payment record to update.");
  }

  if (!input.transferReference || input.transferReference.trim().length === 0) {
    throw new PaymentServiceError(
      "A transfer reference is required so we can find your payment in the bank statement.",
    );
  }

  if (existing.status === "ADMIN_APPROVED") {
    throw new PaymentServiceError("This payment has already been approved.");
  }

  // A payment that is still UNPAID first has to be opened for transfer. The
  // customer reports against an open transfer, so the payment is moved to
  // AWAITING_TRANSFER before the report is recorded.
  const currentStatus =
    existing.status === "UNPAID"
      ? await (async () => {
          await setPaymentStatus(existing.id, "AWAITING_TRANSFER", input.actorId ?? null);
          return "AWAITING_TRANSFER" as const;
        })()
      : existing.status;

  if (!canTransitionPayment(currentStatus, "RECEIPT_UPLOADED")) {
    throw new PaymentServiceError(
      `A payment in state "${currentStatus}" cannot accept a transfer report.`,
    );
  }

  const mismatch = detectMismatch(input.amount, order.expectedAmount ?? order.totalAmount);

  const payment = await prisma.payment.update({
    where: { id: existing.id },
    data: {
      status: "RECEIPT_UPLOADED",
      amount: input.amount,
      transferReference: input.transferReference.trim(),
      transferDate: input.transferDate ?? null,
      reportedAt: new Date(),
    },
  });

  await writeAuditLog({
    entityType: "Payment",
    entityId: payment.id,
    orderId: order.id,
    action: "payment.transfer_reported",
    actorId: input.actorId ?? null,
    detail: {
      provider: input.provider,
      amount: input.amount,
      expectedAmount: order.expectedAmount ?? order.totalAmount,
      transferReference: payment.transferReference,
      hasMismatch: mismatch.mismatch,
    },
  });

  // The order moves forward only if the state machine allows it.
  if (order.status === "AWAITING_CUSTOMER_PAYMENT" || order.status === "TRANSFER_REPORTED") {
    await transitionOrder(order.id, "TRANSFER_REPORTED", {
      actorId: input.actorId ?? null,
      detail: { amount: input.amount },
    });
  }

  await notifyAdministrator({
    event: "payment_reported",
    orderId: order.id,
    entityId: payment.id,
    summary: `Order ${order.reference}: a customer reported a ${input.amount} ${order.currency} transfer via ${input.provider}.`,
    detail: {
      reference: order.reference,
      amount: input.amount,
      expectedAmount: order.expectedAmount ?? order.totalAmount,
      transferReference: payment.transferReference,
    },
  });

  return { paymentId: payment.id };
}

/**
 * Attach a receipt image to a payment.
 *
 * The image is evidence, not proof. It is stored, checksummed, and linked to
 * the payment, but it never changes the payment status on its own.
 */
export async function attachReceipt(
  paymentId: string,
  file: { buffer: Buffer; filename: string; contentType: string },
  actorId?: string | null,
): Promise<{ receiptId: string }> {
  if (!(RECEIPT_MIME_TYPES as readonly string[]).includes(file.contentType)) {
    throw new PaymentServiceError(
      `Receipts must be one of: ${RECEIPT_MIME_TYPES.join(", ")}. Received "${file.contentType}".`,
    );
  }

  if (file.buffer.length > MAX_RECEIPT_BYTES) {
    throw new PaymentServiceError(
      `A receipt may be at most ${Math.round(MAX_RECEIPT_BYTES / 1024 / 1024)} MB.`,
    );
  }

  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new PaymentServiceError("That payment does not exist.");

  const checksum = hashBuffer(file.buffer);

  // A receipt with the same checksum on the same payment is a duplicate
  // upload and is not stored twice.
  const duplicate = await prisma.paymentReceipt.findFirst({
    where: { paymentId, checksum },
  });

  if (duplicate) {
    throw new PaymentServiceError("This exact receipt has already been uploaded.");
  }

  const storagePath = `receipts/${paymentId}/${checksum.slice(0, 16)}-${sanitizeFilename(file.filename)}`;

  const receipt = await prisma.paymentReceipt.create({
    data: {
      paymentId,
      orderId: payment.orderId,
      storagePath,
      filename: sanitizeFilename(file.filename),
      contentType: file.contentType,
      sizeBytes: file.buffer.length,
      checksum,
    },
  });

  await writeAuditLog({
    entityType: "PaymentReceipt",
    entityId: receipt.id,
    orderId: payment.orderId,
    action: "payment.receipt_uploaded",
    actorId: actorId ?? null,
    // The filename and checksum are recorded; the file contents are not.
    detail: { filename: receipt.filename, sizeBytes: receipt.sizeBytes, checksum },
  });

  logger.info("Payment receipt stored", { paymentId, sizeBytes: receipt.sizeBytes });

  return { receiptId: receipt.id };
}

/**
 * Move a payment into verification.
 */
export async function beginVerification(
  paymentId: string,
  actorId?: string | null,
): Promise<PaymentStatus> {
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new PaymentServiceError("That payment does not exist.");

  const next = assertPaymentTransition(payment.status, "UNDER_VERIFICATION");

  await prisma.payment.update({ where: { id: paymentId }, data: { status: next } });

  await writeAuditLog({
    entityType: "Payment",
    entityId: paymentId,
    orderId: payment.orderId,
    action: "payment.verification_started",
    actorId: actorId ?? null,
    detail: { from: payment.status, to: next },
  });

  return next;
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
  },
): Promise<void> {
  const payment = await prisma.payment.findUnique({
    where: { id: paymentId },
    include: { order: true },
  });

  if (!payment) throw new PaymentServiceError("That payment does not exist.");

  const expected = payment.order.expectedAmount ?? payment.order.totalAmount;

  // Detect a mismatch before verifying. A mismatched amount must not be
  // recorded as verified.
  const mismatch = detectMismatch(payment.amount, expected);
  if (mismatch.mismatch) {
    await setPaymentStatus(payment.id, "PAYMENT_MISMATCH", input.actorId, {
      received: payment.amount,
      expected,
      delta: mismatch.delta,
    });

    await notifyAdministrator({
      event: "payment_mismatch",
      orderId: payment.orderId,
      entityId: payment.id,
      summary:
        `Order ${payment.order.reference}: received ${payment.amount} ${payment.currency} ` +
        `but ${expected} ${payment.order.currency} was expected.`,
      detail: { received: payment.amount, expected, delta: mismatch.delta },
    });

    throw new PaymentServiceError(
      `The received amount (${payment.amount}) does not match the expected amount (${expected}).`,
    );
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

  await prisma.payment.update({
    where: { id: paymentId },
    data: {
      status: "PAYMENT_VERIFIED",
      gatewayReference: input.gatewayReference,
      verificationMethod: method,
      verifiedAt: new Date(),
    },
  });

  await writeAuditLog({
    entityType: "Payment",
    entityId: paymentId,
    orderId: payment.orderId,
    action: "payment.verified",
    actorId: input.actorId ?? null,
    detail: { gatewayReference: input.gatewayReference, verificationMethod: method },
  });

  await notifyAdministrator({
    event: "transaction_matched",
    orderId: payment.orderId,
    entityId: payment.id,
    summary: `Order ${payment.order.reference}: a ${payment.amount} ${payment.currency} payment was verified.`,
    detail: { gatewayReference: input.gatewayReference, verificationMethod: method },
  });

  // Move the order forward if the state machine allows it.
  const order = payment.order;
  if (order.status === "PAYMENT_UNDER_VERIFICATION" || order.status === "TRANSFER_REPORTED") {
    await transitionOrder(payment.orderId, "PAYMENT_UNDER_VERIFICATION", {
      actorId: input.actorId ?? null,
    });
    await transitionOrder(payment.orderId, "PAYMENT_VERIFIED", {
      actorId: input.actorId ?? null,
    });
    await transitionOrder(payment.orderId, "AWAITING_ADMIN_APPROVAL", {
      actorId: input.actorId ?? null,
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
  const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
  if (!payment) throw new PaymentServiceError("That payment does not exist.");

  const next = assertPaymentTransition(payment.status, status);

  await prisma.payment.update({ where: { id: paymentId }, data: { status: next } });

  await writeAuditLog({
    entityType: "Payment",
    entityId: paymentId,
    orderId: payment.orderId,
    action: `payment.${next.toLowerCase()}`,
    actorId: actorId ?? null,
    detail: { from: payment.status, to: next, ...(detail ?? {}) },
  });

  if (next === "MANUAL_REVIEW_REQUIRED") {
    await notifyAdministrator({
      event: "manual_review_required",
      orderId: payment.orderId,
      entityId: paymentId,
      summary: `Order ${payment.orderId}: a payment needs manual review.`,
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

function hashBuffer(buffer: Buffer): string {
  return createHash("sha256").update(buffer).digest("hex");
}

function sanitizeFilename(filename: string): string {
  return filename.replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
}
