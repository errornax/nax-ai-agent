/**
 * Quality control and digital delivery.
 *
 * Sophia Anderson inspects the retrieved product. Emma Williams delivers it.
 *
 * The delivery conditions are absolute. Every one of them must hold:
 *
 *   1. Customer payment is verified.
 *   2. Administrator approved the payment.
 *   3. Supplier purchase is confirmed.
 *   4. Product code is available.
 *   5. Quality check passed.
 *   6. Administrator authorized delivery.
 *
 * A rejected product can never be delivered, and a code is never delivered
 * twice.
 */

import { prisma } from "@/lib/prisma";
import { writeAuditLog } from "@/lib/audit";
import { logger } from "@/lib/logger";
import { transitionOrder } from "@/lib/services/order-service";
import { checkDeliveryConditions } from "@/lib/services/approval-service";
import { hasApproval } from "@/lib/workflow/approvals";
import { queueEmail } from "@/lib/services/email-service";

export const INSPECTION_STATUSES = ["pending", "passed", "rejected"] as const;
export type InspectionStatus = (typeof INSPECTION_STATUSES)[number];

export const DELIVERY_STATUSES = [
  "prepared",
  "authorized",
  "in_progress",
  "delivered",
  "failed",
] as const;
export type DeliveryStatus = (typeof DELIVERY_STATUSES)[number];

export class DeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeliveryError";
  }
}

/**
 * The checks Sophia performs.
 *
 * Each one is recorded as passed or failed, so the record of why a product
 * was accepted or rejected is complete.
 */
export const QUALITY_CHECKS = [
  { key: "correct_product", label: "The product matches the order" },
  { key: "correct_order", label: "The code belongs to the correct order" },
  { key: "code_completeness", label: "Every expected code is present" },
  { key: "duplicate_code", label: "The code has not been delivered before" },
  { key: "purchase_evidence", label: "The supplier purchase evidence is on record" },
  { key: "activation_instructions", label: "Activation instructions are available" },
  { key: "delivery_destination", label: "The delivery destination is correct" },
] as const;

export type QualityCheckKey = (typeof QUALITY_CHECKS)[number]["key"];

export interface InspectionInput {
  orderId: string;
  inspectorId: string;
  /** The outcome of each check. */
  checks: Array<{ key: QualityCheckKey; passed: boolean; note?: string }>;
  /** Required when the product is rejected. */
  rejectionReason?: string | null;
  notes?: string | null;
}

/**
 * Record a quality inspection.
 *
 * A rejection blocks delivery outright — the order moves to CODE_INVALID and
 * the codes are marked as unusable.
 */
