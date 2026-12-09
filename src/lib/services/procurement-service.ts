/**
 * Procurement.
 *
 * The workflow Salem owns:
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

import {
  addMoney,
  compareMoney,
  marginPercent,
  moneyIsZero,
  moneyString,
  mulMoney,
  percentString,
  subMoney,
  sumMoney,
} from "@/lib/money";
import type { MoneyLike } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { transitionOrder } from "@/lib/services/order-service";
import { OrderLockError, withOrderWriteLock } from "@/lib/services/order-write-lock";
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
  unitCost: string;
  totalCost: string;
  revenueAmount: string;
  expectedProfit: string;
  marginPercent: string;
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
  unitCost: MoneyLike;
  revenueAmount: MoneyLike;
  currency: string;
}): PurchaseSummary {
  const totalCost = mulMoney(input.unitCost, input.quantity);
  const revenueAmount = moneyString(input.revenueAmount);
  const expectedProfit = subMoney(revenueAmount, totalCost);

  return {
    quantity: input.quantity,
    unitCost: moneyString(input.unitCost),
    totalCost,
    revenueAmount,
    expectedProfit,
    marginPercent: marginPercent(expectedProfit, revenueAmount),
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
  if (input.quantity < 1) {
    throw new ProcurementError("The quantity must be at least one.");
  }

  if (!Number.isFinite(input.unitCost) || input.unitCost < 0) {
    throw new ProcurementError("A valid supplier cost is required.");
  }

  try {
    const created = await withOrderWriteLock(input.orderId, async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: input.orderId },
        include: { approvals: true, items: true },
      });

      if (!order) {
        throw new ProcurementError("That order does not exist.");
      }

      // The payment must have been approved before a purchase is prepared.
      // The check is repeated on the locked row so a revoked approval cannot
      // race a request into the database.
      if (!hasApproval(order.approvals, "payment_approval")) {
        throw new ProcurementError(
          "The payment for this order has not been approved, so a purchase cannot be prepared.",
        );
      }

      const revenueAmount = sumMoney(
        order.items
          .filter((item) => item.productId === input.productId)
          .map((item) => mulMoney(item.unitPrice, item.quantity)),
      );
      const currency = input.currency ?? order.currency;
      const unitCost = moneyString(input.unitCost);
      const summary = calculatePurchaseSummary({
        quantity: input.quantity,
        unitCost,
        revenueAmount: moneyIsZero(revenueAmount) ? order.totalAmount : revenueAmount,
        currency,
      });
      const evidence = JSON.stringify({
        externalProductId: input.externalProductId,
        supplierReference: input.supplierReference ?? null,
        ...(input.evidence ?? {}),
      });

      const purchase = await tx.purchase.create({
        data: {
          orderId: order.id,
          supplierId: input.supplierId,
          productId: input.productId,
          quantity: input.quantity,
          unitCost,
          unitPrice: unitCost,
          amount: summary.totalCost,
          currency,
          expectedProfit: summary.expectedProfit,
          status: "prepared",
          evidence,
        },
      });

      const request = await tx.purchaseRequest.create({
        data: {
          orderId: order.id,
          purchaseId: purchase.id,
          supplierId: input.supplierId,
          productId: input.productId,
          quantity: input.quantity,
          unitCost,
          currency,
          totalCost: summary.totalCost,
          revenueAmount: summary.revenueAmount,
          expectedProfit: summary.expectedProfit,
          marginPercent: summary.marginPercent,
          status: "pending",
          rationale: input.rationale ?? null,
          evidence,
          requestedById: input.requestedById ?? null,
        },
      });

      await writeAuditLog(
        {
          entityType: "PurchaseRequest",
          entityId: request.id,
          orderId: order.id,
          action: "purchase.requested",
          actorId: input.requestedById ?? null,
          detail: {
            supplierId: input.supplierId,
            productId: input.productId,
            quantity: input.quantity,
            unitCost,
            totalCost: summary.totalCost,
            expectedProfit: summary.expectedProfit,
            marginPercent: summary.marginPercent,
            currency,
          },
        },
        tx,
      );

      // The missing supplier-research stages are walked inside this same
      // transaction. A later transition failure removes the request as well.
      // A second request for another product stays legal: nothing here adds a
      // uniqueness rule.
      const route = ROUTE_TO_PURCHASE_APPROVAL[order.status];
      if (route) {
        for (const status of route) {
          await transitionOrder(order.id, status as never, {
            actorId: input.requestedById ?? null,
            tx,
          });
        }
      }

      return { requestId: request.id, purchaseId: purchase.id, summary };
    });

    logger.info("Purchase request raised", {
      orderId: input.orderId,
      totalCost: created.summary.totalCost,
      expectedProfit: created.summary.expectedProfit,
    });

    return created;
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new ProcurementError("That order does not exist.");
    }
    throw error;
  }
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
  request: { id: string; status: string; totalCost: string; expectedProfit: string } | null;
}> {
  const located = await prisma.purchaseRequest.findUnique({
    where: { id: input.purchaseRequestId },
    select: { orderId: true },
  });

  if (!located) {
    throw new ProcurementError("That purchase request does not exist.");
  }

  let paused: { purchaseRequestId: string; previousUnitCost: string; newUnitCost: string } | null = null;

  try {
    const result = await withOrderWriteLock(located.orderId, async (tx) => {
      const request = await tx.purchaseRequest.findUnique({
        where: { id: input.purchaseRequestId },
        include: { purchase: true, order: true },
      });

      if (!request) {
        throw new ProcurementError("That purchase request does not exist.");
      }

      // The price decision uses the locked row. A recheck that already
      // applied this cost, or a movement below the existing threshold, does
      // not pause the purchase again.
      const comparison = comparePrice(
        request.unitCost,
        input.currentUnitCost,
        request.revenueAmount,
      );
      const unchanged = {
        id: request.id,
        status: request.status,
        totalCost: moneyString(request.totalCost),
        expectedProfit: moneyString(request.expectedProfit),
      };

      if (!comparison.changed) {
        return { priceChanged: false, requiresReview: false, request: unchanged };
      }

      const externalProductId = String(
        (JSON.parse(request.evidence || "{}") as { externalProductId?: string }).externalProductId ??
          request.productId ??
          "unknown",
      );

      await recordPriceChange(
        {
          supplierId: request.supplierId,
          externalProductId,
          productId: request.productId,
          orderId: request.orderId,
          previousPrice: request.unitCost,
          newPrice: input.currentUnitCost,
          revenueAmount: request.revenueAmount,
          currency: request.currency,
          actorId: input.actorId ?? null,
        },
        tx,
      );

      if (!comparison.requiresReview) {
        return { priceChanged: true, requiresReview: false, request: unchanged };
      }

      const unitCost = moneyString(input.currentUnitCost);
      const totalCost = mulMoney(unitCost, request.quantity);

      await tx.purchaseRequest.update({
        where: { id: request.id },
        data: {
          status: "paused",
          unitCost,
          totalCost,
          expectedProfit: comparison.currentMargin,
          marginPercent: marginPercent(comparison.currentMargin, request.revenueAmount),
        },
      });

      await tx.purchase.update({
        where: { id: request.purchaseId },
        data: {
          status: "paused",
          unitCost,
          unitPrice: unitCost,
          amount: totalCost,
          expectedProfit: comparison.currentMargin,
        },
      });

      await writeAuditLog(
        {
          entityType: "PurchaseRequest",
          entityId: request.id,
          orderId: request.orderId,
          action: "purchase.paused_price_changed",
          actorId: input.actorId ?? null,
          detail: {
            previousUnitCost: moneyString(request.unitCost),
            newUnitCost: unitCost,
            changePercent: comparison.changePercent,
            previousProfit: comparison.previousMargin,
            newProfit: comparison.currentMargin,
            marginDelta: comparison.marginDelta,
          },
        },
        tx,
      );

      paused = {
        purchaseRequestId: request.id,
        previousUnitCost: moneyString(request.unitCost),
        newUnitCost: unitCost,
      };

      return {
        priceChanged: true,
        requiresReview: true,
        request: {
          id: request.id,
          status: "paused",
          totalCost,
          expectedProfit: comparison.currentMargin,
        },
      };
    });

    if (paused) {
      logger.warn("Purchase paused because the supplier price changed", paused);
    }

    return result;
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new ProcurementError("That purchase request does not exist.");
    }
    throw error;
  }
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
  const located = await prisma.purchaseRequest.findUnique({
    where: { id: input.purchaseRequestId },
    select: { orderId: true },
  });

  if (!located) {
    throw new ProcurementError("That purchase request does not exist.");
  }

  if (!input.externalReference.trim()) {
    throw new ProcurementError(
      "The supplier's order reference is required. It must not be invented.",
    );
  }

  const externalReference = input.externalReference.trim();

  await withOrderWriteLock(located.orderId, async (tx) => {
    const request = await tx.purchaseRequest.findUnique({
      where: { id: input.purchaseRequestId },
      include: { purchase: true, order: { include: { approvals: true } } },
    });

    if (!request) {
      throw new ProcurementError("That purchase request does not exist.");
    }

    if (
      request.status === "executed" &&
      request.purchase.externalReference === externalReference
    ) {
      return;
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
    if (reasons.length > 0) {
      throw new ProcurementError(
        `This purchase cannot be recorded as executed: ${reasons.join(" ")}`,
      );
    }

    const executedAt = new Date();
    const priorEvidence = JSON.parse(request.purchase.evidence || "{}") as Record<string, unknown>;

    await tx.purchase.update({
      where: { id: request.purchaseId },
      data: {
        status: "executed",
        externalReference,
        executedAt,
        authorizedAt: executedAt,
        authorizedById: input.actorId ?? null,
        evidence: JSON.stringify({
          ...priorEvidence,
          ...(input.evidence ?? {}),
        }),
      },
    });

    await tx.purchaseRequest.update({
      where: { id: request.id },
      data: { status: "executed" },
    });

    if (request.order.status === "PURCHASE_APPROVED") {
      await transitionOrder(request.orderId, "PURCHASE_COMPLETED", {
        actorId: input.actorId ?? null,
        detail: { externalReference },
        tx,
      });
    }

    await writeAuditLog(
      {
        entityType: "Purchase",
        entityId: request.purchaseId,
        orderId: request.orderId,
        action: "purchase.executed",
        actorId: input.actorId ?? null,
        detail: { externalReference },
      },
      tx,
    );
  });

  logger.info("Purchase execution recorded", {
    purchaseRequestId: input.purchaseRequestId,
    externalReference,
  });
}

/**
 * The purchase requests awaiting an administrator decision.
 */
export async function listPurchaseRequests(status?: PurchaseRequestStatus) {
  const requests = await prisma.purchaseRequest.findMany({
    include: {
      supplier: { select: { name: true } },
      order: { select: { id: true, reference: true, status: true } },
      requester: { select: { name: true, role: true } },
      decider: { select: { name: true, role: true } },
    },
    where: status ? { status } : undefined,
    orderBy: { createdAt: "asc" },
  });

  return requests.map((request) => ({
    ...request,
    unitCost: moneyString(request.unitCost),
    totalCost: moneyString(request.totalCost),
    revenueAmount: moneyString(request.revenueAmount),
    expectedProfit: moneyString(request.expectedProfit),
    marginPercent: request.marginPercent == null ? null : percentString(request.marginPercent),
  }));
}
