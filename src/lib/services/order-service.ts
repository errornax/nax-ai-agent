/**
 * Order service layer.
 *
 * All order workflow mutations funnel through this module so that:
 *   - the state machine is always enforced,
 *   - every mutation writes an audit record,
 *   - administrator gates are honoured,
 *   - duplicate orders are prevented.
 *
 * No function in this module performs a real purchase, sends a real email, or
 * invents an activation code.
 */

import { compareMoney, moneyString, mulMoney, sumMoney, type MoneyLike } from "@/lib/money";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { OrderLockError, withOrderWriteLock, type OrderTx } from "@/lib/services/order-write-lock";
import { logger } from "@/lib/logger";
import {
  assertTransition,
  INITIAL_STATUS,
  isOrderStatus,
  type OrderStatus,
} from "@/lib/workflow/order-state-machine";
import {
  assertPaymentVerifiable,
  type PaymentProvider,
} from "@/lib/workflow/payment-verification";
import {
  decideApproval,
  hasApproval,
  targetStatusFor,
  type ApprovalStage,
} from "@/lib/workflow/approvals";
import { isPlanSku } from "@/lib/workflow/subscription-sale";

export class OrderServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "OrderServiceError";
  }
}

/** Generate a deterministic, human-readable order reference. */
export async function generateOrderReference(): Promise<string> {
  const year = new Date().getFullYear();
  const count = await prisma.order.count();
  return `NX-${year}-${String(count + 1).padStart(6, "0")}`;
}

export interface CreateOrderInput {
  customer: {
    name: string;
    email: string;
    phone?: string | null;
    locale?: string;
  };
  items: Array<{
    productId: string;
    name: string;
    unitPrice: MoneyLike;
    quantity?: number;
  }>;
  currency?: string;
  /** The payment method the customer will use. */
  paymentProvider?: PaymentProvider;
  notes?: string | null;
  internalNotes?: string | null;
  /**
   * When set, an identical order for the same customer is rejected.
   * Used to prevent a double-submitted checkout becoming two orders.
   */
  idempotencyKey?: string | null;
}

/**
 * Create an order.
 *
 * Duplicate prevention: if an idempotency key is supplied, or an identical
 * order for the same customer with the same items and amount already exists
 * and was created within the deduplication window, the existing order is
 * returned instead of creating a second one.
 */
