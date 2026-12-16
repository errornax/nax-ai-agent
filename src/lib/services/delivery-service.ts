/**
 * Quality control and digital delivery.
 *
 * Azzouz inspects the retrieved product. Mohammed delivers it.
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
import { hasApproval, isDeliveryAuthorizationValid } from "@/lib/workflow/approvals";
import { insertQueuedEmail } from "@/lib/services/email-service";
import { resolveEmailProvider } from "@/lib/email/provider";
import { OrderLockError, withOrderWriteLock, type OrderTx } from "@/lib/services/order-write-lock";
import { assertTransition, isOrderStatus, type OrderStatus } from "@/lib/workflow/order-state-machine";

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

/** Raised inside the prepare transaction so the delivery and the queue roll back together. */
export class DeliveryQueueError extends DeliveryError {
  constructor(message: string) {
    super(message);
    this.name = "DeliveryQueueError";
  }
}

/**
 * The checks Azzouz performs.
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
}): { subject: string; html: string; text: string } {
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
  lines.push("NAX AI AGENT COMPANY — Digital Delivery");

  const text = lines.join("\n");
  const html = text
    .split("\n")
    .map((line) => (line.trim() === "" ? "<br>" : `<p>${line}</p>`))
    .join("\n");

  return { subject, html, text };
}

const OPEN_DELIVERY_STATUSES = ["prepared", "authorized", "in_progress", "delivered"] as const;

interface LoadedDeliveryOrder {
  id: string;
  status: string;
  reference: string;
  approvals: Array<{ stage: string; status: string; actorId: string | null }>;
  customer: { name: string; email: string };
  items: Array<{ name: string }>;
  codes: Array<{ code: string; status: string }>;
  purchase: { status: string } | null;
  storefrontItems: Array<{ deliveryInstructions: string | null }>;
  inspections: Array<{ status: string }>;
}

function readiness(order: LoadedDeliveryOrder) {
  const paymentApproved = hasApproval(order.approvals, "payment_approval");
  const purchaseConfirmed =
    order.purchase !== null &&
    ["executed", "completed", "confirmed"].includes(order.purchase.status);
  const codeAvailable = order.codes.length > 0;
  const qualityPassed = order.inspections[0]?.status === "passed";
  const deliveryAuthorized = hasApproval(order.approvals, "delivery_authorization");
  const releaseState = isDeliveryAuthorizationValid(order.approvals, order.status);

  const missing: string[] = [];
  if (!paymentApproved) missing.push("The payment has not been approved.");
  if (!purchaseConfirmed) missing.push("The supplier purchase has not been confirmed.");
  if (!codeAvailable) missing.push("No product code has been retrieved.");
  if (!qualityPassed) missing.push("Quality control has not passed.");
  if (!deliveryAuthorized) missing.push("Delivery has not been authorised.");
  else if (!releaseState) missing.push("Delivery authorisation is no longer valid for this order.");

  return {
    paymentApproved,
    purchaseConfirmed,
    codeAvailable,
    qualityPassed,
    deliveryAuthorized,
    missing,
    satisfied: missing.length === 0,
  };
}

async function auditTx(
  tx: OrderTx,
  input: {
    entityType: string;
    entityId: string;
    orderId: string;
    action: string;
    actorId?: string | null;
    detail?: Record<string, unknown>;
  },
): Promise<void> {
  await tx.auditLog.create({
    data: {
      entityType: input.entityType,
      entityId: input.entityId,
      orderId: input.orderId,
      action: input.action,
      actorId: input.actorId ?? null,
      detail: JSON.stringify(input.detail ?? {}),
    },
  });
}

async function moveOrder(
  tx: OrderTx,
  orderId: string,
  from: string,
  to: OrderStatus,
  actorId?: string | null,
): Promise<void> {
  if (!isOrderStatus(from)) {
    throw new DeliveryError(`The order status "${from}" is not recognised.`);
  }
  const next = assertTransition(from, to);
  await tx.order.update({ where: { id: orderId }, data: { status: next } });
  await auditTx(tx, {
    entityType: "Order",
    entityId: orderId,
    orderId,
    action: "order.status_changed",
    actorId,
    detail: { from, to: next },
  });
}

async function supportContact(tx: OrderTx): Promise<string | null> {
  const row = await tx.systemSetting.findUnique({
    where: { key: "payment.support_contact" },
    select: { value: true },
  });
  const value = row?.value?.trim();
  return value && value.length > 0 ? value : null;
}

/**
 * Prepare a delivery.
 *
 * The existence check, the delivery row, and the queued email commit
 * together or not at all. A second caller waits on the order write lock
 * and then finds the first result. Passing `simulateQueueFailure` aborts
 * the transaction before commit so a retry can start clean.
 */
