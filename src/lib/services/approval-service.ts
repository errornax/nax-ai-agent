/**
 * The approval centre.
 *
 * Every decision an administrator makes about money or delivery passes
 * through here. The rules are:
 *
 *   - A decision requires an authenticated administrator.
 *   - A decision requires the relevant permission.
 *   - A decision requires an explicit confirmation.
 *   - A decision is recorded with an actor, a timestamp and a reason.
 *   - No AI employee may approve its own action.
 *
 * The delivery gate in particular is a named human decision. Payment
 * approval, a confirmed purchase, a retrieved code and a passed inspection
 * are all required as well, and none of them substitutes for that decision.
 */

import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";
import {
  assertApprovalDecidable,
  decideApproval,
  DELIVERY_RELEASE_STATUSES,
  hasApproval,
  targetStatusFor,
  type ApprovalStage,
} from "@/lib/workflow/approvals";
import {
  assertPaymentTransition,
  type PaymentStatus,
} from "@/lib/workflow/payment-verification";
import { assertTransition, isOrderStatus, type OrderStatus } from "@/lib/workflow/order-state-machine";
import { moneyString } from "@/lib/money";
import { OrderLockError, withOrderWriteLock, type OrderTx } from "@/lib/services/order-write-lock";

import { notifyAdministrator } from "./notification-service";

export class ApprovalError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ApprovalError";
  }
}

/** The permission required for each gate. */
export const GATE_PERMISSIONS: Record<ApprovalStage, string> = {
  payment_approval: "payments.approve",
  purchase_approval: "purchases.approve",
  delivery_authorization: "deliveries.authorize",
};

export type ApprovalDecision = "approve" | "reject" | "request_evidence" | "manual_review";

export interface DecisionInput {
  orderId: string;
  stage: ApprovalStage;
  decision: ApprovalDecision;
  /** The employee id of the administrator making the decision. */
  actorId: string;
  actorRole: string;
  reason: string;
}

export interface DecisionResult {
  orderId: string;
  stage: ApprovalStage;
  decision: ApprovalDecision;
  orderStatus: string;
}

/**
 * Record a decision on a gate.
 *
 * Only `approve` moves the order forward. `reject`, `request_evidence` and
 * `manual_review` all record the decision without unlocking anything.
 */
