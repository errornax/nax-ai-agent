/**
 * Payment verification and reconciliation rules.
 *
 * Absolute rules 7 and 8:
 *   - Never use fake bank transactions.
 *   - Never treat screenshots as proof of payment.
 *
 * A payment therefore only becomes `verified` when it carries a gateway
 * reference and a verification method that is an actual check against the
 * provider or the receiving bank account. A screenshot-based confirmation is
 * explicitly NOT accepted, no matter who submits it.
 */

import { compareMoney, moneyDiffersByMoreThan, moneyString, type MoneyLike } from "@/lib/money";

export const PAYMENT_STATUSES = [
  "UNPAID",
  "AWAITING_TRANSFER",
  "RECEIPT_UPLOADED",
  "UNDER_VERIFICATION",
  "PAYMENT_VERIFIED",
  "PAYMENT_MISMATCH",
  "PAYMENT_NOT_FOUND",
  "MANUAL_REVIEW_REQUIRED",
  "AWAITING_ADMIN_APPROVAL",
  "ADMIN_APPROVED",
  "REJECTED",
  "REFUNDED",
] as const;

export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export const PAYMENT_PROVIDERS = ["urpay", "al_rajhi", "bank_transfer"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];

/**
 * Accepted verification methods. `screenshot` is intentionally absent — a
 * screenshot is never sufficient proof of payment.
 */
export const VERIFICATION_METHODS = [
  "gateway_api_callback",
  "gateway_api_query",
  "manual_bank_confirmation",
  "bank_statement_match",
] as const;
export type VerificationMethod = (typeof VERIFICATION_METHODS)[number];

export const REJECTED_VERIFICATION_METHODS = ["screenshot", "customer_claim", "invoice"] as const;

/** Transaction statuses used by the reconciliation engine. */
export const TRANSACTION_STATUSES = [
  "UNMATCHED",
  "MATCHED",
  "NEEDS_REVIEW",
  "DUPLICATE",
  "REJECTED",
] as const;

export type TransactionStatus = (typeof TRANSACTION_STATUSES)[number];

export class PaymentVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PaymentVerificationError";
  }
}

export interface PaymentVerificationInput {
  status: string;
  provider: string;
  amount: MoneyLike;
  currency: string;
  gatewayReference?: string | null;
  verificationMethod?: string | null;
  expectedAmount?: MoneyLike;
}

/**
 * Validate that a payment may be marked as verified.
 * Returns the normalised verification method, or throws.
 */
export function assertPaymentVerifiable(input: PaymentVerificationInput): VerificationMethod {
  if (!(PAYMENT_PROVIDERS as readonly string[]).includes(input.provider)) {
    throw new PaymentVerificationError(
      `Unsupported payment provider "${input.provider}". Expected one of: ${PAYMENT_PROVIDERS.join(", ")}.`,
    );
  }

  if (
    input.gatewayReference != null &&
    (REJECTED_VERIFICATION_METHODS as readonly string[]).includes(input.gatewayReference)
  ) {
    throw new PaymentVerificationError(
      `A ${input.gatewayReference} reference can never constitute proof of payment.`,
    );
  }

  if (!input.gatewayReference || input.gatewayReference.trim().length === 0) {
    throw new PaymentVerificationError(
      "Payment cannot be verified without a gateway reference returned by the provider.",
    );
  }

  const method = input.verificationMethod;
  if (!method || !(VERIFICATION_METHODS as readonly string[]).includes(method)) {
    throw new PaymentVerificationError(
      `Payment verification requires one of: ${VERIFICATION_METHODS.join(", ")}. ` +
        `Screenshots and customer claims are never accepted as proof of payment.`,
    );
  }

  if (compareMoney(input.amount, 0) <= 0) {
    throw new PaymentVerificationError("Payment amount must be greater than zero.");
  }

  if (
    input.expectedAmount != null &&
    moneyDiffersByMoreThan(input.expectedAmount, input.amount, "0.001")
  ) {
    throw new PaymentVerificationError(
      `Payment amount ${moneyString(input.amount)} does not match the expected order total ${moneyString(input.expectedAmount)}.`,
    );
  }

  return method as VerificationMethod;
}