export async function recordInspection(input: InspectionInput): Promise<{ status: InspectionStatus }> {
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: { codes: true, purchase: true, items: true },
  });
  if (!order) {
    throw new DeliveryError("That order does not exist.");
  }

  // Every check must be answered — a partial inspection is not a decision.
  const answered = new Set(input.checks.map((check) => check.key));
  const missing = QUALITY_CHECKS.filter((check) => !answered.has(check.key));

  if (missing.length > 0) {
    throw new DeliveryError(
      `These checks have not been answered: ${missing.map((check) => check.label).join(", ")}.`,
    );
  }

  const failed = input.checks.filter((check) => !check.passed);
  const status: InspectionStatus = failed.length === 0 ? "passed" : "rejected";

  if (status === "rejected" && !input.rejectionReason?.trim()) {
    throw new DeliveryError("A rejection reason is required when a product is rejected.");
  }

  await prisma.qualityInspection.create({
    data: {
      orderId: input.orderId,
      inspectorId: input.inspectorId,
      status,
      checklist: JSON.stringify(
        input.checks.map((check) => ({
          key: check.key,
          label: QUALITY_CHECKS.find((entry) => entry.key === check.key)?.label ?? check.key,
          passed: check.passed,
          note: check.note ?? null,
        })),
      ),
      notes: input.notes ?? null,
      rejectionReason: status === "rejected" ? (input.rejectionReason ?? null) : null,
      evidence: JSON.stringify({
        codeCount: order.codes.length,
        expectedItemCount: order.items.reduce((sum, item) => sum + item.quantity, 0),
        purchaseStatus: order.purchase?.status ?? null,
        purchaseReference: order.purchase?.externalReference ?? null,
      }),
      inspectedAt: new Date(),
    },
  });

  await writeAuditLog({
    entityType: "QualityInspection",
    entityId: input.orderId,
    orderId: input.orderId,
    action: status === "passed" ? "quality.passed" : "quality.rejected",
    actorId: input.inspectorId,
    detail: {
      failedChecks: failed.map((check) => check.key),
      rejectionReason: input.rejectionReason ?? null,
      codeCount: order.codes.length,
    },
  });

  logger.info("Quality inspection recorded", {
    orderId: input.orderId,
    status,
    failedChecks: failed.length,
  });

  if (status === "passed") {
    // The order advances to the delivery-authorisation gate.
    if (order.status === "QUALITY_CHECK" || order.status === "PURCHASE_COMPLETED") {
      await transitionOrder(input.orderId, "QUALITY_CHECK", { actorId: input.inspectorId });
      await transitionOrder(input.orderId, "QUALITY_APPROVED", { actorId: input.inspectorId });
    }
  } else {
    // A rejected product can never be delivered.
    if (order.status === "QUALITY_CHECK" || order.status === "PURCHASE_COMPLETED") {
      await transitionOrder(input.orderId, "QUALITY_CHECK", { actorId: input.inspectorId });
      await transitionOrder(input.orderId, "CODE_INVALID", { actorId: input.inspectorId });
    }

    // The codes are marked unusable so they cannot be delivered later.
    await prisma.activationCode.updateMany({
      where: { orderId: input.orderId, status: "retrieved" },
      data: { status: "rejected" },
    });
  }

  return { status };
}

/**
 * Record a retrieved activation code.
 *
 * The code must come from a real supplier fulfilment. It is never invented,
 * and a code that has already been used for an order is refused.
 */
export async function recordActivationCode(input: {
  orderId: string;
  productId: string;
  code: string;
  actorId?: string | null;
  source?: string;
}): Promise<{ codeId: string }> {
  const trimmed = input.code.trim();

  if (!trimmed) {
    throw new DeliveryError("An activation code is required. It must not be invented.");
  }

  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: { codes: true, purchase: true },
  });

  if (!order) {
    throw new DeliveryError("That order does not exist.");
  }

  // The purchase must be confirmed before a code can be recorded.
  if (!order.purchase) {
    throw new DeliveryError("The supplier purchase has not been recorded for this order.");
  }

  // The same code must never be attached to two different orders.
  const existingElsewhere = await prisma.activationCode.findFirst({
    where: { code: trimmed, orderId: { not: input.orderId } },
  });

  if (existingElsewhere) {
    throw new DeliveryError(
      "This code has already been recorded against another order. Duplicate codes are refused.",
    );
  }

  const duplicateInOrder = await prisma.activationCode.findFirst({
    where: { orderId: input.orderId, code: trimmed },
  });

  if (duplicateInOrder) {
    throw new DeliveryError("This code has already been recorded for this order.");
  }

  const code = await prisma.activationCode.create({
    data: {
      orderId: input.orderId,
      productId: input.productId,
      code: trimmed,
      status: "retrieved",
      retrievedAt: new Date(),
    },
  });

  await writeAuditLog({
    entityType: "ActivationCode",
    entityId: code.id,
    orderId: input.orderId,
    action: "code.retrieved",
    actorId: input.actorId ?? null,
    // The code itself is not written to the audit log — only its presence.
    detail: { productId: input.productId, source: input.source ?? null },
  });

  logger.info("Activation code recorded", { orderId: input.orderId, codeId: code.id });

  return { codeId: code.id };
}

