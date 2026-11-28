/**
 * Customer-facing order progress.
 *
 * The customer must never see internal workflow detail — the existence of an
 * approval gate, the name of a supplier, a cost figure, or an internal
 * failure reason. This module maps the internal status onto a small set of
 * customer-visible stages.
 *
 * The mapping is derived from the same state machine the server uses, so the
 * customer's view can never drift from the real order status.
 */

import { HAPPY_PATH, type OrderStatus } from "./order-state-machine";

/** The coarse stages a customer sees. */
export const CUSTOMER_STAGES = [
  { key: "received", label: "Order received" },
  { key: "awaiting_payment", label: "Awaiting your payment" },
  { key: "payment_confirmed", label: "Payment confirmed" },
  { key: "preparing", label: "Preparing your product" },
  { key: "quality_checked", label: "Quality checked" },
  { key: "ready", label: "Ready for delivery" },
  { key: "delivered", label: "Delivered" },
] as const;

export type CustomerStageKey = (typeof CUSTOMER_STAGES)[number]["key"];

/**
 * Which customer stage each internal status belongs to.
 *
 * Anything not listed falls back to the nearest earlier stage, so a new
 * internal status never leaves the customer without a progress view.
 */
const STATUS_TO_STAGE: Record<OrderStatus, CustomerStageKey> = {
  NEW_ORDER: "received",
  ORDER_VALIDATED: "received",
  AWAITING_CUSTOMER_PAYMENT: "awaiting_payment",
  TRANSFER_REPORTED: "awaiting_payment",
  PAYMENT_UNDER_VERIFICATION: "awaiting_payment",
  PAYMENT_VERIFIED: "payment_confirmed",
  AWAITING_ADMIN_APPROVAL: "payment_confirmed",
  PAYMENT_APPROVED: "payment_confirmed",
  SUPPLIER_CHECKING: "preparing",
  PRODUCT_AVAILABLE: "preparing",
  PURCHASE_PREPARATION: "preparing",
  AWAITING_PURCHASE_APPROVAL: "preparing",
  PURCHASE_APPROVED: "preparing",
  PURCHASE_COMPLETED: "preparing",
  QUALITY_CHECK: "quality_checked",
  QUALITY_APPROVED: "quality_checked",
  DELIVERY_AUTHORIZED: "ready",
  DELIVERY_IN_PROGRESS: "ready",
  DELIVERED: "delivered",
  COMPLETED: "delivered",

  // Failure states. The customer sees a plain, honest message without the
  // internal reason.
  PAYMENT_FAILED: "awaiting_payment",
  PAYMENT_MISMATCH: "awaiting_payment",
  PRODUCT_UNAVAILABLE: "preparing",
  PRICE_CHANGED: "preparing",
  PURCHASE_FAILED: "preparing",
  CODE_INVALID: "quality_checked",
  DELIVERY_FAILED: "ready",
  CANCELLED: "received",
  REFUND_PENDING: "delivered",
  REFUNDED: "delivered",
};

/** The customer-visible stage for an internal status. */
export function customerStageFor(status: string): CustomerStageKey {
  if (status in STATUS_TO_STAGE) {
    return STATUS_TO_STAGE[status as OrderStatus];
  }

  // Fall back to the nearest earlier stage on the happy path.
  const index = HAPPY_PATH.indexOf(status as OrderStatus);
  if (index > 0) {
    return STATUS_TO_STAGE[HAPPY_PATH[index - 1]];
  }
  return "received";
}

/** The stage label for an internal status. */
export function customerStageLabel(status: string): string {
  const key = customerStageFor(status);
  return CUSTOMER_STAGES.find((stage) => stage.key === key)?.label ?? "In progress";
}

/** Whether the order has reached a stage the customer should be told about. */
export function isCustomerVisibleStatus(status: string): boolean {
  return status in STATUS_TO_STAGE;
}