export async function createOrder(
  input: CreateOrderInput,
): Promise<{ id: string; reference: string; duplicate: boolean }> {
  const currency = input.currency ?? "SAR";
  const total = sumMoney(input.items.map((item) => mulMoney(item.unitPrice, item.quantity ?? 1)));
  const email = input.customer.email.toLowerCase();

  // --- Duplicate detection ---------------------------------------------
  if (input.idempotencyKey) {
    const existing = await prisma.order.findFirst({
      where: {
        customer: { email },
        notes: { contains: `idem:${input.idempotencyKey}` },
      },
    });
    if (existing) {
      logger.info("Duplicate order suppressed by idempotency key", {
        orderId: existing.id,
        reference: existing.reference,
      });
      return { id: existing.id, reference: existing.reference, duplicate: true };
    }
  }

  // An identical order (same customer, same amount, same items, same day) is
  // almost always a double submission.
  const dayAgo = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const recent = await prisma.order.findFirst({
    where: {
      customer: { email },
      totalAmount: total,
      createdAt: { gte: dayAgo },
    },
    include: { items: true },
  });

  if (recent) {
    const sameItems =
      recent.items.length === input.items.length &&
      input.items.every((item) => {
        const match = recent.items.find((existing) => existing.productId === item.productId);
        return match && match.quantity === (item.quantity ?? 1);
      });

    if (sameItems) {
      logger.info("Duplicate order suppressed by content match", {
        orderId: recent.id,
        reference: recent.reference,
      });
      return { id: recent.id, reference: recent.reference, duplicate: true };
    }
  }

  const customer = await prisma.customer.upsert({
    where: { email },
    update: {
      name: input.customer.name,
      phone: input.customer.phone ?? undefined,
    },
    create: {
      name: input.customer.name,
      email,
      phone: input.customer.phone ?? null,
      locale: input.customer.locale ?? "ar",
      status: "active",
    },
  });

  const reference = await generateOrderReference();

  const order = await prisma.order.create({
    data: {
      reference,
      customerId: customer.id,
      status: INITIAL_STATUS,
      currency,
      totalAmount: total,
      expectedAmount: total,
      notes: input.idempotencyKey ? `idem:${input.idempotencyKey}` : (input.notes ?? null),
      internalNotes: input.internalNotes ?? null,
      items: {
        create: input.items.map((item) => ({
          productId: item.productId,
          name: item.name,
          unitPrice: moneyString(item.unitPrice),
          quantity: item.quantity ?? 1,
        })),
      },
      // The order is created with an UNPAID payment, so that a transfer
      // report has a payment record to attach to. It is never marked paid
      // here — verification is a separate, audited step.
      payments: {
        create: {
          provider: input.paymentProvider ?? "al_rajhi",
          amount: total,
          currency,
          status: "UNPAID",
        },
      },
    },
  });

  await writeAuditLog({
    entityType: "Order",
    entityId: order.id,
    orderId: order.id,
    action: "order.created",
    detail: {
      reference,
      status: INITIAL_STATUS,
      totalAmount: total,
      currency,
      itemCount: input.items.length,
      customerEmail: customer.email,
    },
  });

  return { id: order.id, reference, duplicate: false };
}

/**
 * Move an order to a new status, enforcing the state machine.
 *
 * The status change and its audit record commit together. Pass `tx` when the
 * caller already holds the order lock. Otherwise this function takes that lock
 * and re-reads the order before the transition.
 */
export async function transitionOrder(
  orderId: string,
  to: OrderStatus,
  options: { actorId?: string | null; detail?: Record<string, unknown>; tx?: OrderTx } = {},
): Promise<OrderStatus> {
  if (options.tx) {
    return applyOrderTransition(options.tx, orderId, to, options);
  }

  try {
    return await withOrderWriteLock(orderId, (tx) => applyOrderTransition(tx, orderId, to, options));
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new OrderServiceError(`Order ${orderId} does not exist.`);
    }
    throw error;
  }
}

async function applyOrderTransition(
  tx: OrderTx,
  orderId: string,
  to: OrderStatus,
  options: { actorId?: string | null; detail?: Record<string, unknown> },
): Promise<OrderStatus> {
  const order = await tx.order.findUnique({ where: { id: orderId } });
  if (!order) throw new OrderServiceError(`Order ${orderId} does not exist.`);

  const from = order.status as OrderStatus;

  if (!isOrderStatus(from)) {
    throw new OrderServiceError(`Order ${orderId} has an unknown status "${from}".`);
  }

  if (from === to) return from;

  const next = assertTransition(from, to);

  if (from === "PAYMENT_APPROVED" && next === "DELIVERY_AUTHORIZED") {
    const items = await tx.orderItem.findMany({
      where: { orderId },
      include: { product: { select: { sku: true } } },
    });
    if (!items.some((item) => isPlanSku(item.product.sku))) {
      throw new OrderServiceError(
        "Only a subscription plan can move from payment approval to delivery.",
      );
    }
  }

  await tx.order.update({ where: { id: orderId }, data: { status: next } });

  await writeAuditLog(
    {
      entityType: "Order",
      entityId: orderId,
      orderId,
      action: "order.status_changed",
      actorId: options.actorId ?? null,
      detail: { from, to: next, ...(options.detail ?? {}) },
    },
    tx,
  );

  return next;
}

/**
 * Record a payment attempt against an order.
 */