/**
 * Build the delivery email body.
 *
 * The body carries the product name, the order number, the activation code,
 * the activation instructions and the support contact.
 */
export function buildDeliveryEmail(input: {
  customerName: string;
  orderReference: string;
  productName: string;
  codes: string[];
  activationInstructions: string | null;
  supportContact: string | null;
}): { subject: string; body: string } {
  const subject = `Your ${input.productName} — order ${input.orderReference}`;

  const lines: string[] = [];

  lines.push(`Dear ${input.customerName},`);
  lines.push("");
  lines.push(
    `Thank you for your order. Your purchase is complete and the details are below.`,
  );
  lines.push("");
  lines.push(`Order number: ${input.orderReference}`);
  lines.push(`Product: ${input.productName}`);
  lines.push("");

  if (input.codes.length === 1) {
    lines.push("Your activation code:");
    lines.push(input.codes[0]);
  } else if (input.codes.length > 1) {
    lines.push("Your activation codes:");
    for (const code of input.codes) {
      lines.push(`  ${code}`);
    }
  } else {
    lines.push("Your product details are in your account. Please contact support if you need them.");
  }

  if (input.activationInstructions) {
    lines.push("");
    lines.push("How to activate:");
    lines.push(input.activationInstructions);
  }

  lines.push("");
  lines.push("If you have any trouble, reply to this email or contact support:");
  lines.push(input.supportContact ?? "the support address on your order confirmation.");

  lines.push("");
  lines.push("Kind regards,");
  lines.push("NEXUS AI CORPORATION — Digital Delivery");

  return { subject, body: lines.join("\n") };
}

/**
 * The support contact shown on the delivery email.
 *
 * It comes from the administrator's configuration. When it is not set the
 * email simply omits the support line — no placeholder is invented.
 */
async function readSupportContact(): Promise<string | null> {
  const row = await prisma.systemSetting.findUnique({
    where: { key: "payment.support_contact" },
    select: { value: true },
  });

  const value = row?.value?.trim();
  return value && value.length > 0 ? value : null;
}

/**
 * Prepare a delivery.
 *
 * Refuses to prepare a delivery unless every condition holds.
 */