export async function recordDecision(input: DecisionInput): Promise<DecisionResult> {
  // The decision must be attributable to a real, authenticated administrator.
  assertApprovalDecidable(input.stage, input.actorId);

  if (!input.reason || input.reason.trim().length === 0) {
    throw new ApprovalError("A decision reason is required.");
  }

  // An AI employee may never approve an action. The approver must be a
  // human administrator, so an agent identity is refused outright.
  if (input.actorRole.toLowerCase().includes("agent") || input.actorRole.toUpperCase() === "AI") {
    throw new ApprovalError("An AI employee cannot approve an action.");
  }

  let committed: DecisionResult & { reference: string };
  try {
    committed = await withOrderWriteLock(input.orderId, async (tx) => {
      const order = await tx.order.findUnique({
        where: { id: input.orderId },
        include: { approvals: true },
      });

      if (!order) {
        throw new ApprovalError("That order does not exist.");
      }

      // Re-checked under the write lock, so two concurrent approvals cannot
      // both pass this test.
      if (hasApproval(order.approvals, input.stage)) {
        throw new ApprovalError(`The "${input.stage}" gate has already been approved for this order.`);
      }

      const approvalStatus =
        input.decision === "approve"
          ? "approved"
          : input.decision === "reject"
            ? "rejected"
            : "pending";

      const decisionRecord =
        approvalStatus === "pending"
          ? {
              stage: input.stage,
              status: "pending" as const,
              actorId: input.actorId,
              note: input.reason.trim(),
            }
          : decideApproval(input.stage, approvalStatus, input.actorId, input.reason);

      await tx.approval.create({
        data: {
          orderId: input.orderId,
          stage: decisionRecord.stage,
          status: decisionRecord.status,
          actorId: decisionRecord.actorId,
          decisionNote: decisionRecord.note,
          decidedAt: new Date(),
        },
      });

      await tx.auditLog.create({
        data: {
          entityType: "Approval",
          entityId: `${input.orderId}:${input.stage}`,
          orderId: input.orderId,
          action: `approval.${input.decision}`,
          actorId: input.actorId,
          detail: JSON.stringify({
            stage: input.stage,
            decision: input.decision,
            reason: input.reason,
            orderStatusBefore: order.status,
          }),
        },
      });

      if (input.decision === "approve" && input.stage === "purchase_approval") {
        await tx.purchaseRequest.updateMany({
          where: { orderId: input.orderId, status: { in: ["pending", "paused"] } },
          data: { status: "approved", decidedById: input.actorId, decidedAt: new Date() },
        });

        await tx.purchase.updateMany({
          where: { orderId: input.orderId, status: { in: ["prepared", "paused"] } },
          data: { status: "approved", authorizedById: input.actorId, authorizedAt: new Date() },
        });
      }

      let orderStatus = order.status;
      if (input.decision === "approve") {
        if (input.stage === "payment_approval") {
          await approvePaymentForOrder(tx, {
            orderId: input.orderId,
            actorId: input.actorId,
            reason: input.reason,
          });
        }

        orderStatus = await moveOrder(tx, input.orderId, order.status, targetStatusFor(input.stage), {
          actorId: input.actorId,
          detail: { stage: input.stage, reason: input.reason },
        });
      }

      return {
        orderId: input.orderId,
        stage: input.stage,
        decision: input.decision,
        orderStatus,
        reference: order.reference,
      };
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new ApprovalError("That order does not exist.");
    }
    throw error;
  }

  logger.info("Approval decision recorded", {
    orderId: input.orderId,
    stage: input.stage,
    decision: input.decision,
    actorId: input.actorId,
  });

  if (input.decision === "approve") {
    await notifyAdministrator({
      event: "admin_approval_required",
      orderId: input.orderId,
      entityId: input.stage,
      summary: `Order ${committed.reference}: the ${input.stage.replace(/_/g, " ")} gate was approved.`,
      detail: { stage: input.stage, reason: input.reason },
    });
  }

  return {
    orderId: committed.orderId,
    stage: committed.stage,
    decision: committed.decision,
    orderStatus: committed.orderStatus,
  };
}

async function moveOrder(
  tx: OrderTx,
  orderId: string,
  from: string,
  to: OrderStatus,
  options: { actorId: string; detail: Record<string, unknown> },
): Promise<OrderStatus> {
  if (!isOrderStatus(from)) {
    throw new ApprovalError(`The order status "${from}" is not recognised.`);
  }

  const next = assertTransition(from, to);
  await tx.order.update({ where: { id: orderId }, data: { status: next } });
  await tx.auditLog.create({
    data: {
      entityType: "Order",
      entityId: orderId,
      orderId,
      action: "order.status_changed",
      actorId: options.actorId,
      detail: JSON.stringify({ from, to: next, ...options.detail }),
    },
  });
  return next;
}

/**
 * Move an order's payment to `ADMIN_APPROVED`.
 *
 * Only a payment that has actually been *verified* may be approved. The
 * state machine enforces the route:
 *
 *   PAYMENT_VERIFIED → AWAITING_ADMIN_APPROVAL → ADMIN_APPROVED
 *
 * A payment that is unverified, mismatched, rejected or already refunded is
 * refused. Nothing here creates a payment: if the order has no payment
 * record, the approval fails rather than inventing one.
 *
 * The caller holds the order write lock. A failure here rolls back the
 * approval row and its audit record with the payment.
 */
async function approvePaymentForOrder(
  tx: OrderTx,
  input: {
    orderId: string;
    actorId: string;
    reason: string;
  },
): Promise<void> {
  {
    // The most recent payment for the order is the one being approved.
    const payment = await tx.payment.findFirst({
      where: { orderId: input.orderId },
      orderBy: { createdAt: "desc" },
    });

    if (!payment) {
      throw new ApprovalError(
        "This order has no payment record, so the payment cannot be approved.",
      );
    }

    // An already-approved payment is left alone rather than re-approved, so
    // a repeated approval cannot double-count the payment.
    if (payment.status === "ADMIN_APPROVED") {
      return;
    }

    // The payment must already have been verified. An unverified payment is
    // never approved into revenue.
    if (payment.status !== "PAYMENT_VERIFIED" && payment.status !== "AWAITING_ADMIN_APPROVAL") {
      throw new ApprovalError(
        `The payment is "${payment.status}" and cannot be approved. ` +
          "It must be verified before an administrator can approve it.",
      );
    }

    // The transition table decides the legal route; a payment that has not
    // been verified cannot reach ADMIN_APPROVED at all.
    const target: PaymentStatus = "ADMIN_APPROVED";

    // A verified payment must first move to AWAITING_ADMIN_APPROVAL —
    // that is the state the administrator is acting in. The two steps are
    // taken in order, each checked against the transition table.
    if (payment.status === "PAYMENT_VERIFIED") {
      const interim = assertPaymentTransition(payment.status, "AWAITING_ADMIN_APPROVAL");

      await tx.payment.update({
        where: { id: payment.id },
        data: { status: interim },
      });

      await tx.auditLog.create({
        data: {
          entityType: "Payment",
          entityId: payment.id,
          orderId: input.orderId,
          action: "payment.awaiting_admin_approval",
          actorId: input.actorId,
          detail: JSON.stringify({
            from: payment.status,
            to: interim,
            amount: moneyString(payment.amount),
            currency: payment.currency,
          }),
        },
      });
    }

    assertPaymentTransition("AWAITING_ADMIN_APPROVAL", target);

    await tx.payment.update({
      where: { id: payment.id },
      data: { status: target },
    });

    await tx.auditLog.create({
      data: {
        entityType: "Payment",
        entityId: payment.id,
        orderId: input.orderId,
        action: "payment.admin_approved",
        actorId: input.actorId,
        detail: JSON.stringify({
          from: payment.status,
          to: target,
          amount: moneyString(payment.amount),
          currency: payment.currency,
          reason: input.reason,
        }),
      },
    });
  }
}

/**
 * The conditions that must all hold before a delivery may be prepared or
 * released.
 *
 * `satisfied` is true only when every condition holds, including an
 * attributed human delivery authorisation that is still valid for the
 * order's current status. A missing authorisation can never report the
 * delivery as ready.
 */
export interface DeliveryConditions {
  paymentApproved: boolean;
  purchaseConfirmed: boolean;
  codeAvailable: boolean;
  qualityPassed: boolean;
  deliveryAuthorized: boolean;
  /** Whether every condition is satisfied. */
  satisfied: boolean;
  /** The conditions that are not yet satisfied. */
  missing: string[];
}

export async function checkDeliveryConditions(orderId: string): Promise<DeliveryConditions> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      approvals: true,
      purchase: true,
      codes: true,
      inspections: { orderBy: { createdAt: "desc" } },
    },
  });

  if (!order) {
    throw new ApprovalError("That order does not exist.");
  }

  const paymentApproved = hasApproval(order.approvals, "payment_approval");
  const purchaseConfirmed =
    order.purchase !== null &&
    ["executed", "completed", "confirmed"].includes(order.purchase.status);
  const codeAvailable = order.codes.length > 0;
  const qualityPassed = order.inspections[0]?.status === "passed";
  const deliveryAuthorized = hasApproval(order.approvals, "delivery_authorization");
  const releaseState = (DELIVERY_RELEASE_STATUSES as readonly string[]).includes(order.status);

  const missing: string[] = [];
  if (!paymentApproved) missing.push("The payment has not been approved.");
  if (!purchaseConfirmed) missing.push("The supplier purchase has not been confirmed.");
  if (!codeAvailable) missing.push("No product code has been retrieved.");
  if (!qualityPassed) missing.push("Quality control has not passed.");
  if (!deliveryAuthorized) missing.push("Delivery has not been authorised.");
  else if (!releaseState) {
    missing.push("Delivery authorisation is no longer valid for this order.");
  }

  return {
    paymentApproved,
    purchaseConfirmed,
    codeAvailable,
    qualityPassed,
    deliveryAuthorized,
    satisfied:
      paymentApproved &&
      purchaseConfirmed &&
      codeAvailable &&
      qualityPassed &&
      deliveryAuthorized &&
      releaseState,
    missing,
  };
}