export async function initiatePayment(
  orderId: string,
  input: {
    provider: PaymentProvider;
    amount: number;
    actorId?: string | null;
    gatewayReference?: string | null;
  },
): Promise<{ paymentId: string }> {
  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new OrderServiceError(`Order ${orderId} does not exist.`);

  // A new payment starts in UNPAID, which is one of the declared payment
  // statuses. An unrecognised status here would leave the payment unable to
  // accept a transfer report later.
  const payment = await prisma.payment.create({
    data: {
      orderId,
      provider: input.provider,
      amount: input.amount,
      currency: order.currency,
      status: "UNPAID",
      gatewayReference: input.gatewayReference ?? null,
    },
  });

  await writeAuditLog({
    entityType: "Payment",
    entityId: payment.id,
    orderId,
    action: "payment.initiated",
    actorId: input.actorId ?? null,
    detail: { provider: input.provider, amount: input.amount, currency: order.currency },
  });

  return { paymentId: payment.id };
}

/**
 * Mark a payment as verified.
 *
 * Refuses to verify unless there is a real gateway reference and an accepted
 * verification method — a screenshot is never proof of payment.
 */
export async function verifyPayment(
  orderId: string,
  paymentId: string,
  input: {
    gatewayReference: string;
    verificationMethod: string;
    actorId?: string | null;
  },
): Promise<void> {
  await withOrderWriteLock(orderId, async (tx) => {
    const payment = await tx.payment.findUnique({ where: { id: paymentId } });
    if (!payment || payment.orderId !== orderId) {
      throw new OrderServiceError(`Payment ${paymentId} does not belong to order ${orderId}.`);
    }

    if (payment.status === "verified" && payment.gatewayReference === input.gatewayReference) {
      return;
    }

    const method = assertPaymentVerifiable({
      status: "verified",
      provider: payment.provider,
      amount: payment.amount,
      currency: payment.currency,
      gatewayReference: input.gatewayReference,
      verificationMethod: input.verificationMethod,
      expectedAmount: payment.amount,
    });

    await tx.payment.update({
      where: { id: paymentId },
      data: {
        status: "verified",
        gatewayReference: input.gatewayReference,
        verificationMethod: method,
        verifiedAt: new Date(),
      },
    });

    await writeAuditLog(
      {
        entityType: "Payment",
        entityId: paymentId,
        orderId,
        action: "payment.verified",
        actorId: input.actorId ?? null,
        detail: { gatewayReference: input.gatewayReference, verificationMethod: method },
      },
      tx,
    );
  });
}

/**
 * Grant or reject an administrator gate.
 * Only an approval moves the order forward.
 */
export async function decideApprovalGate(
  orderId: string,
  stage: ApprovalStage,
  decision: "approved" | "rejected",
  actorId: string,
  note?: string,
  tx?: OrderTx,
): Promise<void> {
  if (tx) {
    await writeGateDecision(tx, orderId, stage, decision, actorId, note);
    return;
  }

  await withOrderWriteLock(orderId, (db) => writeGateDecision(db, orderId, stage, decision, actorId, note));
}

async function writeGateDecision(
  tx: OrderTx,
  orderId: string,
  stage: ApprovalStage,
  decision: "approved" | "rejected",
  actorId: string,
  note?: string,
): Promise<void> {
  const decision_ = decideApproval(stage, decision, actorId, note);

  const existing = await tx.approval.findFirst({
    where: { orderId, stage },
    orderBy: { createdAt: "desc" },
  });

  if (existing) {
    await tx.approval.update({
      where: { id: existing.id },
      data: {
        status: decision_.status,
        actorId: decision_.actorId,
        decisionNote: decision_.note,
        decidedAt: new Date(),
      },
    });
  } else {
    await tx.approval.create({
      data: {
        orderId,
        stage: decision_.stage,
        status: decision_.status,
        actorId: decision_.actorId,
        decisionNote: decision_.note,
        decidedAt: new Date(),
      },
    });
  }

  await writeAuditLog(
    {
      entityType: "Approval",
      entityId: existing?.id ?? `${orderId}:${stage}`,
      orderId,
      action: `approval.${decision_.status}`,
      actorId: decision_.actorId,
      detail: { stage: decision_.stage, note: decision_.note },
    },
    tx,
  );
}

