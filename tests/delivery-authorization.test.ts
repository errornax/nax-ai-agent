/**
 * Regression tests for the delivery-authorisation gate.
 *
 * `checkDeliveryConditions` used to report `satisfied: true` when payment,
 * purchase, code and quality were in place, even if no human had authorised
 * delivery. `prepareDelivery` trusted that flag and queued the email.
 *
 * These tests run against the isolated SQLite database named by the Vitest
 * config. The development database is never touched. No email is sent, and
 * no live purchase or payment is made.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { prisma } from "@/lib/prisma";
import { roleHasPermission } from "@/modules/auth/permissions";
import { checkDeliveryConditions, recordDecision } from "@/lib/services/approval-service";
import {
  prepareDelivery,
  recordActivationCode,
  recordDeliveryOutcome,
  recordInspection,
  QUALITY_CHECKS,
  DeliveryError,
} from "@/lib/services/delivery-service";
import { queueEmail, sendEmail, EmailError } from "@/lib/services/email-service";
import { createOrder, transitionOrder } from "@/lib/services/order-service";
import { verifyPayment } from "@/lib/services/payment-service";
import { createPurchaseRequest, recordPurchaseExecution } from "@/lib/services/procurement-service";

const ADMIN_ID = "emp-ceo";

const orderIds: string[] = [];
let emailCounter = 0;

function nextEmail(): string {
  emailCounter += 1;
  return `delivery-gate-${emailCounter}-${Date.now()}@delivery-gate.invalid`;
}

function inspectionChecks(passed: boolean) {
  return QUALITY_CHECKS.map((check) => ({ key: check.key, passed }));
}

async function footprint(orderId: string) {
  const [deliveries, emails, order, approvals, codes] = await Promise.all([
    prisma.delivery.findMany({ where: { orderId }, select: { id: true, status: true } }),
    prisma.emailDispatch.findMany({
      where: { orderId },
      select: { id: true, status: true },
    }),
    prisma.order.findUnique({ where: { id: orderId }, select: { status: true } }),
    prisma.approval.findMany({
      where: { orderId },
      select: { id: true, stage: true, status: true, actorId: true },
      orderBy: { stage: "asc" },
    }),
    prisma.activationCode.findMany({
      where: { orderId },
      select: { id: true, status: true },
    }),
  ]);

  return { deliveries, emails, status: order?.status ?? null, approvals, codes };
}

/**
 * Walk an order to the point just before delivery authorisation, using the
 * real services. The purchase reference is a local test marker, not a live
 * supplier order.
 */
async function buildOrder(options: {
  withCode?: boolean;
  quality?: "passed" | "rejected";
  authorize?: boolean;
}) {
  const withCode = options.withCode ?? true;
  const quality = options.quality ?? "passed";
  const authorize = options.authorize ?? false;

  const supplier = await prisma.supplier.findFirst();
  const product = await prisma.product.findFirst();
  if (!supplier || !product) {
    throw new Error("The test database needs a supplier and a product.");
  }

  const created = await createOrder({
    customer: {
      name: "Delivery Gate Customer",
      email: nextEmail(),
      phone: "+966500000002",
    },
    items: [{ productId: product.id, name: product.name, unitPrice: 100, quantity: 1 }],
    paymentProvider: "urpay",
  });
  orderIds.push(created.id);

  const order = await prisma.order.findUnique({
    where: { id: created.id },
    include: { payments: true },
  });
  const payment = order?.payments[0];
  if (!payment) {
    throw new Error("The order was created without a payment record.");
  }

  await transitionOrder(created.id, "ORDER_VALIDATED", { actorId: ADMIN_ID });
  await transitionOrder(created.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: ADMIN_ID });
  await transitionOrder(created.id, "TRANSFER_REPORTED", { actorId: ADMIN_ID });
  await verifyPayment(payment.id, {
    gatewayReference: `GW-DELIVERY-${created.id}`,
    verificationMethod: "gateway_api_callback",
    actorId: ADMIN_ID,
  });
  await recordDecision({
    orderId: created.id,
    stage: "payment_approval",
    decision: "approve",
    actorId: ADMIN_ID,
    actorRole: "SUPER_ADMIN",
    reason: "Delivery-gate regression: approve the verified payment.",
  });

  const purchase = await createPurchaseRequest({
    orderId: created.id,
    supplierId: supplier.id,
    productId: product.id,
    quantity: 1,
    unitCost: 60,
    externalProductId: product.sku,
    rationale: "Delivery-gate regression purchase request",
    requestedById: ADMIN_ID,
  });
  await recordDecision({
    orderId: created.id,
    stage: "purchase_approval",
    decision: "approve",
    actorId: ADMIN_ID,
    actorRole: "SUPER_ADMIN",
    reason: "Delivery-gate regression: approve the purchase.",
  });
  await recordPurchaseExecution({
    purchaseRequestId: purchase.requestId,
    externalReference: `TEST-REF-${created.id}`,
    actorId: ADMIN_ID,
  });

  if (quality === "passed") {
    await recordInspection({
      orderId: created.id,
      inspectorId: ADMIN_ID,
      checks: inspectionChecks(true),
      notes: "Delivery-gate regression inspection",
    });
  } else {
    await recordInspection({
      orderId: created.id,
      inspectorId: ADMIN_ID,
      checks: inspectionChecks(false),
      rejectionReason: "The product did not match the order.",
    });
  }

  if (withCode) {
    await recordActivationCode({
      orderId: created.id,
      productId: product.id,
      code: `TEST-CODE-${created.id}`,
      actorId: ADMIN_ID,
      source: "recorded_purchase_result",
    });
  }

  if (authorize) {
    await recordDecision({
      orderId: created.id,
      stage: "delivery_authorization",
      decision: "approve",
      actorId: ADMIN_ID,
      actorRole: "SUPER_ADMIN",
      reason: "Delivery-gate regression: authorise the delivery.",
    });
  }

  return { orderId: created.id, productId: product.id };
}

