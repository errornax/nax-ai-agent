/**
 * Procurement.
 *
 * The workflow Michael Carter owns:
 *
 *   1. Receive an administrator-approved customer order.
 *   2. Confirm the supplier product.
 *   3. Confirm the price.
 *   4. Calculate the total supplier cost.
 *   5. Calculate the expected profit.
 *   6. Create a purchase request.
 *   7. Submit it for administrator approval.
 *   8. Execute the purchase only through an authorized means.
 *   9. Record the supplier order reference.
 *  10. Confirm the purchase outcome.
 *  11. Retrieve the product delivery information.
 *
 * Steps 8 and 11 are the only ones that touch the supplier, and both require
 * an explicit administrator authorisation that is already on record. A
 * purchase is never executed automatically.
 */

import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { transitionOrder } from "@/lib/services/order-service";
import { hasApproval } from "@/lib/workflow/approvals";
import { comparePrice, recordPriceChange } from "@/lib/services/supplier-service";

export const PURCHASE_REQUEST_STATUSES = [
  "pending",
  "approved",
  "rejected",
  "paused",
  "executed",
  "failed",
] as const;

export type PurchaseRequestStatus = (typeof PURCHASE_REQUEST_STATUSES)[number];

export class ProcurementError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ProcurementError";
  }
}

export interface CreatePurchaseRequestInput {
  orderId: string;
  supplierId: string;
  productId: string;
  quantity: number;
  /** The supplier unit cost confirmed by the operator. */
  unitCost: number;
  currency?: string;
  /** The external product identifier on the supplier storefront. */
  externalProductId: string;
  /** The supplier's own reference for the product. */
  supplierReference?: string | null;
  rationale?: string | null;
  evidence?: Record<string, unknown>;
  requestedById?: string | null;
}

/**
 * The financial summary of a purchase request.
 */
export interface PurchaseSummary {
  quantity: number;
  unitCost: number;
  totalCost: number;
  revenueAmount: number;
  expectedProfit: number;
  marginPercent: number;
  currency: string;
}

/**
 * Calculate the cost and the expected profit.
 *
 * The revenue is the amount the customer pays. The profit is what remains
 * once the supplier has been paid. Both are stored so a later price change
 * can be measured against them.
 */
export function calculatePurchaseSummary(input: {
  quantity: number;
  unitCost: number;
  revenueAmount: number;
  currency: string;
}): PurchaseSummary {
  const totalCost = Number((input.unitCost * input.quantity).toFixed(2));
  const expectedProfit = Number((input.revenueAmount - totalCost).toFixed(2));
  const marginPercent =
    input.revenueAmount === 0 ? 0 : Number(((expectedProfit / input.revenueAmount) * 100).toFixed(2));

  return {
    quantity: input.quantity,
    unitCost: input.unitCost,
    totalCost,
    revenueAmount: input.revenueAmount,
    expectedProfit,
    marginPercent,
    currency: input.currency,
  };
}

/**
 * Raise a purchase request for an order.
 *
 * The order must already have an approved payment — procurement only runs
 * on an administrator-approved customer order.
 */
export async function createPurchaseRequest(
  input: CreatePurchaseRequestInput,
): Promise<{ requestId: string; purchaseId: string; summary: PurchaseSummary }> {
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: { approvals: true, items: true },
  });

  if (!order) {
    throw new ProcurementError("That order does not exist.");
  }

  // The payment must have been approved before a purchase is prepared.
  if (!hasApproval(order.approvals, "payment_approval")) {
    throw new ProcurementError(
      "The payment for this order has not been approved, so a purchase cannot be prepared.",
    );
  }

  if (input.quantity < 1) {
    throw new ProcurementError("The quantity must be at least one.");
  }

  if (!Number.isFinite(input.unitCost) || input.unitCost < 0) {
    throw new ProcurementError("A valid supplier cost is required.");
  }

  // The revenue is what the customer was charged for the same items.
  const revenueAmount = order.items
    .filter((item) => item.productId === input.productId)
    .reduce((sum, item) => sum + item.unitPrice * item.quantity, 0);

  const currency = input.currency ?? order.currency;

  const summary = calculatePurchaseSummary({
    quantity: input.quantity,
    unitCost: input.unitCost,
    revenueAmount: revenueAmount || order.totalAmount,
    currency,
  });

  const purchase = await prisma.purchase.create({
    data: {
      orderId: order.id,
      supplierId: input.supplierId,
      productId: input.productId,
      quantity: input.quantity,
      unitCost: input.unitCost,
      unitPrice: input.unitCost,
      amount: summary.totalCost,
      currency,
      expectedProfit: summary.expectedProfit,
      status: "prepared",
      evidence: JSON.stringify({
        externalProductId: input.externalProductId,
        supplierReference: input.supplierReference ?? null,
        ...(input.evidence ?? {}),
      }),
    },
  });

  const request = await prisma.purchaseRequest.create({
    data: {
      orderId: order.id,
      purchaseId: purchase.id,
      supplierId: input.supplierId,
      productId: input.productId,
      quantity: input.quantity,
      unitCost: input.unitCost,
      currency,
      totalCost: summary.totalCost,
      revenueAmount: summary.revenueAmount,
      expectedProfit: summary.expectedProfit,
      marginPercent: summary.marginPercent,
      status: "pending",
      rationale: input.rationale ?? null,
      evidence: JSON.stringify({
        externalProductId: input.externalProductId,
        supplierReference: input.supplierReference ?? null,
        ...(input.evidence ?? {}),
      }),
      requestedById: input.requestedById ?? null,
    },
  });

  await writeAuditLog({
    entityType: "PurchaseRequest",
    entityId: request.id,
    orderId: order.id,
    action: "purchase.requested",
    actorId: input.requestedById ?? null,
    detail: {
      supplierId: input.supplierId,
      productId: input.productId,
      quantity: input.quantity,
      unitCost: input.unitCost,
      totalCost: summary.totalCost,
      expectedProfit: summary.expectedProfit,
      marginPercent: summary.marginPercent,
      currency,
    },
  });

  logger.info("Purchase request raised", {
    orderId: order.id,
    totalCost: summary.totalCost,
    expectedProfit: summary.expectedProfit,
  });

  // The order moves into the purchase-approval gate.
  //
  // The state machine requires the supplier-research stages to be walked
  // through in order: the product is checked with the supplier, confirmed as
  // available, and only then can a purchase be prepared and submitted for
  // approval. Advancing only the stages that are actually missing keeps the
  // recorded history honest.
  const advanceTo = async (target: string) => {
    const route = ROUTE_TO_PURCHASE_APPROVAL[order.status];
    if (!route) return;

    for (const status of route) {
      await transitionOrder(order.id, status as never, {
        actorId: input.requestedById ?? null,
      });
    }
  };

  await advanceTo("AWAITING_PURCHASE_APPROVAL");

  return { requestId: request.id, purchaseId: purchase.id, summary };
}

