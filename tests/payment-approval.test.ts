/**
 * Integration tests for the payment-approval accounting fix (D-13).
 *
 * These tests run against a real, isolated SQLite database — the one named
 * by AUDIT_TEST_DATABASE_URL — which is created from the Prisma migrations
 * before the suite runs. The development database is never touched.
 *
 * The behaviour under test is the one the audit found broken: approving the
 * payment gate advanced the order but not the payment, so the finance
 * reports counted the payment as zero verified revenue.
 */

import { describe, it, expect, beforeAll, afterAll, beforeEach } from "vitest";
import { moneyString, sumMoney } from "@/lib/money";
import { PrismaClient } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { recordDecision } from "@/lib/services/approval-service";
import { createOrder } from "@/lib/services/order-service";
import { verifyPayment } from "@/lib/services/payment-service";
import { financialSummary } from "@/lib/services/reporting-service";
import { transitionOrder } from "@/lib/services/order-service";

const ADMIN_ID = "emp-ceo";

/** A range that certainly contains every row these tests create. */
const RANGE = {
  from: new Date(Date.now() - 24 * 60 * 60 * 1000),
  to: new Date(Date.now() + 24 * 60 * 60 * 1000),
};

const orderIds: string[] = [];

/** A fresh customer email per order, so the duplicate check never fires. */
let emailCounter = 0;
function nextEmail(): string {
  emailCounter += 1;
  return `payment-test-${emailCounter}@example.invalid`;
}

/**
 * Create an order with a real product, a real payment and a verified
 * payment, walking the order through the states the workflow uses.
 */
async function createVerifiedOrder(options: { amount?: number } = {}) {
  const amount = options.amount ?? 100;

  const supplier = await prisma.supplier.findFirst();
  const product = await prisma.product.findFirst();

  if (!supplier || !product) {
    throw new Error("The test database needs a supplier and a product.");
  }

  const created = await createOrder({
    customer: {
      name: "Payment Test Customer",
      email: nextEmail(),
      phone: "+966500000001",
    },
    items: [{ productId: product.id, name: product.name, unitPrice: amount, quantity: 1 }],
    paymentProvider: "urpay",
  });

  orderIds.push(created.id);

  const order = await prisma.order.findUnique({
    where: { id: created.id },
    include: { payments: true },
  });

  const payment = order!.payments[0]!;

  // Walk the order to the payment-approval gate and verify the payment.
  // `verifyPayment` drives the last three transitions itself.
  await transitionOrder(created.id, "ORDER_VALIDATED", { actorId: ADMIN_ID });
  await transitionOrder(created.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: ADMIN_ID });
  await transitionOrder(created.id, "TRANSFER_REPORTED", { actorId: ADMIN_ID });

  await verifyPayment(payment.id, {
    gatewayReference: `GW-${created.id}`,
    verificationMethod: "gateway_api_callback",
    actorId: ADMIN_ID,
  });

  return { orderId: created.id, paymentId: payment.id, amount };
}