describe("delivery authorisation gate", () => {
  beforeAll(async () => {
    const employee = await prisma.employee.findFirst({ where: { id: ADMIN_ID } });
    if (!employee) {
      throw new Error(`The test database needs the administrator employee "${ADMIN_ID}".`);
    }
  });

  beforeEach(async () => {
    if (orderIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
      orderIds.length = 0;
    }
  });

  afterAll(async () => {
    if (orderIds.length > 0) {
      await prisma.auditLog.deleteMany({ where: { orderId: { in: orderIds } } });
      await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    }
    await prisma.customer.deleteMany({
      where: { email: { endsWith: "@delivery-gate.invalid" } },
    });
    await prisma.$disconnect();
  });

  it("blocks delivery when payment, purchase, code and quality are ready but nobody has authorised it", async () => {
    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: false });
    const before = await footprint(orderId);

    const conditions = await checkDeliveryConditions(orderId);
    expect(conditions.paymentApproved).toBe(true);
    expect(conditions.purchaseConfirmed).toBe(true);
    expect(conditions.codeAvailable).toBe(true);
    expect(conditions.qualityPassed).toBe(true);
    expect(conditions.deliveryAuthorized).toBe(false);
    expect(conditions.satisfied).toBe(false);

    await expect(prepareDelivery({ orderId, actorId: ADMIN_ID })).rejects.toBeInstanceOf(DeliveryError);
    await expect(queueEmail({
      orderId,
      recipient: "customer@delivery-gate.invalid",
      subject: "Should not queue",
      body: "no code",
      codeCount: 0,
    })).rejects.toBeInstanceOf(EmailError);

    expect(await footprint(orderId)).toEqual(before);
  });

  it("blocks a caller who holds deliveries.execute when no human authorisation exists", async () => {
    expect(roleHasPermission("DELIVERY", "deliveries.execute")).toBe(true);

    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: false });
    const before = await footprint(orderId);

    await expect(prepareDelivery({ orderId, actorId: ADMIN_ID })).rejects.toThrow(
      /not been authorised/,
    );

    const after = await footprint(orderId);
    expect(after).toEqual(before);
    expect(after.deliveries).toHaveLength(0);
    expect(after.emails).toHaveLength(0);
  });

  it("prepares a delivery after an explicit human authorisation, and only queues the email", async () => {
    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: true });

    const conditions = await checkDeliveryConditions(orderId);
    expect(conditions.deliveryAuthorized).toBe(true);
    expect(conditions.satisfied).toBe(true);

    const prepared = await prepareDelivery({ orderId, actorId: ADMIN_ID });
    expect(prepared.deliveryId).toBeTruthy();
    expect(prepared.emailDispatchId).toBeTruthy();

    const after = await footprint(orderId);
    expect(after.status).toBe("DELIVERY_IN_PROGRESS");
    expect(after.deliveries).toEqual([{ id: prepared.deliveryId, status: "prepared" }]);
    expect(after.emails).toEqual([{ id: prepared.emailDispatchId, status: "queued" }]);
    expect(after.approvals.some((approval) => approval.stage === "delivery_authorization" && approval.status === "approved")).toBe(true);
  });

  it("blocks delivery when quality inspection has failed", async () => {
    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    await recordInspection({
      orderId,
      inspectorId: ADMIN_ID,
      checks: inspectionChecks(false),
      rejectionReason: "A later inspection rejected the product.",
    });

    const before = await footprint(orderId);
    const conditions = await checkDeliveryConditions(orderId);
    expect(conditions.qualityPassed).toBe(false);
    expect(conditions.satisfied).toBe(false);

    await expect(prepareDelivery({ orderId, actorId: ADMIN_ID })).rejects.toBeInstanceOf(DeliveryError);
    expect(await footprint(orderId)).toEqual(before);
  });

  it("blocks delivery when the activation code is missing", async () => {
    const { orderId } = await buildOrder({ withCode: false, quality: "passed", authorize: true });
    const before = await footprint(orderId);

    const conditions = await checkDeliveryConditions(orderId);
    expect(conditions.codeAvailable).toBe(false);
    expect(conditions.deliveryAuthorized).toBe(true);
    expect(conditions.satisfied).toBe(false);

    await expect(prepareDelivery({ orderId, actorId: ADMIN_ID })).rejects.toThrow(/code/i);
    expect(await footprint(orderId)).toEqual(before);
  });

  it("refuses a second preparation and does not create another dispatch", async () => {
    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    const first = await prepareDelivery({ orderId, actorId: ADMIN_ID });

    await expect(prepareDelivery({ orderId, actorId: ADMIN_ID })).rejects.toThrow(/Duplicate/);
    await expect(
      queueEmail({
        orderId,
        recipient: "customer@delivery-gate.invalid",
        subject: "Second dispatch",
        body: "must not be stored",
        codeCount: 1,
      }),
    ).rejects.toBeInstanceOf(EmailError);

    const after = await footprint(orderId);
    expect(after.deliveries).toHaveLength(1);
    expect(after.emails).toEqual([{ id: first.emailDispatchId, status: "queued" }]);
  });

  it("blocks release when the authorisation is revoked or the order leaves the authorised state", async () => {
    const revoked = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    const revokedApproval = await prisma.approval.findFirst({
      where: { orderId: revoked.orderId, stage: "delivery_authorization" },
    });
    expect(revokedApproval).not.toBeNull();

    await prisma.approval.update({
      where: { id: revokedApproval!.id },
      data: { status: "rejected" },
    });

    const beforeRevoke = await footprint(revoked.orderId);
    await expect(prepareDelivery({ orderId: revoked.orderId, actorId: ADMIN_ID })).rejects.toThrow(
      /not been authorised/,
    );
    const afterRevoke = await footprint(revoked.orderId);
    expect(afterRevoke).toEqual(beforeRevoke);
    expect(afterRevoke.approvals.find((approval) => approval.id === revokedApproval!.id)?.status).toBe(
      "rejected",
    );

    const invalidated = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    await prisma.approval.updateMany({
      where: { orderId: invalidated.orderId, stage: "delivery_authorization" },
      data: { actorId: null },
    });
    const beforeActor = await footprint(invalidated.orderId);
    await expect(prepareDelivery({ orderId: invalidated.orderId, actorId: ADMIN_ID })).rejects.toBeInstanceOf(
      DeliveryError,
    );
    expect(await footprint(invalidated.orderId)).toEqual(beforeActor);

    const refunded = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    await transitionOrder(refunded.orderId, "REFUND_PENDING", { actorId: ADMIN_ID });
    const beforeRefund = await footprint(refunded.orderId);
    await expect(prepareDelivery({ orderId: refunded.orderId, actorId: ADMIN_ID })).rejects.toThrow(
      /no longer valid/,
    );
    expect(await footprint(refunded.orderId)).toEqual(beforeRefund);

    const prepared = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    const delivery = await prepareDelivery({ orderId: prepared.orderId, actorId: ADMIN_ID });
    await prisma.approval.updateMany({
      where: { orderId: prepared.orderId, stage: "delivery_authorization" },
      data: { status: "rejected" },
    });
    const beforeOutcome = await footprint(prepared.orderId);

    await expect(
      recordDeliveryOutcome({
        deliveryId: delivery.deliveryId,
        status: "delivered",
        actorId: ADMIN_ID,
      }),
    ).rejects.toThrow(/no longer valid/);

    const afterOutcome = await footprint(prepared.orderId);
    expect(afterOutcome).toEqual(beforeOutcome);
    expect(afterOutcome.deliveries[0]?.status).toBe("prepared");
    expect(afterOutcome.emails[0]?.status).toBe("queued");
    expect(afterOutcome.codes.every((code) => code.status === "retrieved")).toBe(true);
    expect(afterOutcome.status).toBe("DELIVERY_IN_PROGRESS");
  });

  it("lets only one of two concurrent preparations create a delivery and a queued email", async () => {
    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: true });

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () => prepareDelivery({ orderId, actorId: ADMIN_ID })),
    );

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    expect(fulfilled).toHaveLength(1);

    const after = await footprint(orderId);
    expect(after.deliveries).toHaveLength(1);
    expect(after.emails).toEqual([{ id: after.emails[0]?.id, status: "queued" }]);
    expect(after.emails).toHaveLength(1);
    expect(after.status).toBe("DELIVERY_IN_PROGRESS");
  });

  it("rolls back a failed queue and lets a retry create exactly one delivery and one email", async () => {
    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: true });

    await expect(
      prepareDelivery({ orderId, actorId: ADMIN_ID, simulateQueueFailure: true }),
    ).rejects.toBeInstanceOf(DeliveryError);

    const failed = await footprint(orderId);
    expect(failed.deliveries).toHaveLength(0);
    expect(failed.emails).toHaveLength(0);
    expect(failed.status).toBe("DELIVERY_AUTHORIZED");

    const failureAudit = await prisma.auditLog.findFirst({
      where: { orderId, action: "delivery.prepare_failed" },
    });
    expect(failureAudit).not.toBeNull();

    const prepared = await prepareDelivery({ orderId, actorId: ADMIN_ID });
    const after = await footprint(orderId);
    expect(after.deliveries).toEqual([{ id: prepared.deliveryId, status: "prepared" }]);
    expect(after.emails).toEqual([{ id: prepared.emailDispatchId, status: "queued" }]);

    const recoveryAudit = await prisma.auditLog.findFirst({
      where: { orderId, action: "delivery.queue_recovered" },
    });
    expect(recoveryAudit).toBeNull();
  });

  it("attaches one email to a stranded delivery without creating a second delivery", async () => {
    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { customer: true },
    });
    const stranded = await prisma.delivery.create({
      data: {
        orderId,
        status: "prepared",
        method: "email",
        recipient: order!.customer.email,
      },
    });

    const prepared = await prepareDelivery({ orderId, actorId: ADMIN_ID });
    expect(prepared.deliveryId).toBe(stranded.id);

    const after = await footprint(orderId);
    expect(after.deliveries).toHaveLength(1);
    expect(after.emails).toHaveLength(1);
    expect(after.emails[0]?.status).toBe("queued");

    const recovered = await prisma.auditLog.findFirst({
      where: { orderId, action: "delivery.queue_recovered" },
    });
    expect(recovered).not.toBeNull();

    await expect(prepareDelivery({ orderId, actorId: ADMIN_ID })).rejects.toThrow(/Duplicate/);
    expect(await prisma.emailDispatch.count({ where: { orderId } })).toBe(1);
  });

  it("sends a queued email only while the delivery authorisation is still valid", async () => {
    const calls: string[] = [];
    const provider = {
      send: async (message: { to: string }) => {
        calls.push(message.to);
        return { messageId: "test-message" };
      },
    };

    const authorised = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    const prepared = await prepareDelivery({ orderId: authorised.orderId, actorId: ADMIN_ID });

    const sent = await sendEmail(prepared.emailDispatchId, provider);
    expect(sent.sent).toBe(true);
    expect(calls).toHaveLength(1);

    const dispatch = await prisma.emailDispatch.findUnique({ where: { id: prepared.emailDispatchId } });
    expect(dispatch?.status).toBe("sent");
    const sentAudit = await prisma.auditLog.findFirst({
      where: { orderId: authorised.orderId, action: "email.sent" },
    });
    expect(sentAudit?.actorId).toBe(ADMIN_ID);

    const revoked = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    const queued = await prepareDelivery({ orderId: revoked.orderId, actorId: ADMIN_ID });
    await prisma.approval.updateMany({
      where: { orderId: revoked.orderId, stage: "delivery_authorization" },
      data: { status: "rejected" },
    });

    await expect(sendEmail(queued.emailDispatchId, provider)).rejects.toThrow(/not sent/);
    expect(calls).toHaveLength(1);

    const stillQueued = await prisma.emailDispatch.findUnique({ where: { id: queued.emailDispatchId } });
    expect(stillQueued?.status).toBe("queued");
    expect(
      await prisma.auditLog.count({ where: { orderId: revoked.orderId, action: "email.sent" } }),
    ).toBe(0);
  });

  it("records the preparing employee on the delivery and email audits", async () => {
    const { orderId } = await buildOrder({ withCode: true, quality: "passed", authorize: true });
    await prepareDelivery({ orderId, actorId: ADMIN_ID });

    const preparedAudit = await prisma.auditLog.findFirst({
      where: { orderId, action: "delivery.prepared" },
    });
    const queuedAudit = await prisma.auditLog.findFirst({
      where: { orderId, action: "email.queued" },
    });

    expect(preparedAudit?.actorId).toBe(ADMIN_ID);
    expect(queuedAudit?.actorId).toBe(ADMIN_ID);
  });
});