/**
 * The order-status route into the purchase-approval gate.
 *
 * Each entry lists the statuses to walk through, in order, from the status
 * the order is currently in.
 */
const ROUTE_TO_PURCHASE_APPROVAL: Record<string, readonly string[]> = {
  PAYMENT_APPROVED: ["SUPPLIER_CHECKING", "PRODUCT_AVAILABLE", "PURCHASE_PREPARATION", "AWAITING_PURCHASE_APPROVAL"],
  SUPPLIER_CHECKING: ["PRODUCT_AVAILABLE", "PURCHASE_PREPARATION", "AWAITING_PURCHASE_APPROVAL"],
  PRODUCT_AVAILABLE: ["PURCHASE_PREPARATION", "AWAITING_PURCHASE_APPROVAL"],
  PURCHASE_PREPARATION: ["AWAITING_PURCHASE_APPROVAL"],
};

/**
 * Re-check the supplier price before executing a purchase.
 *
 * If the price has moved, the purchase is paused and referred to the
 * administrator with the new margin. It is never executed at the new price
 * without a decision.
 */
export async function recheckPriceBeforeExecution(input: {
  purchaseRequestId: string;
  currentUnitCost: number;
  actorId?: string | null;
}): Promise<{
  priceChanged: boolean;
  requiresReview: boolean;
  request: { id: string; status: string; totalCost: number; expectedProfit: number } | null;
}> {
  const request = await prisma.purchaseRequest.findUnique({
    where: { id: input.purchaseRequestId },
    include: { purchase: true, order: true },
  });

  if (!request) {
    throw new ProcurementError("That purchase request does not exist.");
  }

  const comparison = comparePrice(
    request.unitCost,
    input.currentUnitCost,
    request.revenueAmount,
  );

  if (!comparison.changed) {
    return {
      priceChanged: false,
      requiresReview: false,
      request: {
        id: request.id,
        status: request.status,
        totalCost: request.totalCost,
        expectedProfit: request.expectedProfit,
      },
    };
  }

  await recordPriceChange({
    supplierId: request.supplierId,
    externalProductId: String(
      (JSON.parse(request.evidence || "{}") as { externalProductId?: string }).externalProductId ??
        request.productId ??
        "unknown",
    ),
    productId: request.productId,
    orderId: request.orderId,
    previousPrice: request.unitCost,
    newPrice: input.currentUnitCost,
    revenueAmount: request.revenueAmount,
    currency: request.currency,
    actorId: input.actorId ?? null,
  });

  if (comparison.requiresReview) {
    // The purchase is paused. It is not cancelled, and it is not executed at
    // the new price.
    await prisma.purchaseRequest.update({
      where: { id: request.id },
      data: {
        status: "paused",
        unitCost: input.currentUnitCost,
        totalCost: Number((input.currentUnitCost * request.quantity).toFixed(2)),
        expectedProfit: comparison.currentMargin,
        marginPercent:
          request.revenueAmount === 0
            ? 0
            : Number(((comparison.currentMargin / request.revenueAmount) * 100).toFixed(2)),
      },
    });

    await prisma.purchase.update({
      where: { id: request.purchaseId },
      data: {
        status: "paused",
        unitCost: input.currentUnitCost,
        unitPrice: input.currentUnitCost,
        amount: Number((input.currentUnitCost * request.quantity).toFixed(2)),
        expectedProfit: comparison.currentMargin,
      },
    });

    await writeAuditLog({
      entityType: "PurchaseRequest",
      entityId: request.id,
      orderId: request.orderId,
      action: "purchase.paused_price_changed",
      actorId: input.actorId ?? null,
      detail: {
        previousUnitCost: request.unitCost,
        newUnitCost: input.currentUnitCost,
        changePercent: comparison.changePercent,
        previousProfit: comparison.previousMargin,
        newProfit: comparison.currentMargin,
        marginDelta: comparison.marginDelta,
      },
    });

    logger.warn("Purchase paused because the supplier price changed", {
      purchaseRequestId: request.id,
      previousUnitCost: request.unitCost,
      newUnitCost: input.currentUnitCost,
    });
  }

  return {
    priceChanged: true,
    requiresReview: comparison.requiresReview,
    request: {
      id: request.id,
      status: comparison.requiresReview ? "paused" : request.status,
      totalCost: comparison.requiresReview
        ? Number((input.currentUnitCost * request.quantity).toFixed(2))
        : request.totalCost,
      expectedProfit: comparison.requiresReview ? comparison.currentMargin : request.expectedProfit,
    },
  };
}