describe("payment approval accounting (D-13)", () => {
  beforeAll(async () => {
    // The employee that acts as the administrator must exist for the
    // audit trail to reference it.
    const employee = await prisma.employee.findFirst({ where: { id: ADMIN_ID } });
    if (!employee) {
      throw new Error(`The test database needs the administrator employee "${ADMIN_ID}".`);
    }
  });

  beforeEach(async () => {
    // Start each test from a clean financial position. The orders this
    // suite creates are removed too, so an approved payment from an
    // earlier test cannot be counted in a later one.
    for (const orderId of orderIds) {
      await prisma.order.deleteMany({ where: { id: orderId } });
    }
    orderIds.length = 0;

    await prisma.ledgerEntry.deleteMany({});
    await prisma.auditLog.deleteMany({});
  });

  afterAll(async () => {
    for (const orderId of orderIds) {
      await prisma.order.deleteMany({ where: { id: orderId } });
    }
    await prisma.customer.deleteMany({
      where: { email: { endsWith: "@example.invalid" } },
    });
    await prisma.$disconnect();
  });

  it("approving the payment gate advances the payment to ADMIN_APPROVED", async () => {
    const { orderId, paymentId } = await createVerifiedOrder();

    const before = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(before?.status).toBe("PAYMENT_VERIFIED");

    await recordDecision({
      orderId,
      stage: "payment_approval",
      decision: "approve",
      actorId: ADMIN_ID,
      actorRole: "SUPER_ADMIN",
      reason: "Regression test: approve a verified payment.",
    });

    const after = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(after?.status).toBe("ADMIN_APPROVED");
  });

  it("the associated order advances to PAYMENT_APPROVED", async () => {
    const { orderId } = await createVerifiedOrder();

    await recordDecision({
      orderId,
      stage: "payment_approval",
      decision: "approve",
      actorId: ADMIN_ID,
      actorRole: "SUPER_ADMIN",
      reason: "Regression test: the order must advance with the payment.",
    });

    const order = await prisma.order.findUnique({ where: { id: orderId } });
    expect(order?.status).toBe("PAYMENT_APPROVED");
  });

  it("verifiedPayments agrees with the approved payment records", async () => {
    const { amount } = await createVerifiedOrder({ amount: 250 });

    const before = await financialSummary(RANGE);
    expect(before.verifiedPayments).toBe("0.00");

    await recordDecision({
      orderId: orderIds[orderIds.length - 1]!,
      stage: "payment_approval",
      decision: "approve",
      actorId: ADMIN_ID,
      actorRole: "SUPER_ADMIN",
      reason: "Regression test: the report must reflect the approval.",
    });

    const after = await financialSummary(RANGE);

    // The approved payment must now be counted.
    expect(after.verifiedPayments).toBe(moneyString(amount));

    // And the figure must equal the sum of the approved payment records.
    const approved = await prisma.payment.findMany({
      where: { status: "ADMIN_APPROVED" },
      select: { amount: true },
    });
    const expected = sumMoney(approved.map((payment) => payment.amount));
    expect(after.verifiedPayments).toBe(expected);
  });

  it("rejected and unverified payments are excluded from verifiedPayments", async () => {
    // An order whose payment is never verified must not be counted.
    const supplier = await prisma.supplier.findFirst();
    const product = await prisma.product.findFirst();
    expect(supplier).not.toBeNull();
    expect(product).not.toBeNull();

    const unverified = await createOrder({
      customer: {
        name: "Payment Test Customer",
        email: nextEmail(),
        phone: "+966500000002",
      },
      items: [{ productId: product!.id, name: product!.name, unitPrice: 999, quantity: 1 }],
      paymentProvider: "urpay",
    });
    orderIds.push(unverified.id);

    const summary = await financialSummary(RANGE);

    const approved = await prisma.payment.findMany({
      where: { status: "ADMIN_APPROVED" },
      select: { amount: true },
    });
    const expected = sumMoney(approved.map((payment) => payment.amount));

    // The unverified 999 must not appear in the verified figure.
    expect(summary.verifiedPayments).toBe(expected);
    expect(summary.verifiedPayments).not.toBe("999.00");
  });

  it("a duplicate approval does not duplicate the financial totals", async () => {
    const { orderId, amount } = await createVerifiedOrder({ amount: 175 });

    await recordDecision({
      orderId,
      stage: "payment_approval",
      decision: "approve",
      actorId: ADMIN_ID,
      actorRole: "SUPER_ADMIN",
      reason: "Regression test: the first approval.",
    });

    const afterFirst = await financialSummary(RANGE);
    expect(afterFirst.verifiedPayments).toBe(moneyString(amount));

    // A second approval of the same gate must be refused outright.
    await expect(
      recordDecision({
        orderId,
        stage: "payment_approval",
        decision: "approve",
        actorId: ADMIN_ID,
        actorRole: "SUPER_ADMIN",
        reason: "Regression test: a duplicate approval.",
      }),
    ).rejects.toThrow(/already been approved/i);

    const afterSecond = await financialSummary(RANGE);
    expect(afterSecond.verifiedPayments).toBe(moneyString(amount));

    // And there is still exactly one approval row for the gate.
    const approvals = await prisma.approval.count({
      where: { orderId, stage: "payment_approval", status: "approved" },
    });
    expect(approvals).toBe(1);
  });

  it("a rejected payment is never approved into revenue", async () => {
    const { orderId, paymentId } = await createVerifiedOrder({ amount: 320 });

    // The administrator rejects the payment instead of approving it.
    await recordDecision({
      orderId,
      stage: "payment_approval",
      decision: "reject",
      actorId: ADMIN_ID,
      actorRole: "SUPER_ADMIN",
      reason: "Regression test: a rejection must not create revenue.",
    });

    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(payment?.status).not.toBe("ADMIN_APPROVED");

    const approved = await prisma.payment.findMany({
      where: { status: "ADMIN_APPROVED" },
      select: { amount: true },
    });
    const expected = sumMoney(approved.map((row) => row.amount));

    const summary = await financialSummary(RANGE);
    expect(summary.verifiedPayments).toBe(expected);
    expect(summary.verifiedPayments).not.toBe("320.00");
  });

  it("an approval with no payment record fails without changing anything", async () => {
    // An order with no payment at all must not have one invented for it.
    const supplier = await prisma.supplier.findFirst();
    const product = await prisma.product.findFirst();

    const created = await createOrder({
      customer: {
        name: "Payment Test Customer",
        email: nextEmail(),
        phone: "+966500000003",
      },
      items: [{ productId: product!.id, name: product!.name, unitPrice: 55, quantity: 1 }],
      paymentProvider: "urpay",
    });
    orderIds.push(created.id);

    // Remove the payment, so the order reaches the gate with none.
    await prisma.payment.deleteMany({ where: { orderId: created.id } });

    await transitionOrder(created.id, "ORDER_VALIDATED", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "TRANSFER_REPORTED", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "PAYMENT_UNDER_VERIFICATION", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "PAYMENT_VERIFIED", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "AWAITING_ADMIN_APPROVAL", { actorId: ADMIN_ID });

    const before = await financialSummary(RANGE);

    await expect(
      recordDecision({
        orderId: created.id,
        stage: "payment_approval",
        decision: "approve",
        actorId: ADMIN_ID,
        actorRole: "SUPER_ADMIN",
        reason: "Regression test: no payment record.",
      }),
    ).rejects.toThrow(/no payment record/i);

    // No payment was created to make the approval succeed.
    const payments = await prisma.payment.count({ where: { orderId: created.id } });
    expect(payments).toBe(0);

    const after = await financialSummary(RANGE);
    expect(after.verifiedPayments).toBe(before.verifiedPayments);

    // The order did not advance, and the failed decision left nothing behind.
    const order = await prisma.order.findUnique({ where: { id: created.id } });
    expect(order?.status).toBe("AWAITING_ADMIN_APPROVAL");
    expect(await prisma.approval.count({ where: { orderId: created.id } })).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { orderId: created.id, action: { startsWith: "approval." } },
      }),
    ).toBe(0);
  });

  it("the payment approval is written to the audit trail", async () => {
    const { orderId, paymentId } = await createVerifiedOrder();

    await recordDecision({
      orderId,
      stage: "payment_approval",
      decision: "approve",
      actorId: ADMIN_ID,
      actorRole: "SUPER_ADMIN",
      reason: "Regression test: the audit trail.",
    });

    const audit = await prisma.auditLog.findMany({
      where: { entityType: "Payment", entityId: paymentId },
    });

    const entry = audit.find((row) => row.action === "payment.admin_approved");
    expect(entry).toBeDefined();
    expect(entry?.actorId).toBe(ADMIN_ID);
    expect(entry?.detail).toContain("ADMIN_APPROVED");
  });

  it("a payment that was never verified cannot be approved", async () => {
    const supplier = await prisma.supplier.findFirst();
    const product = await prisma.product.findFirst();

    const created = await createOrder({
      customer: {
        name: "Payment Test Customer",
        email: nextEmail(),
        phone: "+966500000004",
      },
      items: [{ productId: product!.id, name: product!.name, unitPrice: 77, quantity: 1 }],
      paymentProvider: "urpay",
    });
    orderIds.push(created.id);

    const order = await prisma.order.findUnique({
      where: { id: created.id },
      include: { payments: true },
    });
    const paymentId = order!.payments[0]!.id;

    // The payment is still UNPAID — it was never verified.
    await transitionOrder(created.id, "ORDER_VALIDATED", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "AWAITING_CUSTOMER_PAYMENT", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "TRANSFER_REPORTED", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "PAYMENT_UNDER_VERIFICATION", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "PAYMENT_VERIFIED", { actorId: ADMIN_ID });
    await transitionOrder(created.id, "AWAITING_ADMIN_APPROVAL", { actorId: ADMIN_ID });

    await expect(
      recordDecision({
        orderId: created.id,
        stage: "payment_approval",
        decision: "approve",
        actorId: ADMIN_ID,
        actorRole: "SUPER_ADMIN",
        reason: "Regression test: an unverified payment.",
      }),
    ).rejects.toThrow(/must be verified/i);

    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(payment?.status).toBe("UNPAID");

    expect(await prisma.approval.count({ where: { orderId: created.id } })).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { orderId: created.id, action: { startsWith: "approval." } },
      }),
    ).toBe(0);
  });

  it("a failed approval leaves no approval row and no approval audit", async () => {
    const { orderId, paymentId } = await createVerifiedOrder({ amount: 64 });
    const before = await prisma.payment.findUnique({ where: { id: paymentId } });

    await prisma.order.update({ where: { id: orderId }, data: { status: "CANCELLED" } });

    await expect(
      recordDecision({
        orderId,
        stage: "payment_approval",
        decision: "approve",
        actorId: ADMIN_ID,
        actorRole: "SUPER_ADMIN",
        reason: "Regression test: the order can no longer advance.",
      }),
    ).rejects.toThrow(/Illegal order transition/);

    expect(await prisma.approval.count({ where: { orderId } })).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { orderId, action: { startsWith: "approval." } },
      }),
    ).toBe(0);
    expect(
      await prisma.auditLog.count({
        where: { orderId, action: "payment.admin_approved" },
      }),
    ).toBe(0);

    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(payment?.status).toBe(before?.status);
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    expect(order?.status).toBe("CANCELLED");
  });

  it("lets only one of several concurrent approvals succeed", async () => {
    const { orderId, paymentId } = await createVerifiedOrder({ amount: 210 });

    const results = await Promise.allSettled(
      Array.from({ length: 8 }, () =>
        recordDecision({
          orderId,
          stage: "payment_approval",
          decision: "approve",
          actorId: ADMIN_ID,
          actorRole: "SUPER_ADMIN",
          reason: "Regression test: concurrent approval.",
        }),
      ),
    );

    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(
      await prisma.approval.count({
        where: { orderId, stage: "payment_approval", status: "approved" },
      }),
    ).toBe(1);

    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(payment?.status).toBe("ADMIN_APPROVED");
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    expect(order?.status).toBe("PAYMENT_APPROVED");

    const approvalAudit = await prisma.auditLog.findFirst({
      where: { orderId, action: "approval.approve" },
    });
    expect(approvalAudit?.actorId).toBe(ADMIN_ID);
  });

  it("refuses a second approved row for the same gate", async () => {
    const { orderId } = await createVerifiedOrder({ amount: 33 });

    await prisma.approval.create({
      data: {
        orderId,
        stage: "payment_approval",
        status: "approved",
        actorId: ADMIN_ID,
        decisionNote: "First grant",
        decidedAt: new Date(),
      },
    });

    await expect(
      prisma.approval.create({
        data: {
          orderId,
          stage: "payment_approval",
          status: "approved",
          actorId: ADMIN_ID,
          decisionNote: "Second grant",
          decidedAt: new Date(),
        },
      }),
    ).rejects.toThrow(/Unique constraint/i);

    expect(
      await prisma.approval.count({
        where: { orderId, stage: "payment_approval", status: "approved" },
      }),
    ).toBe(1);

    await prisma.approval.create({
      data: {
        orderId,
        stage: "payment_approval",
        status: "pending",
        actorId: ADMIN_ID,
        decisionNote: "Evidence can still be requested",
        decidedAt: new Date(),
      },
    });

    expect(await prisma.approval.count({ where: { orderId, stage: "payment_approval" } })).toBe(2);
  });
});