export function isPaymentProvider(value: unknown): value is PaymentProvider {
  return typeof value === "string" && (PAYMENT_PROVIDERS as readonly string[]).includes(value);
}

export function isPaymentStatus(value: unknown): value is PaymentStatus {
  return typeof value === "string" && (PAYMENT_STATUSES as readonly string[]).includes(value);
}

export function isTransactionStatus(value: unknown): value is TransactionStatus {
  return typeof value === "string" && (TRANSACTION_STATUSES as readonly string[]).includes(value);
}

/**
 * Payment statuses that represent money we have actually received.
 * Only these may be counted as revenue.
 */
export const RECEIVED_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  "PAYMENT_VERIFIED",
  "AWAITING_ADMIN_APPROVAL",
  "ADMIN_APPROVED",
];

/**
 * Payment statuses that are still waiting on something.
 * These are "pending" in every financial report.
 */
export const PENDING_PAYMENT_STATUSES: readonly PaymentStatus[] = [
  "UNPAID",
  "AWAITING_TRANSFER",
  "RECEIPT_UPLOADED",
  "UNDER_VERIFICATION",
  "MANUAL_REVIEW_REQUIRED",
  "AWAITING_ADMIN_APPROVAL",
];

/**
 * The payment status transitions the server permits.
 *
 * A payment never reaches `ADMIN_APPROVED` without an administrator
 * decision, and never reaches `PAYMENT_VERIFIED` without a real reference.
 */
export const PAYMENT_TRANSITIONS: Record<PaymentStatus, readonly PaymentStatus[]> = {
  UNPAID: ["AWAITING_TRANSFER", "REJECTED"],
  AWAITING_TRANSFER: ["RECEIPT_UPLOADED", "UNDER_VERIFICATION", "MANUAL_REVIEW_REQUIRED", "REJECTED"],
  RECEIPT_UPLOADED: ["UNDER_VERIFICATION", "MANUAL_REVIEW_REQUIRED", "REJECTED"],
  UNDER_VERIFICATION: [
    "PAYMENT_VERIFIED",
    "PAYMENT_MISMATCH",
    "PAYMENT_NOT_FOUND",
    "MANUAL_REVIEW_REQUIRED",
    "REJECTED",
  ],
  PAYMENT_VERIFIED: ["AWAITING_ADMIN_APPROVAL", "PAYMENT_MISMATCH", "MANUAL_REVIEW_REQUIRED", "REJECTED"],
  PAYMENT_MISMATCH: ["UNDER_VERIFICATION", "MANUAL_REVIEW_REQUIRED", "REJECTED"],
  PAYMENT_NOT_FOUND: ["UNDER_VERIFICATION", "MANUAL_REVIEW_REQUIRED", "REJECTED"],
  MANUAL_REVIEW_REQUIRED: ["PAYMENT_VERIFIED", "PAYMENT_MISMATCH", "PAYMENT_NOT_FOUND", "REJECTED"],
  AWAITING_ADMIN_APPROVAL: ["ADMIN_APPROVED", "REJECTED", "MANUAL_REVIEW_REQUIRED"],
  ADMIN_APPROVED: ["REFUNDED"],
  REJECTED: ["AWAITING_TRANSFER"],
  REFUNDED: [],
};

export class PaymentTransitionError extends Error {
  constructor(from: string, to: string) {
    super(
      `Illegal payment transition ${from} -> ${to}. Allowed: ${(
        PAYMENT_TRANSITIONS[from as PaymentStatus] ?? []
      ).join(", ") || "none"}`,
    );
    this.name = "PaymentTransitionError";
  }
}

export function canTransitionPayment(from: string, to: string): boolean {
  if (!isPaymentStatus(from) || !isPaymentStatus(to)) return false;
  return PAYMENT_TRANSITIONS[from].includes(to);
}

export function assertPaymentTransition(from: string, to: string): PaymentStatus {
  if (!canTransitionPayment(from, to)) {
    throw new PaymentTransitionError(from, to);
  }
  return to as PaymentStatus;
}