/**
 * Whether a purchase request may be executed.
 *
 * Every one of these must hold. There is no path that skips one.
 */
export async function canExecutePurchase(
  purchaseRequestId: string,
): Promise<{ allowed: boolean; reasons: string[] }> {
  const request = await prisma.purchaseRequest.findUnique({
    where: { id: purchaseRequestId },
    include: { order: { include: { approvals: true } } },
  });

  if (!request) {
    return { allowed: false, reasons: ["The purchase request does not exist."] };
  }

  const reasons: string[] = [];

  if (request.status !== "approved") {
    reasons.push(`The purchase request is "${request.status}", not approved.`);
  }

  if (!hasApproval(request.order.approvals, "payment_approval")) {
    reasons.push("The payment has not been approved.");
  }

  if (!hasApproval(request.order.approvals, "purchase_approval")) {
    reasons.push("The purchase has not been approved by an administrator.");
  }

  return { allowed: reasons.length === 0, reasons };
}

/**
 * Record the outcome of an executed purchase.
 *
 * The supplier's own reference is stored so the purchase can be traced back
 * to the supplier's records.
 */
export async function recordPurchaseExecution(input: {
  purchaseRequestId: string;
  externalReference: string;
  evidence?: Record<string, unknown>;
  actorId?: string | null;
}): Promise<void> {
  const request = await prisma.purchaseRequest.findUnique({
    where: { id: input.purchaseRequestId },
    include: { purchase: true, order: true },
  });

  if (!request) {
    throw new ProcurementError("That purchase request does not exist.");
  }

  const { allowed, reasons } = await canExecutePurchase(input.purchaseRequestId);
  if (!allowed) {
    throw new ProcurementError(
      `This purchase cannot be recorded as executed: ${reasons.join(" ")}`,
    );
  }

  if (!input.externalReference.trim()) {
    throw new ProcurementError(
      "The supplier's order reference is required. It must not be invented.",
    );
  }

  const executedAt = new Date();

  await prisma.purchase.update({
    where: { id: request.purchaseId },
    data: {
      status: "executed",
      externalReference: input.externalReference.trim(),
      executedAt,
      authorizedAt: executedAt,
      authorizedById: input.actorId ?? null,
      evidence: JSON.stringify({
        ...(JSON.parse(request.purchase.evidence || "{}") as Record<string, unknown>),
        ...(input.evidence ?? {}),
      }),
    },
  });

  await prisma.purchaseRequest.update({
    where: { id: request.id },
    data: { status: "executed" },
  });

  // The order advances to PURCHASE_COMPLETED, which is where quality
  // control picks the work up. Without this the order would stall at
  // PURCHASE_APPROVED with the money already spent.
  if (request.order.status === "PURCHASE_APPROVED") {
    await transitionOrder(request.orderId, "PURCHASE_COMPLETED", {
      actorId: input.actorId ?? null,
      detail: { externalReference: input.externalReference.trim() },
    });
  }

  await writeAuditLog({
    entityType: "Purchase",
    entityId: request.purchaseId,
    orderId: request.orderId,
    action: "purchase.executed",
    actorId: input.actorId ?? null,
    detail: { externalReference: input.externalReference.trim() },
  });

  logger.info("Purchase execution recorded", {
    purchaseRequestId: request.id,
    externalReference: input.externalReference,
  });
}

/**
 * The purchase requests awaiting an administrator decision.
 */
export async function listPurchaseRequests(status?: PurchaseRequestStatus) {
  return prisma.purchaseRequest.findMany({
    include: {
      supplier: { select: { name: true } },
      order: { select: { id: true, reference: true, status: true } },
      requester: { select: { name: true } },
      decider: { select: { name: true } },
    },
    where: status ? { status } : undefined,
    orderBy: { createdAt: "asc" },
  });
}
