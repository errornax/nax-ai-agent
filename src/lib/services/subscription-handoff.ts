/**
 * Manual subscription fulfilment.
 *
 * An administrator confirms a bank transfer, types an activation code they
 * already hold, reviews it, then releases that same code to the customer.
 * The code is never generated here, and no supplier is contacted.
 */

import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { applyApprovalGate, transitionOrder } from "@/lib/services/order-service";
import { verifyPayment } from "@/lib/services/payment-service";
import { withOrderWriteLock } from "@/lib/services/order-write-lock";
import { decideApproval } from "@/lib/workflow/approvals";
import { classifyProviderFailure, resolveEmailProvider } from "@/lib/email/provider";
import {
  canMoveHandoff,
  canRetryDeliveryEmail,
  customerSaleStage,
  isPlanSku,
  type HandoffStatus,
} from "@/lib/workflow/subscription-sale";

export class SubscriptionHandoffError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SubscriptionHandoffError";
  }
}

const HandoffSchema = z.object({
  activationCode: z.string().trim().min(1, "An activation code is required.").max(500),
  activationMethod: z.string().trim().min(2).max(500),
  instructions: z.string().trim().min(2).max(4000),
  startsAt: z.string().trim().optional(),
  endsAt: z.string().trim().optional(),
  notes: z.string().trim().max(2000).optional(),
});

const DELIVERY_KEY_PREFIX = "subscription-delivery:";

function parseDate(value: string | undefined): Date | null {
  if (!value || value.trim().length === 0) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new SubscriptionHandoffError("Enter a valid date.");
  }
  return date;
}

async function requirePlanOrder(orderId: string) {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: {
      items: { include: { product: { select: { id: true, sku: true, name: true } } } },
      payments: { orderBy: { createdAt: "desc" }, take: 1, include: { receipts: { select: { id: true } } } },
      approvals: true,
      handoff: true,
      customer: true,
      deliveries: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  if (!order) throw new SubscriptionHandoffError("That order does not exist.");
  if (!order.items.some((item) => isPlanSku(item.product.sku))) {
    throw new SubscriptionHandoffError("That order is not a subscription plan.");
  }
  return order;
}

export async function confirmSubscriptionPayment(input: {
  orderId: string;
  actorId: string;
  bankReference: string;
  reason: string;
}): Promise<void> {
  const reference = input.bankReference.trim();
  if (reference.length < 4) {
    throw new SubscriptionHandoffError("Enter the bank reference you confirmed. The receipt is not proof.");
  }
  const order = await requirePlanOrder(input.orderId);
  const payment = order.payments[0];
  if (!payment) throw new SubscriptionHandoffError("This order has no payment record.");
  if (payment.status === "ADMIN_APPROVED") return;
  if (payment.receipts.length === 0 && !payment.transferReference) {
    throw new SubscriptionHandoffError("Wait for a receipt or a transfer reference before confirming payment.");
  }
  if (payment.status === "PAYMENT_VERIFIED" || payment.status === "AWAITING_ADMIN_APPROVAL") {
    await applyApprovalGate(input.orderId, "payment_approval", input.actorId, input.reason);
    return;
  }

  await withOrderWriteLock(order.id, async (tx) => {
    let status = order.status;
    if (status === "PAYMENT_FAILED" || status === "PAYMENT_MISMATCH") {
      status = await transitionOrder(order.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: input.actorId, tx });
    }
    if (status === "AWAITING_CUSTOMER_PAYMENT") {
      await transitionOrder(order.id, "TRANSFER_REPORTED", { actorId: input.actorId, tx });
    }
  });

  await verifyPayment(payment.id, {
    gatewayReference: reference,
    verificationMethod: "manual_bank_confirmation",
    actorId: input.actorId,
    staffConfirmation: true,
  });
  await applyApprovalGate(input.orderId, "payment_approval", input.actorId, input.reason);
}