/**
 * Apply an administrator gate to the order: record the approval and, when
 * granted, move the order to the status the gate unlocks.
 */
export async function applyApprovalGate(
  orderId: string,
  stage: ApprovalStage,
  actorId: string,
  note?: string,
): Promise<OrderStatus> {
  try {
    return await withOrderWriteLock(orderId, async (tx) => {
      const current = await tx.order.findUnique({
        where: { id: orderId },
        include: { approvals: true },
      });
      if (!current) throw new OrderServiceError(`Order ${orderId} does not exist.`);

      if (hasApproval(current.approvals, stage)) {
        throw new OrderServiceError(`The "${stage}" gate has already been approved for this order.`);
      }

      await decideApprovalGate(orderId, stage, "approved", actorId, note, tx);

      return transitionOrder(orderId, targetStatusFor(stage), {
        actorId,
        detail: { stage },
        tx,
      });
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new OrderServiceError(`Order ${orderId} does not exist.`);
    }
    throw error;
  }
}

/**
 * Whether an order is allowed to be delivered to the customer.
 *
 * Requires all three of: a recorded delivery authorisation, a confirmed
 * purchase, an approved payment and a passed quality inspection.
 */
export async function canDeliver(orderId: string): Promise<boolean> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { approvals: true },
  });
  if (!order) return false;

  if (!hasApproval(order.approvals, "delivery_authorization")) return false;
  if (order.status !== "DELIVERY_AUTHORIZED") return false;

  const codes = await prisma.activationCode.count({ where: { orderId } });
  const inspection = await prisma.qualityInspection.findFirst({
    where: { orderId },
    orderBy: { createdAt: "desc" },
  });

  return codes > 0 && inspection?.status === "passed";
}

/**
 * Validate an order and ask the customer for payment.
 *
 * This is the customer operations step. It confirms the order has a
 * customer, at least one item and a positive total, and then moves the
 * order on to await payment.
 */
export async function validateOrder(
  orderId: string,
  actorId?: string | null,
): Promise<void> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { items: true, customer: true },
  });

  if (!order) {
    throw new OrderServiceError("That order does not exist.");
  }

  if (order.items.length === 0) {
    throw new OrderServiceError("An order must have at least one item.");
  }

  if (compareMoney(order.totalAmount, 0) <= 0) {
    throw new OrderServiceError("An order must have a positive total.");
  }

  if (!order.customer.email) {
    throw new OrderServiceError("The customer must have an email address.");
  }

  await transitionOrder(orderId, "ORDER_VALIDATED", { actorId: actorId ?? null });
  await transitionOrder(orderId, "AWAITING_CUSTOMER_PAYMENT", { actorId: actorId ?? null });
}

/**
 * Append an internal note to an order. Notes are never shown to customers.
 */
export async function addInternalNote(
  orderId: string,
  note: string,
  actorId?: string | null,
): Promise<void> {
  const trimmed = note.trim();
  if (!trimmed) throw new OrderServiceError("A note cannot be empty.");

  const order = await prisma.order.findUnique({ where: { id: orderId } });
  if (!order) throw new OrderServiceError(`Order ${orderId} does not exist.`);

  const existing = order.internalNotes ? `${order.internalNotes}\n` : "";
  const stamp = new Date().toISOString();

  await prisma.order.update({
    where: { id: orderId },
    data: { internalNotes: `${existing}[${stamp}] ${trimmed}` },
  });

  await writeAuditLog({
    entityType: "Order",
    entityId: orderId,
    orderId,
    action: "order.note_added",
    actorId: actorId ?? null,
    detail: { length: trimmed.length },
  });
}
