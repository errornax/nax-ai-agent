/**
 * Customer-facing stages for a subscription sold by bank transfer.
 *
 * The labels follow the order the customer actually reaches. A receipt never
 * counts as a confirmed payment, and an activation code is never created here.
 */

import type { Locale } from "@/lib/i18n/translations";
import { translate } from "@/lib/i18n/locale";

export const PLAN_SKU_PREFIX = "nax-claude-";

export const SALE_STAGES = [
  "PENDING_PAYMENT",
  "RECEIPT_UPLOADED",
  "PAYMENT_UNDER_REVIEW",
  "PAYMENT_REJECTED",
  "PAYMENT_CONFIRMED",
  "ACTIVATION_PREPARATION",
  "READY_FOR_DELIVERY",
  "DELIVERED",
  "DELIVERY_FAILED",
] as const;

export type SaleStage = (typeof SALE_STAGES)[number];

export type HandoffStatus = "draft" | "ready" | "delivered";

export interface SaleStageInput {
  orderStatus: string;
  paymentStatus: string | null;
  receiptCount: number;
  transferReference: string | null;
  handoffStatus: HandoffStatus | null;
  emailStatus: string | null;
}

const REVIEW_PAYMENT = new Set([
  "UNDER_VERIFICATION",
  "PAYMENT_VERIFIED",
  "AWAITING_ADMIN_APPROVAL",
  "MANUAL_REVIEW_REQUIRED",
]);

const REVIEW_ORDER = new Set(["PAYMENT_UNDER_VERIFICATION", "PAYMENT_VERIFIED", "AWAITING_ADMIN_APPROVAL"]);

const REJECTED_PAYMENT = new Set(["REJECTED", "PAYMENT_MISMATCH", "PAYMENT_NOT_FOUND"]);

const REJECTED_ORDER = new Set(["PAYMENT_FAILED", "PAYMENT_MISMATCH"]);

export function planSku(planId: string): string {
  return `${PLAN_SKU_PREFIX}${planId}`;
}

export function isPlanSku(sku: string | null | undefined): boolean {
  return typeof sku === "string" && sku.startsWith(PLAN_SKU_PREFIX);
}

export function planCheckoutHref(planId: string): string {
  return `/storefront/checkout?plan=${encodeURIComponent(planId)}`;
}

export function isSaleStage(value: string): value is SaleStage {
  return (SALE_STAGES as readonly string[]).includes(value);
}

/**
 * The stage a customer should read.
 *
 * Payment is confirmed only after an administrator approval. Uploading a
 * receipt moves the order to receipt review, not to a paid state.
 */
export function customerSaleStage(input: SaleStageInput): SaleStage {
  if (input.handoffStatus === "delivered") {
    return input.emailStatus === "failed" ? "DELIVERY_FAILED" : "DELIVERED";
  }
  if (input.handoffStatus === "ready") return "READY_FOR_DELIVERY";
  if (input.handoffStatus === "draft") return "ACTIVATION_PREPARATION";

  if (input.orderStatus === "PAYMENT_APPROVED" || input.paymentStatus === "ADMIN_APPROVED") {
    return "PAYMENT_CONFIRMED";
  }

  if (
    (input.paymentStatus != null && REJECTED_PAYMENT.has(input.paymentStatus)) ||
    REJECTED_ORDER.has(input.orderStatus)
  ) {
    return "PAYMENT_REJECTED";
  }

  if (
    (input.paymentStatus != null && REVIEW_PAYMENT.has(input.paymentStatus)) ||
    REVIEW_ORDER.has(input.orderStatus)
  ) {
    return "PAYMENT_UNDER_REVIEW";
  }

  if (
    input.paymentStatus === "RECEIPT_UPLOADED" ||
    input.orderStatus === "TRANSFER_REPORTED" ||
    input.receiptCount > 0 ||
    (input.transferReference != null && input.transferReference.trim().length > 0)
  ) {
    return "RECEIPT_UPLOADED";
  }

  return "PENDING_PAYMENT";
}

export function saleStageLabel(locale: Locale, stage: SaleStage): string {
  return translate(locale, `sale.stage.${stage}`);
}

export function saleStageDescription(locale: Locale, stage: SaleStage): string {
  return translate(locale, `sale.stage.${stage}.body`);
}

const HANDOFF_MOVES: Record<"none" | HandoffStatus, readonly HandoffStatus[]> = {
  none: ["draft"],
  draft: ["draft", "ready"],
  ready: ["draft", "ready", "delivered"],
  delivered: [],
};

export function canMoveHandoff(from: "none" | HandoffStatus, to: HandoffStatus): boolean {
  return HANDOFF_MOVES[from].includes(to);
}

/**
 * A recorded delivery can send the same activation again when the email did
 * not finish. `pending` is the state left when delivery was saved and the
 * process stopped before the provider result was stored. `sent` is final.
 */
export function canRetryDeliveryEmail(emailStatus: string | null): boolean {
  return emailStatus === "failed" || emailStatus === "disabled" || emailStatus === "pending";
}