export async function rejectSubscriptionReceipt(input: {
  orderId: string;
  actorId: string;
  reason: string;
}): Promise<void> {
  const reason = input.reason.trim();
  if (reason.length < 2) throw new SubscriptionHandoffError("Write the reason for the rejection.");
  const order = await requirePlanOrder(input.orderId);
  const payment = order.payments[0];
  if (!payment) throw new SubscriptionHandoffError("This order has no payment record.");
  if (payment.status === "ADMIN_APPROVED" || order.handoff) {
    throw new SubscriptionHandoffError("A confirmed payment cannot be rejected from here.");
  }

  await withOrderWriteLock(order.id, async (tx) => {
    await tx.payment.update({
      where: { id: payment.id },
      data: { status: "REJECTED", failureReason: reason },
    });
    await writeAuditLog(
      {
        entityType: "Payment",
        entityId: payment.id,
        orderId: order.id,
        action: "payment.receipt_rejected",
        actorId: input.actorId,
        detail: { reason },
      },
      tx,
    );
    let status = order.status;
    if (status === "AWAITING_CUSTOMER_PAYMENT") {
      status = await transitionOrder(order.id, "PAYMENT_FAILED", { actorId: input.actorId, tx });
    } else if (status === "TRANSFER_REPORTED" || status === "PAYMENT_UNDER_VERIFICATION") {
      if (status === "TRANSFER_REPORTED") {
        await transitionOrder(order.id, "PAYMENT_UNDER_VERIFICATION", { actorId: input.actorId, tx });
      }
      await transitionOrder(order.id, "PAYMENT_FAILED", { actorId: input.actorId, tx, detail: { reason } });
    } else if (status !== "PAYMENT_FAILED") {
      throw new SubscriptionHandoffError("This order is not waiting for a receipt decision.");
    }
  });
}

export async function saveSubscriptionDraft(input: {
  orderId: string;
  actorId: string;
  body: unknown;
}): Promise<{ status: HandoffStatus }> {
  const parsed = HandoffSchema.safeParse(input.body);
  if (!parsed.success) {
    throw new SubscriptionHandoffError(parsed.error.issues[0]?.message ?? "Enter the activation details.");
  }
  const data = parsed.data;
  const order = await requirePlanOrder(input.orderId);
  if (order.status !== "PAYMENT_APPROVED") {
    throw new SubscriptionHandoffError("Confirm the payment before preparing the subscription.");
  }
  const current = (order.handoff?.status ?? "none") as "none" | HandoffStatus;
  if (!canMoveHandoff(current, "draft") && current !== "draft" && current !== "ready") {
    throw new SubscriptionHandoffError("The activation details can no longer be edited.");
  }
  if (current === "delivered") {
    throw new SubscriptionHandoffError("Delivered activation details stay as they were released.");
  }

  const duplicate = await prisma.subscriptionHandoff.findFirst({
    where: { activationCode: data.activationCode, orderId: { not: order.id } },
    select: { id: true },
  });
  if (duplicate) {
    throw new SubscriptionHandoffError("This activation code is already recorded on another order.");
  }
  const usedCode = await prisma.activationCode.findFirst({
    where: { code: data.activationCode, orderId: { not: order.id } },
    select: { id: true },
  });
  if (usedCode) {
    throw new SubscriptionHandoffError("This activation code is already recorded on another order.");
  }

  const saved = await prisma.subscriptionHandoff.upsert({
    where: { orderId: order.id },
    update: {
      activationCode: data.activationCode,
      activationMethod: data.activationMethod,
      instructions: data.instructions,
      startsAt: parseDate(data.startsAt),
      endsAt: parseDate(data.endsAt),
      notes: data.notes?.trim() ? data.notes.trim() : null,
      status: "draft",
      preparedById: input.actorId,
    },
    create: {
      orderId: order.id,
      planId: order.internalNotes?.match(/plan:([a-z-]+)/)?.[1] ?? order.items[0]!.product.sku,
      activationCode: data.activationCode,
      activationMethod: data.activationMethod,
      instructions: data.instructions,
      startsAt: parseDate(data.startsAt),
      endsAt: parseDate(data.endsAt),
      notes: data.notes?.trim() ? data.notes.trim() : null,
      status: "draft",
      preparedById: input.actorId,
    },
  });

  await writeAuditLog({
    entityType: "SubscriptionHandoff",
    entityId: saved.id,
    orderId: order.id,
    action: "subscription.draft_saved",
    actorId: input.actorId,
    detail: { status: "draft", hasCode: true },
  });
  return { status: "draft" };
}

