/**
 * Real PostgreSQL row locks. These tests open the isolated test database.
 * They do not use the application .env target and they do not call a provider.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/lib/prisma";
import { lockBankTransactionRow, withOrderWriteLock } from "@/lib/services/order-write-lock";
import { transitionOrder } from "@/lib/services/order-service";
import { verifyPayment } from "@/lib/services/payment-service";
import { recordPurchaseExecution } from "@/lib/services/procurement-service";
import {
  assertIsolatedConnection,
  createEmployee,
  createOrder,
  createPayment,
  created,
  removeCreatedFixtures,
} from "./fixtures";

const EXECUTE = process.env.NAX_EXECUTE_POSTGRES_INTEGRATION === "1";

async function pause(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

describe.skipIf(!EXECUTE)("PostgreSQL order lock", () => {
  beforeAll(assertIsolatedConnection);
  afterAll(async () => {
    await removeCreatedFixtures();
    await prisma.$disconnect();
  });

  it("serialises competing writes and shows the committed state to the waiter", async () => {
    const order = await createOrder("NEW_ORDER");
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL lock_timeout = '8000ms'`;
        await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
        await tx.order.update({ where: { id: order.id }, data: { status: "ORDER_VALIDATED" } });
        await pause(800);
      },
      { maxWait: 8_000, timeout: 20_000 },
    );
    await pause(150);
    const started = Date.now();
    const status = await withOrderWriteLock(order.id, async (tx) => {
      const current = await tx.order.findUnique({ where: { id: order.id } });
      return current?.status ?? "";
    });
    await holder;
    expect(status).toBe("ORDER_VALIDATED");
    expect(Date.now() - started).toBeGreaterThanOrEqual(400);
  });

  it("keeps one of two incompatible order transitions", async () => {
    const order = await createOrder("PAYMENT_UNDER_VERIFICATION");
    const results = await Promise.allSettled([
      transitionOrder(order.id, "PAYMENT_VERIFIED", { actorId: null }),
      transitionOrder(order.id, "PAYMENT_MISMATCH", { actorId: null }),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((result) => result.status === "rejected")).toHaveLength(1);
    const stored = await prisma.order.findUnique({ where: { id: order.id } });
    expect(["PAYMENT_VERIFIED", "PAYMENT_MISMATCH"]).toContain(stored?.status);
    expect(await prisma.auditLog.count({ where: { orderId: order.id, action: "order.status_changed" } })).toBe(1);
  });

  it("stops the second locker when the row stays locked past the lock timeout", async () => {
    const order = await createOrder("NEW_ORDER");
    const holder = prisma.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET LOCAL lock_timeout = '8000ms'`;
        await tx.$queryRaw`SELECT "id" FROM "Order" WHERE "id" = ${order.id} FOR UPDATE`;
        await pause(12_000);
      },
      { maxWait: 8_000, timeout: 25_000 },
    );
    await pause(200);
    await expect(withOrderWriteLock(order.id, async () => "entered")).rejects.toThrow(/lock timeout|55P03/i);
    await holder;
    const stored = await prisma.order.findUnique({ where: { id: order.id } });
    expect(stored?.status).toBe("NEW_ORDER");
  }, 30_000);

  it("processes different orders at the same time", async () => {
    const first = await createOrder("NEW_ORDER");
    const second = await createOrder("NEW_ORDER");
    const started = Date.now();
    await Promise.all([
      transitionOrder(first.id, "ORDER_VALIDATED", { actorId: null }),
      transitionOrder(second.id, "ORDER_VALIDATED", { actorId: null }),
    ]);
    expect(Date.now() - started).toBeLessThan(8_000);
    const rows = await prisma.order.findMany({ where: { id: { in: [first.id, second.id] } } });
    expect(rows).toHaveLength(2);
    expect(rows.every((row) => row.status === "ORDER_VALIDATED")).toBe(true);
  });

  it("locks the order before the bank row and does not deadlock", async () => {
    const first = await createOrder("TRANSFER_REPORTED");
    const second = await createOrder("TRANSFER_REPORTED");
    const batch = await prisma.importBatch.create({
      data: { filename: `isotest-${first.id}.csv`, fileHash: `isotest-${first.id}`, rowCount: 1 },
    });
    created.batches.push(batch.id);
    const bank = await prisma.bankTransaction.create({
      data: {
        importBatchId: batch.id,
        amount: "100.00",
        currency: "SAR",
        direction: "credit",
        status: "UNMATCHED",
        transactionReference: `ISOTEST-${first.id}`,
      },
    });

    async function touch(orderId: string, mark: string): Promise<void> {
      await withOrderWriteLock(orderId, async (tx) => {
        await lockBankTransactionRow(tx, bank.id);
        await tx.bankTransaction.update({ where: { id: bank.id }, data: { anomalyReason: mark } });
      });
    }

    await Promise.all([touch(first.id, "first"), touch(second.id, "second")]);
    await Promise.all([touch(first.id, "third"), touch(first.id, "fourth")]);
    const stored = await prisma.bankTransaction.findUnique({ where: { id: bank.id } });
    expect(["third", "fourth"]).toContain(stored?.anomalyReason);
  });

  it("verifies one payment when two requests use the same gateway reference", async () => {
    const order = await createOrder("TRANSFER_REPORTED");
    const paymentId = await createPayment(order.id, "AWAITING_TRANSFER");
    const input = {
      gatewayReference: `ISOTEST-GW-${order.id}`,
      verificationMethod: "bank_statement_match",
      actorId: null,
    };
    await Promise.all([verifyPayment(paymentId, input), verifyPayment(paymentId, input)]);
    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(payment?.status).toBe("PAYMENT_VERIFIED");
    expect(payment?.gatewayReference).toBe(input.gatewayReference);
    expect(await prisma.auditLog.count({ where: { entityId: paymentId, action: "payment.verified" } })).toBe(1);
  });

  it("records one purchase execution and refuses a second reference", async () => {
    const employeeId = await createEmployee();
    const order = await createOrder("PURCHASE_APPROVED");
    const supplier = await prisma.supplier.create({
      data: { name: "Iso Supplier", baseUrl: "https://isolated-test.invalid/supplier" },
    });
    created.suppliers.push(supplier.id);
    const purchase = await prisma.purchase.create({
      data: { orderId: order.id, supplierId: supplier.id, amount: "40.00", currency: "SAR", status: "prepared" },
    });
    await prisma.purchaseRequest.create({
      data: {
        orderId: order.id,
        purchaseId: purchase.id,
        supplierId: supplier.id,
        quantity: 1,
        unitCost: "40.00",
        totalCost: "40.00",
        revenueAmount: "100.00",
        expectedProfit: "60.00",
        status: "approved",
        evidence: "{}",
      },
    });
    await prisma.approval.createMany({
      data: [
        { orderId: order.id, stage: "payment_approval", status: "approved", actorId: employeeId },
        { orderId: order.id, stage: "purchase_approval", status: "approved", actorId: employeeId },
      ],
    });
    const request = await prisma.purchaseRequest.findFirst({ where: { orderId: order.id } });
    if (!request) throw new Error("missing request");
    await Promise.all([
      recordPurchaseExecution({ purchaseRequestId: request.id, externalReference: "ISOTEST-SUP", actorId: employeeId }),
      recordPurchaseExecution({ purchaseRequestId: request.id, externalReference: "ISOTEST-SUP", actorId: employeeId }),
    ]);
    const stored = await prisma.purchase.findUnique({ where: { id: purchase.id } });
    expect(stored?.status).toBe("executed");
    expect(stored?.externalReference).toBe("ISOTEST-SUP");
    expect(await prisma.auditLog.count({ where: { entityId: purchase.id, action: "purchase.executed" } })).toBe(1);
    await expect(
      recordPurchaseExecution({ purchaseRequestId: request.id, externalReference: "ISOTEST-OTHER", actorId: employeeId }),
    ).rejects.toThrow(/not approved/);
  });
});
