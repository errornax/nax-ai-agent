/**
 * Realized revenue and supplier cost.
 *
 * An unpaid, cancelled or rejected order is not realized revenue. A missing
 * supplier purchase is NOT_RECORDED. It is never stored or subtracted as zero,
 * and it never produces a profit or a margin.
 */

import {
  addMoney,
  divMoney,
  marginPercent,
  moneyIsZero,
  mulMoney,
  subMoney,
  type MoneyLike,
} from "@/lib/money";

export const COST_NOT_RECORDED = "NOT_RECORDED" as const;
export type CostRecordStatus = "RECORDED" | typeof COST_NOT_RECORDED;

const EXCLUDED_ORDER_STATUSES = new Set([
  "CANCELLED",
  "REFUNDED",
  "REFUND_PENDING",
  "PAYMENT_FAILED",
  "PAYMENT_MISMATCH",
]);

const EXCLUDED_PAYMENT_STATUSES = new Set([
  "REJECTED",
  "REFUNDED",
  "PAYMENT_MISMATCH",
  "PAYMENT_NOT_FOUND",
]);

const PENDING_PAYMENT_STATUSES = new Set([
  "UNPAID",
  "AWAITING_TRANSFER",
  "RECEIPT_UPLOADED",
  "UNDER_VERIFICATION",
  "MANUAL_REVIEW_REQUIRED",
  "AWAITING_ADMIN_APPROVAL",
  "PAYMENT_VERIFIED",
]);

/** The order has passed the administrator payment gate. */
const APPROVED_ORDER_STATUSES = new Set([
  "PAYMENT_APPROVED",
  "SUPPLIER_CHECKING",
  "PRODUCT_AVAILABLE",
  "PURCHASE_PREPARATION",
  "AWAITING_PURCHASE_APPROVAL",
  "PURCHASE_APPROVED",
  "PURCHASE_COMPLETED",
  "QUALITY_CHECK",
  "QUALITY_APPROVED",
  "DELIVERY_AUTHORIZED",
  "DELIVERY_IN_PROGRESS",
  "DELIVERED",
  "COMPLETED",
]);

const VERIFIED_PAYMENT_STATUSES = new Set([
  "PAYMENT_VERIFIED",
  "AWAITING_ADMIN_APPROVAL",
  "ADMIN_APPROVED",
]);

export type RevenueClass = "realized" | "pending" | "excluded";

export function orderRevenueClass(input: {
  orderStatus: string;
  paymentStatus: string | null;
}): RevenueClass {
  if (EXCLUDED_ORDER_STATUSES.has(input.orderStatus)) return "excluded";
  if (input.paymentStatus == null || EXCLUDED_PAYMENT_STATUSES.has(input.paymentStatus)) {
    return "excluded";
  }
  if (input.paymentStatus === "ADMIN_APPROVED") return "realized";
  // The subscription gate approves the order while the payment row can remain
  // PAYMENT_VERIFIED. That sale is realized. The same payment status on an
  // order that is still waiting for the administrator is pending.
  if (
    APPROVED_ORDER_STATUSES.has(input.orderStatus) &&
    VERIFIED_PAYMENT_STATUSES.has(input.paymentStatus)
  ) {
    return "realized";
  }
  if (PENDING_PAYMENT_STATUSES.has(input.paymentStatus)) return "pending";
  return "excluded";
}

export interface ProfitAssessment {
  realizedRevenue: string;
  pendingAmount: string;
  costStatus: CostRecordStatus;
  cost: string | null;
  profit: string | null;
  marginPercent: string | null;
}

/**
 * Profit exists only when a supplier cost was actually recorded.
 *
 * `recordedCost` null means no purchase was stored. A recorded "0.00" is a
 * real zero from a purchase row and is the only zero this function subtracts.
 */
export function assessProfit(input: {
  realizedRevenue: string;
  pendingAmount: string;
  recordedCost: string | null;
}): ProfitAssessment {
  if (input.recordedCost == null) {
    return {
      realizedRevenue: input.realizedRevenue,
      pendingAmount: input.pendingAmount,
      costStatus: COST_NOT_RECORDED,
      cost: null,
      profit: null,
      marginPercent: null,
    };
  }

  const profit = subMoney(input.realizedRevenue, input.recordedCost);
  return {
    realizedRevenue: input.realizedRevenue,
    pendingAmount: input.pendingAmount,
    costStatus: "RECORDED",
    cost: input.recordedCost,
    profit,
    marginPercent: moneyIsZero(input.realizedRevenue)
      ? "0.0000"
      : marginPercent(profit, input.realizedRevenue),
  };
}

/** Unit cost from executed purchases, applied to the realized units. */
export function recordedCostForUnits(
  purchases: ReadonlyArray<{ amount: MoneyLike; quantity: number }>,
  units: number,
): string | null {
  if (purchases.length === 0) return null;

  const quantity = purchases.reduce((sum, purchase) => sum + purchase.quantity, 0);
  const amount = purchases.reduce((sum, purchase) => addMoney(sum, purchase.amount), "0.00");
  if (quantity > 0) return mulMoney(divMoney(amount, quantity), units);
  return units > 0 ? amount : "0.00";
}
