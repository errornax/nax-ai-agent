/**
 * Order workflow state machine.
 *
 * The complete order lifecycle, from placement to completion, with an
 * explicit transition table. Every transition is validated on the server by
 * `assertTransition`; an illegal move throws `TransitionError` rather than
 * silently succeeding.
 *
 * The happy path is:
 *
 *   NEW_ORDER
 *   -> ORDER_VALIDATED
 *   -> AWAITING_CUSTOMER_PAYMENT
 *   -> TRANSFER_REPORTED
 *   -> PAYMENT_UNDER_VERIFICATION
 *   -> PAYMENT_VERIFIED
 *   -> AWAITING_ADMIN_APPROVAL
 *   -> PAYMENT_APPROVED
 *   -> SUPPLIER_CHECKING
 *   -> PRODUCT_AVAILABLE
 *   -> PURCHASE_PREPARATION
 *   -> AWAITING_PURCHASE_APPROVAL
 *   -> PURCHASE_APPROVED
 *   -> PURCHASE_COMPLETED
 *   -> QUALITY_CHECK
 *   -> QUALITY_APPROVED
 *   -> DELIVERY_AUTHORIZED
 *   -> DELIVERY_IN_PROGRESS
 *   -> DELIVERED
 *   -> COMPLETED
 *
 * Each `AWAITING_*_APPROVAL` state is a hard administrator gate: the order
 * cannot leave it without an attributed approval.
 */