export async function markSubscriptionReady(input: { orderId: string; actorId: string }): Promise<void> {
  const order = await requirePlanOrder(input.orderId);
  if (!order.handoff || !canMoveHandoff(order.handoff.status as HandoffStatus, "ready")) {
    throw new SubscriptionHandoffError("Save the activation details before marking them ready.");
  }
  if (!order.handoff.activationCode.trim()) {
    throw new SubscriptionHandoffError("An activation code is required. It must not be invented.");
  }
  await prisma.subscriptionHandoff.update({
    where: { id: order.handoff.id },
    data: { status: "ready", preparedById: input.actorId },
  });
  await writeAuditLog({
    entityType: "SubscriptionHandoff",
    entityId: order.handoff.id,
    orderId: order.id,
    action: "subscription.marked_ready",
    actorId: input.actorId,
    detail: { status: "ready" },
  });
}

async function sendDeliveryEmail(input: {
  orderId: string;
  to: string;
  customerName: string;
  reference: string;
  productName: string;
  code: string;
  method: string;
  instructions: string;
}): Promise<{ emailStatus: "sent" | "failed" | "disabled"; emailFailure: string | null }> {
  const resolved = resolveEmailProvider();
  if (!resolved.enabled) {
    return { emailStatus: "disabled", emailFailure: resolved.reason };
  }
  const subject = `اشتراكك ${input.reference} / Your subscription ${input.reference}`;
  const text = [
    `مرحباً ${input.customerName}`,
    `رقم الطلب: ${input.reference}`,
    `الباقة: ${input.productName}`,
    `طريقة التفعيل: ${input.method}`,
    `كود التفعيل: ${input.code}`,
    input.instructions,
    "",
    `Hello ${input.customerName}`,
    `Order: ${input.reference}`,
    `Plan: ${input.productName}`,
    `Activation method: ${input.method}`,
    `Activation code: ${input.code}`,
    input.instructions,
  ].join("\n");
  try {
    const result = await resolved.provider.send({
      to: input.to,
      subject,
      text,
      html: `<pre>${escapeHtml(text)}</pre>`,
      idempotencyKey: `${DELIVERY_KEY_PREFIX}${input.orderId}`,
    });
    if (!result.messageId.trim()) {
      return { emailStatus: "failed", emailFailure: "The provider did not confirm a message id." };
    }
    return { emailStatus: "sent", emailFailure: null };
  } catch (error) {
    const classified = classifyProviderFailure(error);
    logger.warn("Subscription delivery email was not sent", { orderId: input.orderId });
    return { emailStatus: "failed", emailFailure: classified.reason };
  }
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export async function deliverSubscription(input: { orderId: string; actorId: string }): Promise<{
  emailStatus: string;
}> {
  const order = await requirePlanOrder(input.orderId);
  if (order.handoff?.status === "delivered" || order.deliveries.length > 0) {
    throw new SubscriptionHandoffError("This order already has a delivery.");
  }
  if (!order.handoff || order.handoff.status !== "ready") {
    throw new SubscriptionHandoffError("Review and mark the activation details ready before delivery.");
  }
  if (order.status !== "PAYMENT_APPROVED") {
    throw new SubscriptionHandoffError("Delivery waits until the payment is approved.");
  }
  const product = order.items.find((item) => isPlanSku(item.product.sku))?.product;
  if (!product) throw new SubscriptionHandoffError("That order is not a subscription plan.");
  const code = order.handoff.activationCode.trim();
  if (!code) throw new SubscriptionHandoffError("An activation code is required. It must not be invented.");

  const elsewhere = await prisma.activationCode.findFirst({
    where: { code, orderId: { not: order.id } },
    select: { id: true },
  });
  if (elsewhere) {
    throw new SubscriptionHandoffError("This activation code is already recorded on another order.");
  }

  await withOrderWriteLock(order.id, async (tx) => {
    const existingDelivery = await tx.delivery.findFirst({
      where: { orderId: order.id, status: { in: ["prepared", "authorized", "in_progress", "delivered"] } },
    });
    if (existingDelivery) {
      throw new SubscriptionHandoffError("This order already has a delivery.");
    }
    const decision = decideApproval("delivery_authorization", "approved", input.actorId, "Subscription released by the administrator.");
    await tx.approval.create({
      data: {
        orderId: order.id,
        stage: decision.stage,
        status: decision.status,
        actorId: decision.actorId,
        decisionNote: decision.note,
        decidedAt: new Date(),
      },
    });
    await tx.activationCode.create({
      data: {
        orderId: order.id,
        productId: product.id,
        code,
        status: "retrieved",
      },
    });
    await tx.delivery.create({
      data: {
        orderId: order.id,
        status: "delivered",
        method: "account",
        authorizedById: input.actorId,
        authorizedAt: new Date(),
        deliveredAt: new Date(),
        recipient: order.customer.email,
      },
    });
    await tx.subscriptionHandoff.update({
      where: { id: order.handoff!.id },
      data: {
        status: "delivered",
        deliveredById: input.actorId,
        deliveredAt: new Date(),
        emailStatus: "pending",
      },
    });
    await transitionOrder(order.id, "DELIVERY_AUTHORIZED", {
      actorId: input.actorId,
      tx,
      detail: { subscription: true },
    });
    await transitionOrder(order.id, "DELIVERY_IN_PROGRESS", { actorId: input.actorId, tx });
    await transitionOrder(order.id, "DELIVERED", { actorId: input.actorId, tx });
    await writeAuditLog(
      {
        entityType: "SubscriptionHandoff",
        entityId: order.handoff!.id,
        orderId: order.id,
        action: "subscription.delivered",
        actorId: input.actorId,
        detail: { status: "delivered" },
      },
      tx,
    );
  });

  const email = await sendDeliveryEmail({
    orderId: order.id,
    to: order.customer.email,
    customerName: order.customer.name,
    reference: order.reference,
    productName: product.name,
    code,
    method: order.handoff.activationMethod,
    instructions: order.handoff.instructions,
  });
  await prisma.subscriptionHandoff.update({
    where: { orderId: order.id },
    data: { emailStatus: email.emailStatus, emailFailure: email.emailFailure },
  });
  await writeAuditLog({
    entityType: "SubscriptionHandoff",
    entityId: order.handoff.id,
    orderId: order.id,
    action: email.emailStatus === "sent" ? "subscription.email_sent" : "subscription.email_not_sent",
    actorId: input.actorId,
    detail: { emailStatus: email.emailStatus, reason: email.emailFailure },
  });
  return { emailStatus: email.emailStatus };
}

export async function retrySubscriptionEmail(input: { orderId: string; actorId: string }): Promise<{
  emailStatus: string;
}> {
  const order = await requirePlanOrder(input.orderId);
  if (!order.handoff || order.handoff.status !== "delivered") {
    throw new SubscriptionHandoffError("Delivery has not been recorded.");
  }
  if (!canRetryDeliveryEmail(order.handoff.emailStatus)) {
    throw new SubscriptionHandoffError("This delivery email does not need another attempt.");
  }
  const product = order.items.find((item) => isPlanSku(item.product.sku))?.product;
  if (!product) throw new SubscriptionHandoffError("That order is not a subscription plan.");
  const email = await sendDeliveryEmail({
    orderId: order.id,
    to: order.customer.email,
    customerName: order.customer.name,
    reference: order.reference,
    productName: product.name,
    code: order.handoff.activationCode,
    method: order.handoff.activationMethod,
    instructions: order.handoff.instructions,
  });
  await prisma.subscriptionHandoff.update({
    where: { id: order.handoff.id },
    data: { emailStatus: email.emailStatus, emailFailure: email.emailFailure },
  });
  await writeAuditLog({
    entityType: "SubscriptionHandoff",
    entityId: order.handoff.id,
    orderId: order.id,
    action: email.emailStatus === "sent" ? "subscription.email_sent" : "subscription.email_not_sent",
    actorId: input.actorId,
    detail: { emailStatus: email.emailStatus, reason: email.emailFailure, retry: true },
  });
  return email;
}

export function subscriptionStageOf(order: {
  status: string;
  payments: Array<{ status: string; transferReference: string | null; receipts?: Array<{ id: string }> }>;
  handoff: { status: string; emailStatus: string | null } | null;
}): ReturnType<typeof customerSaleStage> {
  const payment = order.payments[0];
  const handoffStatus =
    order.handoff?.status === "draft" || order.handoff?.status === "ready" || order.handoff?.status === "delivered"
      ? order.handoff.status
      : null;
  return customerSaleStage({
    orderStatus: order.status,
    paymentStatus: payment?.status ?? null,
    receiptCount: payment?.receipts?.length ?? 0,
    transferReference: payment?.transferReference ?? null,
    handoffStatus,
    emailStatus: order.handoff?.emailStatus ?? null,
  });
}