export async function prepareDelivery(input: {
  orderId: string;
  actorId?: string | null;
  /** Test seam. Aborts the transaction after the delivery insert is staged. */
  simulateQueueFailure?: boolean;
}): Promise<{ deliveryId: string; emailDispatchId: string }> {
  try {
    return await withOrderWriteLock(input.orderId, async (tx) => {
      const order = await tx.order.findUnique({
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

      const existingDelivery = await tx.delivery.findFirst({
        where: { orderId: input.orderId, status: { in: [...OPEN_DELIVERY_STATUSES] } },
        orderBy: { createdAt: "asc" },
      });
      const existingEmail = await tx.emailDispatch.findFirst({
        where: { orderId: input.orderId },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      });

      if (existingDelivery && existingEmail) {
        throw new DeliveryError(
          "This order already has a delivery. Duplicate delivery is refused.",
        );
      }

      if (!hasApproval(order.approvals, "delivery_authorization")) {
        throw new DeliveryError(
          "Delivery has not been authorised by an administrator. Nothing was prepared.",
        );
      }

      const recovering = existingDelivery !== null && existingEmail === null;
      if (!recovering && order.status !== "DELIVERY_AUTHORIZED") {
        throw new DeliveryError(
          "Delivery authorisation is no longer valid for this order. Nothing was prepared.",
        );
      }

      if (recovering && !isDeliveryAuthorizationValid(order.approvals, order.status)) {
        throw new DeliveryError(
          "Delivery authorisation is no longer valid. The delivery was not released.",
        );
      }

      const conditions = readiness(order);
      if (!conditions.satisfied || !conditions.deliveryAuthorized) {
        throw new DeliveryError(
          `This order is not ready for delivery: ${conditions.missing.join(" ")}`,
        );
      }

      if (order.inspections[0]?.status === "rejected") {
        throw new DeliveryError(
          "Quality control rejected this product. A rejected product cannot be delivered.",
        );
      }

      const codes = order.codes.filter((code) => code.status === "retrieved");
      const email = buildDeliveryEmail({
        customerName: order.customer.name,
        orderReference: order.reference,
        productName: order.items[0]?.name ?? "your product",
        codes: codes.map((code) => code.code),
        activationInstructions: order.storefrontItems[0]?.deliveryInstructions ?? null,
        supportContact: await supportContact(tx),
      });

      const delivery =
        existingDelivery ??
        (await tx.delivery.create({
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
              deliveryAuthorized: conditions.deliveryAuthorized,
              checkedAt: new Date().toISOString(),
            }),
          },
        }));

      if (!existingDelivery) {
        await auditTx(tx, {
          entityType: "Delivery",
          entityId: delivery.id,
          orderId: input.orderId,
          action: "delivery.prepared",
          actorId: input.actorId,
          detail: { recipient: order.customer.email },
        });
      } else {
        await auditTx(tx, {
          entityType: "Delivery",
          entityId: delivery.id,
          orderId: input.orderId,
          action: "delivery.queue_recovered",
          actorId: input.actorId,
          detail: { recipient: order.customer.email },
        });
      }

      if (input.simulateQueueFailure) {
        throw new DeliveryQueueError("The delivery email could not be queued.");
      }

      const dispatch = await insertQueuedEmail(tx, {
        orderId: input.orderId,
        recipient: order.customer.email,
        subject: email.subject,
        body: email.text,
        codeCount: codes.length,
        senderId: input.actorId ?? null,
      });

      if (order.status === "DELIVERY_AUTHORIZED") {
        await moveOrder(tx, input.orderId, order.status, "DELIVERY_IN_PROGRESS", input.actorId);
      }

      return { deliveryId: delivery.id, emailDispatchId: dispatch.dispatchId };
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new DeliveryError("That order does not exist.");
    }
    if (error instanceof DeliveryQueueError) {
      await writeAuditLog({
        entityType: "Order",
        entityId: input.orderId,
        orderId: input.orderId,
        action: "delivery.prepare_failed",
        actorId: input.actorId ?? null,
        detail: { reason: error.message },
      });
    }
    throw error;
  }
}

