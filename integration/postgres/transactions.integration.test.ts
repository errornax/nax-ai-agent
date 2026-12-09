/**
 * Real PostgreSQL commit and rollback for the financial services.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@/generated/prisma";
import { prisma } from "@/lib/prisma";
import { transitionOrder } from "@/lib/services/order-service";
import { applyApprovalGate } from "@/lib/services/order-service";
import { setPaymentStatus, verifyPayment } from "@/lib/services/payment-service";
import { recordPurchaseExecution, recheckPriceBeforeExecution } from "@/lib/services/procurement-service";
import { postLedgerEntry } from "@/lib/services/reporting-service";
import { applyMatchProposals, importStatement } from "@/lib/services/statement-service";
import {
  assertIsolatedConnection,
  createEmployee,
  createOrder,
  createPayment,
  created,
  marker,
  removeCreatedFixtures,
} from "./fixtures";

const EXECUTE = process.env.NAX_EXECUTE_POSTGRES_INTEGRATION === "1";

function migratorClient(): PrismaClient {
  const url = process.env.TEST_DIRECT_URL ?? "";
  const parsed = new URL(url);
  if (parsed.hostname !== "127.0.0.1" || parsed.port !== "55432" || parsed.pathname !== "/nax_isolated_test") {
    throw new Error("The migration URL is not the isolated local test database.");
  }
  if (!parsed.username.startsWith("nax_isolated_test_migrator")) {
    throw new Error("The migration URL is not the isolated migrator role.");
  }
  return new PrismaClient({ datasourceUrl: url });
}

describe.skipIf(!EXECUTE)("PostgreSQL transaction atomicity", () => {
  beforeAll(assertIsolatedConnection);
  afterAll(async () => {
    await removeCreatedFixtures();
    await prisma.$disconnect();
  });

  it("rolls a payment status change back when the audit insert fails", async () => {
    const order = await createOrder("NEW_ORDER");
    const paymentId = await createPayment(order.id, "UNPAID");
    await expect(setPaymentStatus(paymentId, "AWAITING_TRANSFER", "missing-employee")).rejects.toThrow();
    const payment = await prisma.payment.findUnique({ where: { id: paymentId } });
    expect(payment?.status).toBe("UNPAID");
    expect(await prisma.auditLog.count({ where: { entityId: paymentId } })).toBe(0);
  });

  it("leaves no audit when the payment transition is illegal", async () => {
    const order = await createOrder("NEW_ORDER");
    const paymentId = await createPayment(order.id, "UNPAID");
    await expect(setPaymentStatus(paymentId, "REFUNDED", null)).rejects.toThrow(/Illegal payment transition/);
    expect((await prisma.payment.findUnique({ where: { id: paymentId } }))?.status).toBe("UNPAID");
    expect(await prisma.auditLog.count({ where: { entityId: paymentId } })).toBe(0);
  });

  it("commits payment verification and its audit together", async () => {
    const order = await createOrder("TRANSFER_REPORTED");
    const paymentId = await createPayment(order.id, "AWAITING_TRANSFER");
    await verifyPayment(paymentId, {
      gatewayReference: `ISOTEST-VER-${order.id}`,
      verificationMethod: "bank_statement_match",
    });
    expect((await prisma.payment.findUnique({ where: { id: paymentId } }))?.status).toBe("PAYMENT_VERIFIED");
    expect(await prisma.auditLog.count({ where: { entityId: paymentId, action: "payment.verified" } })).toBe(1);
    expect((await prisma.order.findUnique({ where: { id: order.id } }))?.status).toBe("AWAITING_ADMIN_APPROVAL");
  });

  it("commits a refund and rolls it back when the audit actor is missing", async () => {
    const employeeId = await createEmployee();
    const committed = await createOrder("NEW_ORDER");
    const committedPayment = await createPayment(committed.id, "ADMIN_APPROVED");
    await setPaymentStatus(committedPayment, "REFUNDED", employeeId);
    expect((await prisma.payment.findUnique({ where: { id: committedPayment } }))?.status).toBe("REFUNDED");
    expect(await prisma.auditLog.count({ where: { entityId: committedPayment, action: "payment.refunded" } })).toBe(1);

    const rolled = await createOrder("NEW_ORDER");
    const rolledPayment = await createPayment(rolled.id, "ADMIN_APPROVED");
    await expect(setPaymentStatus(rolledPayment, "REFUNDED", "missing-employee")).rejects.toThrow();
    expect((await prisma.payment.findUnique({ where: { id: rolledPayment } }))?.status).toBe("ADMIN_APPROVED");
    expect(await prisma.auditLog.count({ where: { entityId: rolledPayment, action: "payment.refunded" } })).toBe(0);
  });

  it("commits purchase execution with its audit and refuses a missing approval", async () => {
    const employeeId = await createEmployee();
    const order = await createOrder("PURCHASE_APPROVED");
    const supplier = await prisma.supplier.create({
      data: { name: "Iso Supplier", baseUrl: "https://isolated-test.invalid/supplier" },
    });
    created.suppliers.push(supplier.id);
    const purchase = await prisma.purchase.create({
      data: { orderId: order.id, supplierId: supplier.id, amount: "40.00", status: "prepared" },
    });
    const request = await prisma.purchaseRequest.create({
      data: {
        orderId: order.id,
        purchaseId: purchase.id,
        supplierId: supplier.id,
        unitCost: "40.00",
        totalCost: "40.00",
        revenueAmount: "100.00",
        expectedProfit: "60.00",
        status: "approved",
      },
    });
    await expect(
      recordPurchaseExecution({ purchaseRequestId: request.id, externalReference: "ISOTEST-NO", actorId: employeeId }),
    ).rejects.toThrow(/not been approved/);
    expect((await prisma.purchase.findUnique({ where: { id: purchase.id } }))?.status).toBe("prepared");
    expect(await prisma.auditLog.count({ where: { entityId: purchase.id, action: "purchase.executed" } })).toBe(0);

    await prisma.approval.createMany({
      data: [
        { orderId: order.id, stage: "payment_approval", status: "approved", actorId: employeeId },
        { orderId: order.id, stage: "purchase_approval", status: "approved", actorId: employeeId },
      ],
    });
    await recordPurchaseExecution({
      purchaseRequestId: request.id,
      externalReference: "ISOTEST-YES",
      actorId: employeeId,
    });
    expect((await prisma.purchase.findUnique({ where: { id: purchase.id } }))?.status).toBe("executed");
    expect(await prisma.auditLog.count({ where: { entityId: purchase.id, action: "purchase.executed" } })).toBe(1);
    expect((await prisma.order.findUnique({ where: { id: order.id } }))?.status).toBe("PURCHASE_COMPLETED");
  });

  it("commits a reconciliation match and its audit together", async () => {
    const order = await createOrder("TRANSFER_REPORTED");
    const paymentId = await createPayment(order.id, "AWAITING_TRANSFER");
    const tag = marker();
    const batch = await prisma.importBatch.create({
      data: { filename: `isotest-${tag}.csv`, fileHash: `isotest-${tag}`, rowCount: 1 },
    });
    created.batches.push(batch.id);
    const bank = await prisma.bankTransaction.create({
      data: {
        importBatchId: batch.id,
        amount: "100.00",
        currency: "SAR",
        direction: "credit",
        status: "UNMATCHED",
        transactionReference: `ISOTEST-${tag}`,
        transferReference: `ISOTEST-${tag}`,
      },
    });
    const result = await applyMatchProposals(
      [
        {
          transactionId: bank.id,
          status: "MATCHED",
          matchedPaymentId: paymentId,
          matchedOrderId: order.id,
          reason: "isolated test match",
        },
      ],
      null,
    );
    expect(result.matched).toBe(1);
    expect((await prisma.bankTransaction.findUnique({ where: { id: bank.id } }))?.status).toBe("MATCHED");
    expect((await prisma.payment.findUnique({ where: { id: paymentId } }))?.status).toBe("UNDER_VERIFICATION");
    expect(await prisma.auditLog.count({ where: { entityId: bank.id, action: "transaction.matched" } })).toBe(1);
  });

  it("posts one ledger entry with its audit and rolls the entry back when auditing is denied", async () => {
    const order = await createOrder("PAYMENT_APPROVED");
    await postLedgerEntry({
      orderId: order.id,
      account: "4000",
      direction: "credit",
      amount: "100.00",
      memo: `payment-verified:${order.id}`,
    });
    await postLedgerEntry({
      orderId: order.id,
      account: "4000",
      direction: "credit",
      amount: "100.00",
      memo: `payment-verified:${order.id}`,
    });
    expect(await prisma.ledgerEntry.count({ where: { orderId: order.id, memo: `payment-verified:${order.id}` } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { orderId: order.id, action: "ledger.posted" } })).toBe(1);

    const migrator = migratorClient();
    try {
      await migrator.$executeRaw`REVOKE INSERT ON TABLE "AuditLog" FROM nax_isolated_test_role`;
      await expect(
        postLedgerEntry({
          orderId: order.id,
          account: "5000",
          direction: "debit",
          amount: "40.00",
          memo: `supplier-cost:${order.id}`,
        }),
      ).rejects.toThrow();
      expect(await prisma.ledgerEntry.count({ where: { orderId: order.id, memo: `supplier-cost:${order.id}` } })).toBe(0);
    } finally {
      await migrator.$executeRaw`GRANT INSERT ON TABLE "AuditLog" TO nax_isolated_test_role`;
      await migrator.$disconnect();
    }
  });

  it("commits an order transition and an approval gate with their audits", async () => {
    const employeeId = await createEmployee();
    const order = await createOrder("AWAITING_ADMIN_APPROVAL");
    const moved = await createOrder("NEW_ORDER");
    await transitionOrder(moved.id, "ORDER_VALIDATED", { actorId: employeeId });
    expect((await prisma.order.findUnique({ where: { id: moved.id } }))?.status).toBe("ORDER_VALIDATED");
    expect(await prisma.auditLog.count({ where: { orderId: moved.id, action: "order.status_changed" } })).toBe(1);

    const status = await applyApprovalGate(order.id, "payment_approval", employeeId, "isolated test");
    expect(status).toBe("PAYMENT_APPROVED");
    expect(await prisma.approval.count({ where: { orderId: order.id, stage: "payment_approval", status: "approved" } })).toBe(1);
    expect(await prisma.auditLog.count({ where: { orderId: order.id, action: "approval.approved" } })).toBe(1);
  });

  it("pauses a purchase price recheck with its audit and rolls back a failed audit", async () => {
    const employeeId = await createEmployee();
    const order = await createOrder("AWAITING_PURCHASE_APPROVAL");
    const supplier = await prisma.supplier.create({
      data: { name: "Iso Supplier", baseUrl: "https://isolated-test.invalid/price" },
    });
    created.suppliers.push(supplier.id);
    const product = await prisma.product.create({
      data: {
        supplierId: supplier.id,
        name: "Iso Product",
        sku: marker(),
        unitPrice: "40.00",
        durationDays: 30,
        maxConcurrentSessions: 1,
      },
    });
    created.products.push(product.id);
    const purchase = await prisma.purchase.create({
      data: { orderId: order.id, supplierId: supplier.id, productId: product.id, amount: "40.00", status: "prepared" },
    });
    const request = await prisma.purchaseRequest.create({
      data: {
        orderId: order.id,
        purchaseId: purchase.id,
        supplierId: supplier.id,
        productId: product.id,
        unitCost: "100.00",
        totalCost: "100.00",
        revenueAmount: "200.00",
        expectedProfit: "100.00",
        status: "approved",
        evidence: JSON.stringify({ externalProductId: "ext-isotest" }),
      },
    });
    const paused = await recheckPriceBeforeExecution({
      purchaseRequestId: request.id,
      currentUnitCost: 150,
      actorId: employeeId,
    });
    expect(paused.requiresReview).toBe(true);
    expect((await prisma.purchaseRequest.findUnique({ where: { id: request.id } }))?.status).toBe("paused");
    expect(await prisma.auditLog.count({ where: { entityId: request.id, action: "purchase.paused_price_changed" } })).toBe(1);

    const other = await createOrder("AWAITING_PURCHASE_APPROVAL");
    const otherPurchase = await prisma.purchase.create({
      data: { orderId: other.id, supplierId: supplier.id, amount: "40.00", status: "prepared" },
    });
    const otherRequest = await prisma.purchaseRequest.create({
      data: {
        orderId: other.id,
        purchaseId: otherPurchase.id,
        supplierId: supplier.id,
        unitCost: "100.00",
        totalCost: "100.00",
        revenueAmount: "200.00",
        expectedProfit: "100.00",
        status: "approved",
        evidence: "{}",
      },
    });
    await expect(
      recheckPriceBeforeExecution({
        purchaseRequestId: otherRequest.id,
        currentUnitCost: 150,
        actorId: "missing-employee",
      }),
    ).rejects.toThrow();
    expect((await prisma.purchaseRequest.findUnique({ where: { id: otherRequest.id } }))?.status).toBe("approved");
    expect((await prisma.purchase.findUnique({ where: { id: otherPurchase.id } }))?.status).toBe("prepared");
    expect(await prisma.auditLog.count({ where: { entityId: otherRequest.id, action: "purchase.paused_price_changed" } })).toBe(0);
  });

  it("rolls a statement import back when its audit actor does not exist", async () => {
    const tag = marker();
    const content = [
      "date,amount,currency,direction,transactionreference",
      `2026-01-02,100.00,SAR,credit,ISOTEST-${tag}`,
    ].join("\n");
    await expect(importStatement(content, `isotest-${tag}.csv`, "missing-employee")).rejects.toThrow();
    expect(await prisma.importBatch.count({ where: { filename: `isotest-${tag}.csv` } })).toBe(0);

    const imported = await importStatement(content, `isotest-${tag}.csv`, null);
    const batch = await prisma.importBatch.findUnique({ where: { id: imported.batchId } });
    if (batch) created.batches.push(batch.id);
    expect(imported.imported).toBe(1);
    expect(await prisma.auditLog.count({ where: { entityId: imported.batchId, action: "statement.imported" } })).toBe(1);
    await expect(importStatement(content, `isotest-${tag}.csv`, null)).rejects.toThrow(/already been imported/);
    expect(await prisma.importBatch.count({ where: { filename: `isotest-${tag}.csv` } })).toBe(1);
  });
});