export const ORDER_STATUSES = [
  // Normal progression
  "NEW_ORDER",
  "ORDER_VALIDATED",
  "AWAITING_CUSTOMER_PAYMENT",
  "TRANSFER_REPORTED",
  "PAYMENT_UNDER_VERIFICATION",
  "PAYMENT_VERIFIED",
  "AWAITING_ADMIN_APPROVAL",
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

  // Failure and exception states
  "PAYMENT_FAILED",
  "PAYMENT_MISMATCH",
  "PRODUCT_UNAVAILABLE",
  "PRICE_CHANGED",
  "PURCHASE_FAILED",
  "CODE_INVALID",
  "DELIVERY_FAILED",
  "CANCELLED",
  "REFUND_PENDING",
  "REFUNDED",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** States the order can never leave. */
export const TERMINAL_STATUSES: readonly OrderStatus[] = ["COMPLETED", "REFUNDED", "CANCELLED"];

/** Failure and exception states. */
export const FAILURE_STATUSES: readonly OrderStatus[] = [
  "PAYMENT_FAILED",
  "PAYMENT_MISMATCH",
  "PRODUCT_UNAVAILABLE",
  "PRICE_CHANGED",
  "PURCHASE_FAILED",
  "CODE_INVALID",
  "DELIVERY_FAILED",
  "REFUND_PENDING",
  "REFUNDED",
  "CANCELLED",
];

/** The administrator gates. An order cannot pass these without an approval. */
export const ADMIN_GATES = [
  "payment_approval",
  "purchase_approval",
  "delivery_authorization",
] as const;

export type AdminGate = (typeof ADMIN_GATES)[number];

/** The status each gate unlocks. */
export const GATE_TARGET_STATUS: Record<AdminGate, OrderStatus> = {
  payment_approval: "PAYMENT_APPROVED",
  purchase_approval: "PURCHASE_APPROVED",
  delivery_authorization: "DELIVERY_AUTHORIZED",
};

/** The status each gate must be reached from. */
export const GATE_REQUIRED_FROM: Record<AdminGate, OrderStatus> = {
  payment_approval: "AWAITING_ADMIN_APPROVAL",
  purchase_approval: "AWAITING_PURCHASE_APPROVAL",
  delivery_authorization: "QUALITY_APPROVED",
};

const TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  NEW_ORDER: ["ORDER_VALIDATED", "CANCELLED"],
  ORDER_VALIDATED: ["AWAITING_CUSTOMER_PAYMENT", "CANCELLED"],
  AWAITING_CUSTOMER_PAYMENT: ["TRANSFER_REPORTED", "PAYMENT_FAILED", "CANCELLED"],
  TRANSFER_REPORTED: ["PAYMENT_UNDER_VERIFICATION", "CANCELLED"],
  PAYMENT_UNDER_VERIFICATION: [
    "PAYMENT_VERIFIED",
    "PAYMENT_MISMATCH",
    "PAYMENT_FAILED",
    "CANCELLED",
  ],
  PAYMENT_VERIFIED: ["AWAITING_ADMIN_APPROVAL", "CANCELLED"],
  // Administrator gate — approval moves the order to PAYMENT_APPROVED.
  AWAITING_ADMIN_APPROVAL: ["PAYMENT_APPROVED", "REFUND_PENDING", "CANCELLED"],
  // A subscription plan may be released by an administrator after payment
  // approval. Other orders stay on the supplier path; the order service
  // refuses this edge unless the order is one of the four plans.
  PAYMENT_APPROVED: ["SUPPLIER_CHECKING", "DELIVERY_AUTHORIZED", "CANCELLED"],
  SUPPLIER_CHECKING: [
    "PRODUCT_AVAILABLE",
    "PRODUCT_UNAVAILABLE",
    "PRICE_CHANGED",
    "CANCELLED",
  ],
  PRODUCT_AVAILABLE: ["PURCHASE_PREPARATION", "CANCELLED"],
  PURCHASE_PREPARATION: ["AWAITING_PURCHASE_APPROVAL", "CANCELLED"],
  // Administrator gate — approval moves the order to PURCHASE_APPROVED.
  AWAITING_PURCHASE_APPROVAL: [
    "PURCHASE_APPROVED",
    "PURCHASE_FAILED",
    "REFUND_PENDING",
    "CANCELLED",
  ],
  PURCHASE_APPROVED: ["PURCHASE_COMPLETED", "PURCHASE_FAILED", "CANCELLED"],
  // Money has left the company from here on: cancellation is no longer an
  // option, only a refund.
  PURCHASE_COMPLETED: ["QUALITY_CHECK", "REFUND_PENDING"],
  QUALITY_CHECK: ["QUALITY_APPROVED", "CODE_INVALID", "REFUND_PENDING"],
  QUALITY_APPROVED: ["DELIVERY_AUTHORIZED", "REFUND_PENDING"],
  // Administrator gate — authorisation moves the order to DELIVERY_AUTHORIZED.
  DELIVERY_AUTHORIZED: ["DELIVERY_IN_PROGRESS", "DELIVERY_FAILED", "REFUND_PENDING"],
  DELIVERY_IN_PROGRESS: ["DELIVERED", "DELIVERY_FAILED", "REFUND_PENDING"],
  DELIVERED: ["COMPLETED", "REFUND_PENDING"],
  COMPLETED: ["REFUND_PENDING"],

  // Failure states — each may be retried, refunded, or cancelled.
  PAYMENT_FAILED: ["AWAITING_CUSTOMER_PAYMENT", "REFUND_PENDING", "CANCELLED"],
  PAYMENT_MISMATCH: [
    "PAYMENT_UNDER_VERIFICATION",
    "AWAITING_CUSTOMER_PAYMENT",
    "REFUND_PENDING",
  ],
  PRODUCT_UNAVAILABLE: ["SUPPLIER_CHECKING", "PURCHASE_PREPARATION", "REFUND_PENDING"],
  PRICE_CHANGED: ["SUPPLIER_CHECKING", "PURCHASE_PREPARATION", "REFUND_PENDING"],
  PURCHASE_FAILED: ["AWAITING_PURCHASE_APPROVAL", "REFUND_PENDING"],
  CODE_INVALID: ["QUALITY_CHECK", "REFUND_PENDING"],
  DELIVERY_FAILED: ["DELIVERY_IN_PROGRESS", "REFUND_PENDING"],
  CANCELLED: [],
  REFUND_PENDING: ["REFUNDED"],
  REFUNDED: [],
};

/** The canonical happy path, in order. */
export const HAPPY_PATH: readonly OrderStatus[] = [
  "NEW_ORDER",
  "ORDER_VALIDATED",
  "AWAITING_CUSTOMER_PAYMENT",
  "TRANSFER_REPORTED",
  "PAYMENT_UNDER_VERIFICATION",
  "PAYMENT_VERIFIED",
  "AWAITING_ADMIN_APPROVAL",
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
];

/** The status a customer-facing order starts in. */
export const INITIAL_STATUS: OrderStatus = "NEW_ORDER";

export function isOrderStatus(value: unknown): value is OrderStatus {
  return typeof value === "string" && (ORDER_STATUSES as readonly string[]).includes(value);
}

export function isFailureStatus(value: string): boolean {
  return (FAILURE_STATUSES as readonly string[]).includes(value);
}

export function isTerminalStatus(value: string): boolean {
  return (TERMINAL_STATUSES as readonly string[]).includes(value);
}

export function allowedTransitions(from: OrderStatus): readonly OrderStatus[] {
  return TRANSITIONS[from] ?? [];
}

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return allowedTransitions(from).includes(to);
}

