import { isFailureStatus, type OrderStatus } from "@/lib/workflow/order-state-machine";

export const ORDER_WORKFLOW_STAGES = [
  { key: "receipt", statuses: ["NEW_ORDER", "ORDER_VALIDATED", "AWAITING_CUSTOMER_PAYMENT"] },
  {
    key: "payment",
    statuses: [
      "TRANSFER_REPORTED",
      "PAYMENT_UNDER_VERIFICATION",
      "PAYMENT_VERIFIED",
      "AWAITING_ADMIN_APPROVAL",
      "PAYMENT_APPROVED",
    ],
  },
  {
    key: "procurement",
    statuses: [
      "SUPPLIER_CHECKING",
      "PRODUCT_AVAILABLE",
      "PURCHASE_PREPARATION",
      "AWAITING_PURCHASE_APPROVAL",
      "PURCHASE_APPROVED",
      "PURCHASE_COMPLETED",
    ],
  },
  { key: "quality", statuses: ["QUALITY_CHECK", "QUALITY_APPROVED", "DELIVERY_AUTHORIZED"] },
  { key: "delivery", statuses: ["DELIVERY_IN_PROGRESS", "DELIVERED", "COMPLETED"] },
] as const satisfies readonly { key: string; statuses: readonly OrderStatus[] }[];

const EXCEPTION_STAGE: Partial<Record<OrderStatus, number>> = {
  PAYMENT_FAILED: 0,
  PAYMENT_MISMATCH: 1,
  PRODUCT_UNAVAILABLE: 2,
  PRICE_CHANGED: 2,
  PURCHASE_FAILED: 2,
  CODE_INVALID: 3,
  DELIVERY_FAILED: 4,
  REFUND_PENDING: 4,
  REFUNDED: 4,
};

export function orderWorkflowStage(status: string): number {
  const normalStage = ORDER_WORKFLOW_STAGES.findIndex((stage) =>
    (stage.statuses as readonly string[]).includes(status),
  );
  if (normalStage >= 0) return normalStage;
  if (status in EXCEPTION_STAGE) return EXCEPTION_STAGE[status as OrderStatus] ?? -1;
  return -1;
}

export type OrderBucket = "all" | "customer" | "attention" | "active" | "closed";

export function orderBucket(status: string): Exclude<OrderBucket, "all"> {
  if (["COMPLETED", "DELIVERED", "CANCELLED", "REFUNDED"].includes(status)) return "closed";
  if (
    isFailureStatus(status) ||
    new Set([
      "TRANSFER_REPORTED",
      "PAYMENT_UNDER_VERIFICATION",
      "PAYMENT_VERIFIED",
      "AWAITING_ADMIN_APPROVAL",
      "AWAITING_PURCHASE_APPROVAL",
      "QUALITY_CHECK",
      "QUALITY_APPROVED",
      "DELIVERY_AUTHORIZED",
    ]).has(status)
  ) {
    return "attention";
  }
  if (new Set(["NEW_ORDER", "ORDER_VALIDATED", "AWAITING_CUSTOMER_PAYMENT"]).has(status)) return "customer";
  return "active";
}