/**
 * Record the outcome of a delivery attempt.
 *
 * Authorisation is re-read under the order write lock. A second outcome, or
 * a grant that is no longer valid, does not change the delivery.
 */
export async function recordDeliveryOutcome(input: {
  deliveryId: string;
  status: "delivered" | "failed";
  providerMessageId?: string | null;
  failureReason?: string | null;
  actorId?: string | null;
}): Promise<void> {
  const located = await prisma.delivery.findUnique({
    where: { id: input.deliveryId },
    select: { orderId: true },
  });

  if (!located) {
    throw new DeliveryError("That delivery does not exist.");
  }

  try {
    await withOrderWriteLock(located.orderId, async (tx) => {
      const delivery = await tx.delivery.findUnique({
        where: { id: input.deliveryId },
        include: {
          order: {
            include: {
              approvals: true,
              purchase: true,
              codes: true,
              inspections: { orderBy: { createdAt: "desc" }, take: 1 },
              customer: true,
              items: true,
              storefrontItems: true,
            },
          },
        },
      });

      if (!delivery) {
        throw new DeliveryError("That delivery does not exist.");
      }

      if (delivery.status === "delivered" || delivery.status === "failed") {
        throw new DeliveryError(
          "This delivery has already been recorded. Duplicate execution is refused.",
        );
      }

      const order = delivery.order;
      if (!isDeliveryAuthorizationValid(order.approvals, order.status)) {
        throw new DeliveryError(
          "Delivery authorisation is no longer valid. The delivery was not released.",
        );
      }

      const gaps = readiness({
        ...order,
        customer: { name: "", email: "" },
        items: [],
        storefrontItems: [],
      });
      if (!gaps.satisfied || !gaps.deliveryAuthorized) {
        throw new DeliveryError(
          `This order is not ready for delivery: ${gaps.missing.join(" ")}`,
        );
      }

      const delivered = input.status === "delivered";

      await tx.delivery.update({
        where: { id: input.deliveryId },
        data: {
          status: delivered ? "delivered" : "failed",
          deliveryStatus: input.status,
          deliveredAt: delivered ? new Date() : null,
        },
      });

      await auditTx(tx, {
        entityType: "Delivery",
        entityId: input.deliveryId,
        orderId: delivery.orderId,
        action: delivered ? "delivery.completed" : "delivery.failed",
        actorId: input.actorId,
        detail: {
          status: input.status,
          providerMessageId: input.providerMessageId ?? null,
          failureReason: input.failureReason ?? null,
        },
      });

      if (delivered) {
        await tx.activationCode.updateMany({
          where: { orderId: delivery.orderId, status: "retrieved" },
          data: { status: "delivered" },
        });

        if (order.status === "DELIVERY_IN_PROGRESS") {
          await moveOrder(tx, delivery.orderId, order.status, "DELIVERED", input.actorId);
          await moveOrder(tx, delivery.orderId, "DELIVERED", "COMPLETED", input.actorId);
        }

        // Send delivery confirmation email to customer
        try {
          const emailProvider = resolveEmailProvider();
          if (emailProvider.enabled) {
            const codes = order.codes.filter((code) => code.status === "retrieved");
            const emailContent = buildDeliveryEmail({
              customerName: order.customer.name,
              orderReference: order.reference,
              productName: order.items[0]?.name ?? "your product",
              codes: codes.map((code) => code.code),
              activationInstructions: order.storefrontItems[0]?.deliveryInstructions ?? null,
              supportContact: await supportContact(tx),
            });

            await emailProvider.provider.send({
              to: order.customer.email,
              subject: emailContent.subject,
              html: emailContent.html,
              text: emailContent.text,
              idempotencyKey: `delivery-confirmation-${delivery.orderId}-${delivery.id}`,
            });

            logger.info("Delivery confirmation email sent", {
              orderId: delivery.orderId,
              deliveryId: delivery.id,
            });
          }
        } catch (emailError) {
          logger.error("Failed to send delivery confirmation email", {
            orderId: delivery.orderId,
            deliveryId: delivery.id,
            error: emailError instanceof Error ? emailError.message : "unknown",
          });
          // Don't throw - email failure should not roll back the delivery
        }
      } else if (order.status === "DELIVERY_IN_PROGRESS") {
        await moveOrder(tx, delivery.orderId, order.status, "DELIVERY_FAILED", input.actorId);
      }
    });
  } catch (error) {
    if (error instanceof OrderLockError) {
      throw new DeliveryError("That order does not exist.");
    }
    throw error;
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