export class TransitionError extends Error {
  readonly from: OrderStatus;
  readonly to: OrderStatus;

  constructor(from: OrderStatus, to: OrderStatus, reason?: string) {
    super(
      reason ??
        `Illegal order transition ${from} -> ${to}. Allowed: ${allowedTransitions(from).join(", ") || "none"}`,
    );
    this.name = "TransitionError";
    this.from = from;
    this.to = to;
  }
}

/**
 * Assert that a transition is legal and return the next status.
 * Throws `TransitionError` when the transition is not permitted.
 */
export function assertTransition(from: OrderStatus, to: OrderStatus): OrderStatus {
  if (!canTransition(from, to)) {
    throw new TransitionError(from, to);
  }
  return to;
}

/** Progress index along the happy path. -1 for states off the happy path. */
export function happyPathIndex(status: OrderStatus): number {
  return HAPPY_PATH.indexOf(status);
}

/** Human-readable label for a status. */
export const STATUS_LABELS: Record<OrderStatus, string> = {
  NEW_ORDER: "New order",
  ORDER_VALIDATED: "Order validated",
  AWAITING_CUSTOMER_PAYMENT: "Awaiting customer payment",
  TRANSFER_REPORTED: "Transfer reported",
  PAYMENT_UNDER_VERIFICATION: "Payment under verification",
  PAYMENT_VERIFIED: "Payment verified",
  AWAITING_ADMIN_APPROVAL: "Awaiting administrator approval",
  PAYMENT_APPROVED: "Payment approved",
  SUPPLIER_CHECKING: "Supplier checking",
  PRODUCT_AVAILABLE: "Product available",
  PURCHASE_PREPARATION: "Purchase preparation",
  AWAITING_PURCHASE_APPROVAL: "Awaiting purchase approval",
  PURCHASE_APPROVED: "Purchase approved",
  PURCHASE_COMPLETED: "Purchase completed",
  QUALITY_CHECK: "Quality check",
  QUALITY_APPROVED: "Quality approved",
  DELIVERY_AUTHORIZED: "Delivery authorized",
  DELIVERY_IN_PROGRESS: "Delivery in progress",
  DELIVERED: "Delivered",
  COMPLETED: "Completed",
  PAYMENT_FAILED: "Payment failed",
  PAYMENT_MISMATCH: "Payment mismatch",
  PRODUCT_UNAVAILABLE: "Product unavailable",
  PRICE_CHANGED: "Price changed",
  PURCHASE_FAILED: "Purchase failed",
  CODE_INVALID: "Activation code invalid",
  DELIVERY_FAILED: "Delivery failed",
  CANCELLED: "Cancelled",
  REFUND_PENDING: "Refund pending",
  REFUNDED: "Refunded",
};

/** Which employee role is expected to drive each status. */
export const STATUS_OWNER: Record<OrderStatus, string | null> = {
  NEW_ORDER: "customer_operations",
  ORDER_VALIDATED: "customer_operations",
  AWAITING_CUSTOMER_PAYMENT: "customer_operations",
  TRANSFER_REPORTED: "customer_operations",
  PAYMENT_UNDER_VERIFICATION: "finance",
  PAYMENT_VERIFIED: "finance",
  AWAITING_ADMIN_APPROVAL: "administrator",
  PAYMENT_APPROVED: "administrator",
  SUPPLIER_CHECKING: "supplier_research",
  PRODUCT_AVAILABLE: "supplier_research",
  PURCHASE_PREPARATION: "purchasing",
  AWAITING_PURCHASE_APPROVAL: "administrator",
  PURCHASE_APPROVED: "administrator",
  PURCHASE_COMPLETED: "purchasing",
  QUALITY_CHECK: "quality_assurance",
  QUALITY_APPROVED: "quality_assurance",
  DELIVERY_AUTHORIZED: "administrator",
  DELIVERY_IN_PROGRESS: "digital_delivery",
  DELIVERED: "digital_delivery",
  COMPLETED: "finance",
  PAYMENT_FAILED: "finance",
  PAYMENT_MISMATCH: "finance",
  PRODUCT_UNAVAILABLE: "supplier_research",
  PRICE_CHANGED: "supplier_research",
  PURCHASE_FAILED: "purchasing",
  CODE_INVALID: "quality_assurance",
  DELIVERY_FAILED: "digital_delivery",
  CANCELLED: null,
  REFUND_PENDING: "finance",
  REFUNDED: "finance",
};