export async function prepareDelivery(input: {
  orderId: string;
  actorId?: string | null;
}): Promise<{ deliveryId: string; emailDispatchId: string }> {
  const order = await prisma.order.findUnique({
    where: { id: input.orderId },
    include: {
      approvals: true,
      customer: true,
      items: true,
      codes: true,
      purchase: true,
      storefrontItems: true,
      inspections: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });

  if (!order) {
    throw new DeliveryError("That order does not exist.");
  }

  const conditions = await checkDeliveryConditions(input.orderId);

  if (!conditions.satisfied) {
    throw new DeliveryError(
      `This order is not ready for delivery: ${conditions.missing.join(" ")}`,
    );
  }

  // A rejected inspection can never be delivered.
  const latestInspection = order.inspections[0];
  if (latestInspection?.status === "rejected") {
    throw new DeliveryError(
      "Quality control rejected this product. A rejected product cannot be delivered.",
    );
  }

  const existing = await prisma.delivery.findFirst({
    where: { orderId: input.orderId, status: { in: ["authorized", "in_progress", "delivered"] } },
  });

  if (existing) {
    throw new DeliveryError(
      "This order already has an authorised delivery. Duplicate delivery is refused.",
    );
  }

  const delivery = await prisma.delivery.create({
    data: {
      orderId: input.orderId,
      status: "prepared",
      method: "email",
      recipient: order.customer.email,
      conditionsChecked: JSON.stringify({
        paymentApproved: conditions.paymentApproved,
        purchaseConfirmed: conditions.purchaseConfirmed,
        codeAvailable: conditions.codeAvailable,
        qualityPassed: conditions.qualityPassed,
        checkedAt: new Date().toISOString(),
      }),
    },
  });

  await writeAuditLog({
    entityType: "Delivery",
    entityId: delivery.id,
    orderId: input.orderId,
    action: "delivery.prepared",
    actorId: input.actorId ?? null,
    detail: { recipient: order.customer.email },
  });

  // The delivery email is composed and queued here, so that the codes are
  // captured at the moment the delivery is authorised rather than at some
  // later point where they might have changed.
  const codes = order.codes.filter((code) => code.status === "retrieved");
  const productName = order.items[0]?.name ?? "your product";
  const instructions = order.storefrontItems[0]?.deliveryInstructions ?? null;

  const email = buildDeliveryEmail({
    customerName: order.customer.name,
    orderReference: order.reference,
    productName,
    codes: codes.map((code) => code.code),
    activationInstructions: instructions,
    supportContact: await readSupportContact(),
  });

  const dispatch = await queueEmail({
    orderId: input.orderId,
    recipient: order.customer.email,
    subject: email.subject,
    body: email.body,
    codeCount: codes.length,
    senderId: input.actorId ?? null,
  });

  // The order moves into delivery, so that the delivery outcome has a state
  // to record against.
  if (order.status === "DELIVERY_AUTHORIZED") {
    await transitionOrder(input.orderId, "DELIVERY_IN_PROGRESS", {
      actorId: input.actorId ?? null,
    });
  }

  return { deliveryId: delivery.id, emailDispatchId: dispatch.dispatchId };
}

/**
 * Record the outcome of a delivery attempt.
 *
 * The recipient, the message id, the sent time, the delivery status and any
 * failure detail are all recorded.
 */
export async function recordDeliveryOutcome(input: {
  deliveryId: string;
  status: "delivered" | "failed";
  providerMessageId?: string | null;
  failureReason?: string | null;
  actorId?: string | null;
}): Promise<void> {
  const delivery = await prisma.delivery.findUnique({
    where: { id: input.deliveryId },
    include: { order: true },
  });

  if (!delivery) {
    throw new DeliveryError("That delivery does not exist.");
  }

  const delivered = input.status === "delivered";

  await prisma.delivery.update({
    where: { id: input.deliveryId },
    data: {
      status: delivered ? "delivered" : "failed",
      deliveryStatus: input.status,
      deliveredAt: delivered ? new Date() : null,
    },
  });

  await writeAuditLog({
    entityType: "Delivery",
    entityId: input.deliveryId,
    orderId: delivery.orderId,
    action: delivered ? "delivery.completed" : "delivery.failed",
    actorId: input.actorId ?? null,
    detail: {
      status: input.status,
      providerMessageId: input.providerMessageId ?? null,
      failureReason: input.failureReason ?? null,
    },
  });

  if (delivered) {
    // The codes are consumed, so they can never be delivered again.
    await prisma.activationCode.updateMany({
      where: { orderId: delivery.orderId, status: "retrieved" },
      data: { status: "delivered" },
    });

    if (delivery.order.status === "DELIVERY_IN_PROGRESS") {
      await transitionOrder(delivery.orderId, "DELIVERED", { actorId: input.actorId ?? null });
      await transitionOrder(delivery.orderId, "COMPLETED", { actorId: input.actorId ?? null });
    }
  } else if (delivery.order.status === "DELIVERY_IN_PROGRESS") {
    await transitionOrder(delivery.orderId, "DELIVERY_FAILED", { actorId: input.actorId ?? null });
  }
}

/**
 * Whether the delivery authorisation gate is still open for an order.
 */
export async function isDeliveryAuthorized(orderId: string): Promise<boolean> {
  const order = await prisma.order.findUnique({
    where: { id: orderId },
    include: { approvals: true },
  });

  return order ? hasApproval(order.approvals, "delivery_authorization") : false;
}