/**
 * The approval requests waiting for the administrator, across all three
 * gates, ordered by how long they have been waiting.
 */
export async function listPendingApprovals() {
  const orders = await prisma.order.findMany({
    include: {
      customer: true,
      items: true,
      payments: { orderBy: { createdAt: "desc" }, take: 1 },
      approvals: true,
      purchase: { include: { supplier: true } },
      inspections: { orderBy: { createdAt: "desc" }, take: 1 },
      codes: true,
    },
    orderBy: { updatedAt: "asc" },
  });

  const pending = orders
    .filter((order) => {
      const stages: ApprovalStage[] = ["payment_approval", "purchase_approval", "delivery_authorization"];
      return stages.some(
        (stage) => !hasApproval(order.approvals, stage) && order.status === requiredStatusFor(stage),
      );
    })
    .map((order) => {
      const stage = (["payment_approval", "purchase_approval", "delivery_authorization"] as const).find(
        (candidate) =>
          !hasApproval(order.approvals, candidate) && order.status === requiredStatusFor(candidate),
      );

      return {
        order: {
          ...order,
          totalAmount: moneyString(order.totalAmount),
          expectedAmount: order.expectedAmount == null ? null : moneyString(order.expectedAmount),
          items: order.items.map((item) => ({ ...item, unitPrice: moneyString(item.unitPrice) })),
          payments: order.payments.map((payment) => ({ ...payment, amount: moneyString(payment.amount) })),
          purchase: order.purchase
            ? {
                ...order.purchase,
                amount: moneyString(order.purchase.amount),
                unitPrice: order.purchase.unitPrice == null ? null : moneyString(order.purchase.unitPrice),
                unitCost: order.purchase.unitCost == null ? null : moneyString(order.purchase.unitCost),
                expectedProfit:
                  order.purchase.expectedProfit == null ? null : moneyString(order.purchase.expectedProfit),
              }
            : null,
        },
        stage: stage ?? null,
      };
    })
    .filter((entry): entry is typeof entry & { stage: ApprovalStage } => entry.stage !== null);

  return pending;
}

/** The order status a gate must be reached from before it can be decided. */
export function requiredStatusFor(stage: ApprovalStage): string {
  switch (stage) {
    case "payment_approval":
      return "AWAITING_ADMIN_APPROVAL";
    case "purchase_approval":
      return "AWAITING_PURCHASE_APPROVAL";
    case "delivery_authorization":
      return "QUALITY_APPROVED";
    default:
      return "";
  }
}
